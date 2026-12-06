import './style.css';
import { audio } from './engine/audio.ts';
import { Input, keyLabel } from './engine/input.ts';
import { TouchControls } from './engine/touch.ts';
import { computeLayout, type Layout } from './engine/screen.ts';
import { startLoop } from './engine/loop.ts';
import { store } from './engine/storage.ts';
import { buildAll, buildHero } from './gfx/atlas.ts';
import { drawText } from './gfx/font.ts';
import { generateEndlessStage } from './content/generator.ts';
import { World } from './game/world.ts';
import type { Power } from './game/player.ts';
import { CampaignSession, DailySession, DemoSession, EndlessSession, type BaseSession, type Host, type ResultInfo } from './game/sessions.ts';
import type { BuffDef, Buffs } from './game/buffs.ts';
import { UI, type AppApi } from './ui/ui.ts';
import { checkAchievements, refreshDaily } from './ui/meta.ts';

class App implements Host, AppApi {
  input = new Input();
  canvas = document.getElementById('game') as HTMLCanvasElement;
  ctx = this.canvas.getContext('2d', { alpha: false })!;
  panel = document.getElementById('panel')!;
  touch: TouchControls;
  ui: UI;
  layout!: Layout;
  world: World | null = null;
  session: BaseSession | null = null;
  demo: World | null = null;
  mode: 'menu' | 'play' | 'frozen' = 'menu';
  paused = false;
  fps = 60;
  private fpsAcc = 0;
  private fpsN = 0;
  private lastHurt = 0;

  constructor() {
    store.load();
    refreshDaily();
    buildAll(store.data.skin);
    this.touch = new TouchControls(document.getElementById('touch')!, this.input);
    this.ui = new UI(this);
    this.ui.buildImages();
    this.applySettings();
    this.input.onModeChange = () => this.syncTouch();
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.input.setMode('touch');
    }, { capture: true });
    this.input.onActivity = () => {
      audio.unlock();
      audio.resumePending();
    };
    const unlock = () => {
      audio.unlock();
      audio.resumePending();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('touchend', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
    window.visualViewport?.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.mode === 'play' && !this.paused) this.pause();
        audio.setMuted(true);
      } else audio.setMuted(false);
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    this.resize();
    this.makeDemo();
    this.ui.menu();
    if (!store.data.seenIntro) this.ui.welcome();
    const boot = document.getElementById('boot');
    if (boot) {
      boot.classList.add('out');
      setTimeout(() => boot.remove(), 500);
    }
    startLoop((dt) => this.update(dt), () => this.render());
    (window as unknown as { __app: App }).__app = this;
  }

  isTouch() {
    return this.input.mode === 'touch';
  }

  makeDemo() {
    const def = generateEndlessStage(1, 20261205);
    const s = new DemoSession(this, def);
    const w = new World(def, s, this.input, { checkpoint: -1, starCoins: [], coins: 0, score: 0, time: 0, deaths: 0, power: 'small', skin: store.data.skin, buffs: null });
    w.player.lock = 'hidden';
    w.freeCam = true;
    w.camX = 0;
    w.vw = this.layout.viewW;
    this.demo = w;
  }

  resize() {
    const l = computeLayout();
    this.layout = l;
    const c = this.canvas;
    if (c.width !== l.viewW || c.height !== l.viewH) {
      c.width = l.viewW;
      c.height = l.viewH;
    }
    this.ctx.imageSmoothingEnabled = false;
    Object.assign(c.style, { left: `${l.game.x}px`, top: `${l.game.y}px`, width: `${l.game.w}px`, height: `${l.game.h}px` });
    if (l.panel) Object.assign(this.panel.style, { display: 'block', left: '0px', top: `${l.panel.y}px`, width: `${l.panel.w}px`, height: `${l.panel.h}px` });
    else this.panel.style.display = 'none';
    this.touch.layout(l);
    this.ui.layoutHud(l.game.x, l.game.y, l.game.w);
    document.documentElement.style.setProperty('--gx', `${l.game.x}px`);
    document.documentElement.style.setProperty('--gy', `${l.game.y}px`);
    document.documentElement.style.setProperty('--gw', `${l.game.w}px`);
    document.documentElement.style.setProperty('--gh', `${l.game.h}px`);
    if (this.world) this.world.vw = l.viewW;
    if (this.demo) this.demo.vw = l.viewW;
  }

  syncTouch() {
    this.touch.show(this.mode === 'play' && !this.paused && this.input.mode === 'touch');
  }

  applySettings() {
    const s = store.data.settings;
    audio.setVolumes(s.music, s.sfx);
    this.touch.scaleSetting = s.ctrlScale;
    this.touch.alphaSetting = s.ctrlAlpha;
    if (this.layout) this.touch.layout(this.layout);
    if (this.world) this.world.shakeOn = s.shake;
  }

  setSkin(id: string) {
    store.data.skin = id;
    store.save(true);
    buildHero(id);
  }

  setWorld(w: World) {
    w.vw = this.layout.viewW;
    this.world = w;
    this.mode = 'play';
    this.paused = false;
    this.ui.hide();
    this.ui.setHud(true);
    this.syncTouch();
    this.input.releaseAll();
    this.ui.clearHints();
  }

  private begin(s: BaseSession & { start(): void }) {
    this.session = s;
    this.input.releaseAll();
    s.start();
  }

  startCampaign(id: string) {
    const prev = this.session;
    let power: Power = 'small';
    if (prev instanceof CampaignSession && prev.world && prev.world.state === 'done' && !prev.world.player.dead) power = prev.power;
    this.begin(new CampaignSession(this, id, power));
  }
  startEndless() {
    this.begin(new EndlessSession(this));
  }
  startDaily() {
    this.begin(new DailySession(this));
  }

  pause() {
    if (this.paused) return this.resume();
    if (this.mode !== 'play' || !this.world || this.world.state !== 'play') return;
    this.paused = true;
    audio.pauseMusic(true);
    audio.sfx('pause');
    this.input.releaseAll();
    this.touch.show(false);
    this.ui.pause();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    audio.pauseMusic(false);
    this.ui.hide();
    this.syncTouch();
    this.input.releaseAll();
  }

  restart() {
    if (!this.session) return;
    this.paused = false;
    audio.pauseMusic(false);
    this.session.restartLevel();
  }

  quit() {
    this.paused = false;
    audio.pauseMusic(false);
    this.world = null;
    this.session = null;
    this.mode = 'menu';
    this.touch.show(false);
    this.ui.setHud(false);
    this.ui.clearHints();
    this.ui.menu();
  }

  hint(text: string) {
    const m = this.input.mode;
    this.ui.hint(text.replace(/\{(JUMP|DASH|SKILL|DOWN|MOVE|UP)\}/g, (_, k) => keyLabel(m, k)));
  }
  toast(text: string) {
    this.ui.toast(text);
  }
  banner(text: string, sub?: string) {
    this.ui.banner(text, sub);
  }
  titleCard(a: string, b: string) {
    this.ui.titleCard(a, b);
  }
  onPower(p: Power) {
    this.touch.setSkill(p === 'fire' || p === 'ice' || p === 'prop');
  }
  afterStats() {
    const got = checkAchievements();
    if (got.length) this.ui.achToast(got.map((a) => a.name));
  }
  showResult(r: ResultInfo) {
    this.mode = 'frozen';
    this.touch.show(false);
    this.ui.setHud(false);
    this.ui.clearHints();
    if (r.kind === 'campaign' && !r.next) setTimeout(() => this.ui.result(r), 300);
    else this.ui.result(r);
    if (r.fail) audio.playMusic('gameover');
  }
  showCards(cards: BuffDef[], buffs: Buffs, onPick: (d: BuffDef) => void) {
    this.mode = 'frozen';
    this.touch.show(false);
    this.ui.setHud(false);
    this.ui.clearHints();
    this.ui.cards(cards, buffs, onPick);
  }

  update(dt: number) {
    this.input.update();
    if (this.mode === 'play' && this.world) {
      if (this.input.pressed('pause')) {
        if (this.paused) this.resume();
        else this.pause();
      }
      if (!this.paused) {
        const w = this.world;
        w.update(dt);
        const p = w.player;
        if (store.data.settings.vibrate && navigator.vibrate) {
          const hurtNow = p.invuln > 1.5 || (p.dead && p.deadT < dt * 1.5);
          if (hurtNow && this.lastHurt <= 0) navigator.vibrate(40);
          this.lastHurt = hurtNow ? 0.3 : Math.max(0, this.lastHurt - dt);
        }
      }
    } else if (this.mode === 'menu' && this.demo) {
      const d = this.demo;
      d.update(dt);
      d.camX += 22 * dt;
      if (d.camX > d.level.pxW - d.vw - 4) this.makeDemo();
    }
  }

  render() {
    const g = this.ctx;
    const w = this.mode === 'menu' ? this.demo : this.world;
    if (w) w.render(g);
    else {
      g.fillStyle = '#000';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (store.data.settings.showFps) {
      this.fpsN++;
      const now = performance.now();
      if (now - this.fpsAcc > 500) {
        this.fps = Math.round((this.fpsN * 1000) / (now - this.fpsAcc));
        this.fpsAcc = now;
        this.fpsN = 0;
      }
      drawText(g, `${this.fps}FPS`, this.canvas.width - 50, this.canvas.height - 10, { color: '#80ff80' });
    }
  }
}

new App();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

import { TILE, VIEW_H } from '../config.ts';
import { audio, sfx } from '../engine/audio.ts';
import type { Input } from '../engine/input.ts';
import type { LevelDef, PowerKind, Theme, SongId } from '../content/types.ts';
import { atlas, type Cnv } from '../gfx/atlas.ts';
import { drawBackground } from '../gfx/bg.ts';
import { Particles } from '../gfx/particles.ts';
import { Level } from './level.ts';
import { Player, type Power } from './player.ts';
import { Entity, Enemy, type HitKind } from './entity.ts';
import { overlap, type TileQuery } from './physics.ts';
import { BUMPABLE, SOLID, T, isQBlock } from './tiles.ts';
import { Boo, Cannon, Firebar, Goomba, HammerBro, Koopa, Piranha, Spiny, Thwomp } from './enemies.ts';
import { BigStar, Checkpoint, CoinPop, Crystal, Donut, FrozenBlock, MovingPlatform, PowerItem, Spring, StarCoin, type ItemKind } from './items.ts';
import { createBoss, type Boss } from './bosses.ts';
import { drawHud } from './hud.ts';
import type { Buffs } from './buffs.ts';

export interface SessionLike {
  kind: 'campaign' | 'endless' | 'daily' | 'demo';
  hearts: number;
  maxHearts: number;
  label: string;
  onClear(w: World): void;
  onDeath(w: World): void;
  onEvent(name: string, data?: unknown): void;
}

export interface WorldOpts {
  checkpoint: number;
  starCoins: boolean[];
  coins: number;
  score: number;
  time: number;
  deaths: number;
  power: Power;
  skin: string;
  buffs: Buffs | null;
}

const STOMP_SCORES = [100, 200, 400, 800, 1000, 2000, 4000, 8000];

export class World implements TileQuery {
  def: LevelDef;
  level: Level;
  theme: Theme;
  session: SessionLike;
  input: Input;
  opts: WorldOpts;
  player: Player;
  entities: Entity[] = [];
  platforms: Entity[] = [];
  particles = new Particles();
  boss: Boss | null = null;
  camX = 0;
  camY = 0;
  vw = 400;
  vh = VIEW_H;
  look = 0;
  time: number;
  realTime = 0;
  coins: number;
  score: number;
  starCoins: boolean[];
  deaths: number;
  switchOn = true;
  switchCd = 0;
  bumps: { tx: number; ty: number; t: number }[] = [];
  stopT = 0;
  shakeA = 0;
  shakeT = 0;
  state: 'play' | 'dying' | 'clear' | 'done' = 'play';
  stateT = 0;
  hintsShown = new Set<number>();
  gateClosed = false;
  bossDefeated = false;
  flag: { x: number; top: number; bottom: number; y: number; grabbed: boolean } | null = null;
  castleX = 0;
  checkpointIdx: number;
  skin: string;
  buffs: Buffs | null;
  powerDefault: PowerKind;
  curSong: SongId;
  fireworks = 0;
  shakeOn = true;
  freeCam = false;
  private tc: Record<string, Cnv> | null = null;

  constructor(def: LevelDef, session: SessionLike, input: Input, opts: WorldOpts) {
    this.def = def;
    this.level = new Level(def);
    this.theme = def.theme;
    this.session = session;
    this.input = input;
    this.opts = opts;
    this.time = opts.time;
    this.coins = opts.coins;
    this.score = opts.score;
    this.deaths = opts.deaths;
    this.starCoins = [...opts.starCoins];
    while (this.starCoins.length < 3) this.starCoins.push(false);
    this.checkpointIdx = opts.checkpoint;
    this.skin = opts.skin;
    this.buffs = opts.buffs;
    this.powerDefault = def.power ?? 'fire';
    this.curSong = def.music ?? (this.theme as SongId);
    const L = this.level;
    let sx = L.start.tx;
    let sy = L.start.ty;
    if (opts.checkpoint >= 0 && L.checkpoints[opts.checkpoint]) {
      sx = L.checkpoints[opts.checkpoint].tx;
      sy = L.checkpoints[opts.checkpoint].ty;
    }
    this.player = new Player(this, sx * TILE + 2, (sy + 1) * TILE - 14);
    this.player.power = opts.power;
    if (opts.power !== 'small') {
      this.player.h = 28;
      this.player.y = (sy + 1) * TILE - 28;
    }
    this.applyBuffs();
    for (const sp of L.spawns) this.spawnFrom(sp.ch, sp.tx, sp.ty, sp.idx);
    L.checkpoints.forEach((c, i) => this.spawn(new Checkpoint(this, c.tx, c.ty, i, i <= opts.checkpoint)));
    if (L.goal) {
      const gx = L.goal.tx * TILE + 8;
      const bottom = (L.goal.ty + 1) * TILE;
      const top = bottom - 10 * TILE;
      this.flag = { x: gx, top, bottom, y: top + 10, grabbed: false };
      this.castleX = (L.goal.tx + 5) * TILE;
    }
    this.updateCamera(0, true);
  }

  applyBuffs() {
    const b = this.buffs;
    const p = this.player;
    if (!b) return;
    p.maxDashes = b.dashes;
    p.dashes = b.dashes;
    p.airJumps = b.airJumps;
    p.airJumpsLeft = b.airJumps;
    p.speedMul = b.speedMul;
    p.jumpMul = b.jumpMul;
    p.magnet = b.magnet;
    p.glide = b.glide;
    p.stompWave = b.stompWave;
    p.pierce = b.pierce;
    p.starMul = b.starMul;
    p.shield = b.shield;
    if (b.startPower && p.power === 'small') {
      p.power = b.startPower;
      p.h = 28;
      p.y -= 14;
    }
  }

  spawnFrom(ch: string, tx: number, ty: number, idx: number) {
    const x = tx * TILE;
    const y = ty * TILE;
    let e: Entity | null = null;
    switch (ch) {
      case 'g': e = new Goomba(this, x, y); break;
      case 'k': e = new Koopa(this, x, y); break;
      case 'f': e = new Koopa(this, x, y, true); break;
      case 's': e = new Spiny(this, x, y); break;
      case 'p': e = new Piranha(this, x, y); break;
      case 'h': e = new HammerBro(this, x, y); break;
      case 't': e = new Thwomp(this, x, y); break;
      case 'y': e = new Boo(this, x, y); break;
      case 'e': e = new Firebar(this, tx, ty, false); break;
      case 'E': e = new Firebar(this, tx, ty, true); break;
      case 'C': e = new Cannon(this, tx, ty); break;
      case 'm': e = new MovingPlatform(this, tx, ty, false); break;
      case 'v': e = new MovingPlatform(this, tx, ty, true); break;
      case '_': e = new Donut(this, tx, ty); break;
      case 'T': e = new Spring(this, tx, ty); break;
      case 'D': e = new Crystal(this, tx, ty); break;
      case '*':
        if (this.session.kind === 'campaign' && !this.starCoins[idx]) e = new StarCoin(this, tx, ty, idx);
        else if (this.session.kind !== 'campaign') this.level.set(tx, ty, T.COIN);
        break;
    }
    if (e) this.spawn(e);
  }

  spawn(e: Entity) {
    this.entities.push(e);
    return e;
  }

  sprite(name: string, flip: boolean) {
    return atlas.getF(name, flip);
  }

  tileAt(tx: number, ty: number) {
    return this.level.get(tx, ty);
  }
  solidAt(tx: number, ty: number) {
    const t = this.level.get(tx, ty);
    if (t === T.RED) return this.switchOn;
    if (t === T.BLUE) return !this.switchOn;
    return SOLID[t] === 1;
  }
  semiAt(tx: number, ty: number) {
    return this.level.get(tx, ty) === T.SEMI;
  }

  stat(key: string, n = 1) {
    this.session.onEvent('stat', { key, n });
  }

  addScore(n: number, x: number, y: number, label?: string) {
    this.score += n;
    this.particles.text(x, y - 4, label ?? String(n));
  }

  hitstop(t: number) {
    this.stopT = Math.max(this.stopT, t);
  }

  shake(a: number, t: number) {
    this.shakeA = Math.max(this.shakeA, a);
    this.shakeT = Math.max(this.shakeT, t);
  }

  freeze(e: Enemy) {
    if (e.frozen) return;
    e.frozen = true;
    this.spawn(new FrozenBlock(this, e));
    sfx('freeze');
    this.stat('freezes');
  }

  onEnemyKilled(e: Enemy, kind: HitKind, notKill = false) {
    const p = this.player;
    if (kind === 'stomp' || kind === 'star' || kind === 'pound') {
      p.combo++;
      const c = p.combo;
      const sc = c <= STOMP_SCORES.length ? STOMP_SCORES[c - 1] : 10000;
      this.addScore(sc, e.cx, e.y, c >= 3 ? `${sc} x${c}` : undefined);
      if (c >= 3) this.session.onEvent('combo', c);
      if (kind === 'stomp') {
        sfx('stomp');
        this.hitstop(0.045);
        this.stat('stomps');
        this.particles.ring(e.cx, e.y + 2, '#ffffff', 16);
      } else sfx('kick');
    } else if (kind !== 'shell') {
      this.addScore(e.score, e.cx, e.y);
      sfx(kind === 'fire' ? 'kick' : 'stomp');
      if (kind === 'dash') {
        this.hitstop(0.05);
        this.shake(1.5, 0.1);
      }
    } else sfx('kick');
    if (kind === 'dash') this.stat('dashkills');
    if (!notKill) this.stat('kills');
    this.particles.burst(e.cx, e.cy, 4, ['#ffffff', '#ffd418'], 80, 200, 0.3);
  }

  bumpTile(tx: number, ty: number, source: 'head' | 'dash' | 'pound' | 'shell') {
    const L = this.level;
    const t = L.get(tx, ty);
    const p = this.player;
    if (t === T.BRICK) {
      if (source !== 'head' || p.big) return this.breakTile(tx, ty);
      this.addBump(tx, ty);
      sfx('bump');
      return;
    }
    if (t === T.DASH) {
      if (source !== 'head') return this.breakTile(tx, ty);
      sfx('bump');
      return;
    }
    if (!BUMPABLE[t]) {
      if (source === 'head') sfx('bump');
      return;
    }
    if (t === T.SWITCH) {
      if (this.switchCd <= 0) {
        this.switchOn = !this.switchOn;
        this.switchCd = 0.25;
        sfx('switch');
        this.shake(1, 0.1);
        this.addBump(tx, ty);
      }
      return;
    }
    this.addBump(tx, ty);
    let content: 'coin' | ItemKind | 'power' = 'coin';
    if (t === T.QPOWER || t === T.HIDDEN_POWER) content = 'power';
    else if (t === T.QFIRE) content = 'fire';
    else if (t === T.QICE) content = 'ice';
    else if (t === T.QPROP) content = 'prop';
    else if (t === T.QSTAR) content = 'star';
    else if (t === T.QCOIN && this.buffs?.lucky && Math.random() < 0.25) content = 'power';
    if (t === T.MULTICOIN) {
      const k = ty * L.w + tx;
      const left = (L.multi.get(k) ?? 1) - 1;
      L.multi.set(k, left);
      if (left <= 0) L.set(tx, ty, T.USED);
    } else L.set(tx, ty, T.USED);
    if (content === 'coin') {
      this.spawn(new CoinPop(this, tx * TILE, ty * TILE - 16));
      this.gainCoin(tx * TILE + 8, ty * TILE - 8, false);
    } else {
      let kind: ItemKind;
      if (content === 'power') kind = p.power === 'small' ? 'mushroom' : this.powerDefault === 'propeller' ? 'prop' : this.powerDefault;
      else kind = content;
      this.spawn(new PowerItem(this, tx, ty, kind));
      sfx('sprout');
    }
    this.bumpAbove(tx, ty);
  }

  private addBump(tx: number, ty: number) {
    this.bumps.push({ tx, ty, t: 0 });
    this.bumpAbove(tx, ty);
  }

  private bumpAbove(tx: number, ty: number) {
    const top = ty * TILE;
    for (const e of this.entities) {
      if (!(e instanceof Enemy) || e.dying || e.frozen) continue;
      if (Math.abs(e.bottom - top) < 4 && e.right > tx * TILE && e.x < (tx + 1) * TILE) e.hit('bump');
    }
    if (this.level.get(tx, ty - 1) === T.COIN) this.collectCoinTile(tx, ty - 1);
  }

  breakTile(tx: number, ty: number) {
    const t = this.level.get(tx, ty);
    this.level.set(tx, ty, T.EMPTY);
    this.particles.debris(tx * TILE, ty * TILE, t === T.DASH ? `t_${this.theme}_dash` : `t_${this.theme}_brick`);
    sfx('break');
    this.score += 50;
    this.stat('bricks');
    this.bumpAbove(tx, ty);
  }

  poundImpact(p: Player): boolean {
    const ty = Math.floor((p.bottom + 1) / TILE);
    let broke = false;
    let toggled = false;
    for (let tx = Math.floor(p.x / TILE); tx <= Math.floor((p.right - 0.01) / TILE); tx++) {
      const t = this.level.get(tx, ty);
      if (t === T.BRICK || t === T.DASH) {
        this.breakTile(tx, ty);
        broke = true;
      } else if (t === T.SWITCH && !toggled) {
        toggled = true;
        this.bumpTile(tx, ty, 'pound');
      } else if (isQBlock(t) || t === T.MULTICOIN) this.bumpTile(tx, ty, 'pound');
    }
    for (const e of this.entities) if (e instanceof FrozenBlock && Math.abs(e.y - p.bottom) < 4 && e.right > p.x && e.x < p.right) e.shatter();
    const radius = p.stompWave ? 88 : 44;
    for (const e of this.entities) {
      if (!(e instanceof Enemy) || e.dying || e.frozen || !e.active) continue;
      if (Math.abs(e.cx - p.cx) < radius && Math.abs(e.bottom - p.bottom) < 20 && e.onGround) e.hit('shock');
    }
    this.boss?.shockHit(p, radius);
    this.shake(3, 0.2);
    sfx('pound');
    this.particles.ring(p.cx, p.bottom, '#ffffff', radius);
    this.particles.dust(p.x - 2, p.bottom, 4);
    this.particles.dust(p.right + 2, p.bottom, 4);
    this.stat('pounds');
    return broke;
  }

  gainCoin(x: number, y: number, fx = true) {
    const mul = this.buffs?.coinMul ?? 1;
    this.coins += mul;
    this.score += 100;
    sfx('coin');
    if (fx) this.particles.sparkle(x, y, 4);
    this.stat('coins', mul);
  }

  collectCoinTile(tx: number, ty: number, magnet = false) {
    this.level.set(tx, ty, T.EMPTY);
    if (magnet) this.particles.add({ x: tx * TILE + 8, y: ty * TILE + 8, vx: (this.player.cx - tx * TILE - 8) * 4, vy: (this.player.cy - ty * TILE - 8) * 4, life: 0.2, kind: 2, color: '#ffd418' });
    this.gainCoin(tx * TILE + 8, ty * TILE + 8);
  }

  collectStarCoin(idx: number, x: number, y: number) {
    this.starCoins[idx] = true;
    sfx('starCoin');
    this.particles.sparkle(x, y, 12, '#fff8a0');
    this.particles.burst(x, y, 10, ['#ffd418', '#ffffff'], 120, 100, 0.6);
    this.score += 2000;
    this.particles.text(x, y - 10, 'STAR!', '#ffd418');
    this.session.onEvent('starcoin', idx);
  }

  reachCheckpoint(idx: number) {
    if (idx > this.checkpointIdx) this.checkpointIdx = idx;
    this.session.onEvent('checkpoint', idx);
    if (this.player.power === 'small' && this.session.kind !== 'campaign') return;
  }

  tryPipe(p: Player): boolean {
    const ty = Math.floor((p.bottom + 1) / TILE);
    for (const [, arr] of this.level.pipes) {
      if (arr.length !== 2) continue;
      for (let i = 0; i < 2; i++) {
        const src = arr[i];
        if (src.ty !== ty) continue;
        const x0 = src.tx * TILE + 3;
        const x1 = src.tx * TILE + 29;
        if (p.x >= x0 - 2 && p.right <= x1 + 2) {
          p.enterPipe(arr[1 - i], src.tx);
          return true;
        }
      }
    }
    return false;
  }

  onPowerChange() {
    this.session.onEvent('power', this.player.power);
  }

  onStar() {
    this.playSong('star');
    this.session.onEvent('star');
  }

  onStarEnd() {
    this.playSong(this.gateClosed && !this.bossDefeated ? this.bossSong() : this.curSong);
  }

  bossSong(): SongId {
    return this.def.boss === 'bowser' ? 'final' : 'boss';
  }

  playSong(id: SongId) {
    audio.playMusic(id);
  }

  onPlayerDying(_reason: string) {
    this.state = 'dying';
    this.stateT = 0;
    audio.stopMusic();
    audio.playMusic('death');
    this.stat('deaths');
  }

  onPlayerDead() {
    if (this.state === 'done') return;
    this.state = 'done';
    this.session.onDeath(this);
  }

  onReachCastle() {
    this.fireworks = 3;
    this.stateT = 0;
  }

  bossStarCollected() {
    const p = this.player;
    p.lock = 'win';
    p.vx = 0;
    this.state = 'clear';
    this.stateT = 0;
    audio.playMusic('bossClear');
    this.particles.sparkle(p.cx, p.cy, 16);
  }

  onBossDefeated(x: number, y: number) {
    this.bossDefeated = true;
    audio.stopMusic();
    this.spawn(new BigStar(this, x, Math.min(y, this.camY + 80)));
    this.score += 10000;
    this.stat('bosses');
    this.session.onEvent('boss', this.def.boss);
  }

  private closeGate() {
    const L = this.level;
    const gx = L.gateX!;
    this.gateClosed = true;
    for (let ty = 0; ty < L.h; ty++) if (L.get(gx, ty) === T.EMPTY) L.set(gx, ty, T.GATE);
    sfx('gate');
    this.shake(2, 0.3);
    if (L.boss && this.def.boss) {
      this.boss = createBoss(this.def.boss, this, L.boss.tx * TILE + 8, (L.boss.ty + 1) * TILE);
      this.spawn(this.boss);
    }
    this.playSong(this.bossSong());
    this.session.onEvent('bossStart', this.def.boss);
  }

  snapCamera() {
    this.updateCamera(0, true);
  }

  updateCamera(dt: number, snap = false) {
    const p = this.player;
    const L = this.level;
    const [a0, a1] = L.areaAt(p.cx);
    let minX = a0 * TILE;
    const maxEdge = (a1 + 1) * TILE;
    if (this.gateClosed && L.gateX !== null) minX = Math.max(minX, L.gateX * TILE);
    const maxX = maxEdge - this.vw;
    if (!p.dead) this.look += (p.facing * 26 + p.vx * 0.14 - this.look) * Math.min(1, dt * 2.2);
    let tx = p.cx - this.vw * 0.42 + this.look;
    const b = this.boss;
    if (this.gateClosed && b && !b.defeated && !p.dead) {
      const m = Math.min(24, this.vw * 0.08);
      tx = Math.max(p.cx - this.vw + m, Math.min(p.cx - m, (p.cx + b.cx) / 2 - this.vw / 2));
    }
    if (maxX <= minX) tx = (minX + maxEdge) / 2 - this.vw / 2;
    else tx = Math.max(minX, Math.min(maxX, tx));
    if (snap) this.camX = tx;
    else if (!p.dead) this.camX += (tx - this.camX) * Math.min(1, dt * 9);
    const lh = L.pxH;
    if (lh <= this.vh) this.camY = lh - this.vh;
    else {
      let ty = p.cy - this.vh * 0.52;
      ty = Math.max(0, Math.min(lh - this.vh, ty));
      if (snap) this.camY = ty;
      else if (!p.dead || p.y < this.camY + this.vh) this.camY += (ty - this.camY) * Math.min(1, dt * 6);
    }
  }

  update(dt: number) {
    this.realTime += dt;
    if (this.stopT > 0) {
      this.stopT -= dt;
      return;
    }
    if (this.shakeT > 0) this.shakeT -= dt;
    else this.shakeA = 0;
    this.switchCd = Math.max(0, this.switchCd - dt);
    this.stateT += dt;
    if (this.state === 'play' && !this.player.lock) this.time += dt;
    for (const b of this.bumps) b.t += dt;
    this.bumps = this.bumps.filter((b) => b.t < 0.18);
    const cx0 = this.camX - 48;
    const cx1 = this.camX + this.vw + 48;
    const cy0 = this.camY - 96;
    const cy1 = this.camY + this.vh + 96;
    this.platforms.length = 0;
    for (const e of this.entities) {
      if (!e.active && (e.alwaysActive || (e.right > cx0 && e.x < cx1 && e.bottom > cy0 && e.y < cy1))) e.active = true;
      if (e.solidTop && !e.dead) this.platforms.push(e);
    }
    const p = this.player;
    for (const e of this.platforms) if (e.active && !(e instanceof FrozenBlock) && !(e instanceof Thwomp)) e.update(dt);
    p.update(dt);
    if (p.dead && this.state === 'dying') {
      this.particles.update(dt);
      this.updateCamera(dt);
      return;
    }
    for (const e of this.entities) {
      if (e.dead || !e.active) continue;
      if (e instanceof MovingPlatform || e instanceof Spring || (e instanceof Donut && e.solidTop)) continue;
      if (e instanceof Enemy && e.frozen) continue;
      e.update(dt);
    }
    if (!p.dead && !p.lock) this.interact(p);
    this.turnWalkers();
    this.entities = this.entities.filter((e) => !e.dead);
    this.particles.update(dt);
    this.triggers(p);
    if (!this.freeCam) this.updateCamera(dt);
    if (this.fireworks > 0 && this.stateT > 0.5) {
      this.stateT = 0;
      this.fireworks--;
      const fx = this.castleX + 48 + (Math.random() - 0.5) * 80;
      const fy = this.flag ? this.flag.bottom - 120 - Math.random() * 40 : 60;
      this.particles.burst(fx, fy, 24, ['#ffd418', '#ff5050', '#50c8ff', '#ffffff'], 110, 60, 0.9);
      sfx('firework');
      this.score += 500;
      if (this.fireworks === 0) {
        this.state = 'clear';
        this.stateT = 0;
      }
    }
    if (this.state === 'clear' && this.stateT > (this.def.boss ? 3.2 : 1.6)) {
      this.state = 'done';
      this.session.onClear(this);
    }
  }

  private interact(p: Player) {
    for (const e of this.entities) {
      if (e.dead || !e.active) continue;
      if (!(e instanceof Enemy)) {
        if (overlap(p, e)) e.touchPlayer(p);
        continue;
      }
      if (e.dying || e.frozen) continue;
      if (!overlap(p, e)) continue;
      if (p.star > 0 && !e.immune.star) {
        e.hit('star');
        continue;
      }
      const fromAbove = p.vy > 0 && p.prevBottom <= e.y + Math.max(6, e.h * 0.4);
      if (p.pound === 2 && fromAbove && !e.spiky) {
        if (e.hit('pound')) continue;
      }
      if (fromAbove && e.stompable && !e.spiky) {
        e.stomp(p);
        if (p.pound !== 2) p.bounce();
        continue;
      }
      if (p.dashT > 0 && !e.immune.dash && !e.spiky) {
        if (e.hit('dash')) continue;
      }
      e.touchPlayer(p);
      if (p.dead) return;
    }
  }

  private turnWalkers() {
    const list = this.entities;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!(a instanceof Goomba || a instanceof Spiny || (a instanceof Koopa && a.state === 'walk' && !a.wings)) || a.dying || !a.active || a.frozen) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!(b instanceof Goomba || b instanceof Spiny || (b instanceof Koopa && b.state === 'walk' && !b.wings)) || b.dying || !b.active || b.frozen) continue;
        if (Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 - 1 && Math.abs(a.cy - b.cy) < 10) {
          if (a.cx < b.cx) {
            a.facing = -1;
            b.facing = 1;
          } else {
            a.facing = 1;
            b.facing = -1;
          }
        }
      }
    }
  }

  private triggers(p: Player) {
    const L = this.level;
    L.hints.forEach((h, i) => {
      if (!this.hintsShown.has(i) && p.cx > h.tx * TILE) {
        this.hintsShown.add(i);
        this.session.onEvent('hint', h.text);
      }
    });
    if (L.gateX !== null && !this.gateClosed && p.x > (L.gateX + 1) * TILE + 2 && !p.dead) this.closeGate();
    const f = this.flag;
    if (f && !f.grabbed && !p.dead && p.right >= f.x - 1 && p.x <= f.x + 2 && p.bottom > f.top && p.y < f.bottom) {
      f.grabbed = true;
      const h = Math.max(0, Math.min(1, (f.bottom - p.bottom) / (f.bottom - f.top)));
      const pts = h > 0.92 ? 5000 : h > 0.7 ? 2000 : h > 0.45 ? 800 : h > 0.2 ? 400 : 100;
      this.addScore(pts, f.x + 12, p.y);
      if (h > 0.92) this.session.onEvent('flagTop');
      p.grabFlag(f.x, f.bottom);
      p.walkTo = this.castleX + 48;
      this.state = 'clear';
      this.stateT = -99;
      audio.stopMusic();
      sfx('flag');
      setTimeout(() => audio.playMusic('clear'), 700);
    }
    if (f && f.grabbed && f.y < f.bottom - 20) f.y = Math.min(f.bottom - 20, f.y + 150 / 60);
  }

  private buildTileCache() {
    const th = this.theme;
    const g = (k: string) => atlas.get(`t_${th}_${k}`);
    this.tc = {
      ground: g('ground'), groundTop: g('ground_top'), hard: g('hard'), brick: g('brick'), used: g('used'),
      q0: g('q0'), q1: g('q1'), q2: g('q2'), dash: g('dash'), semi: g('semi'),
      ptl: g('pipe_tl'), ptr: g('pipe_tr'), pbl: g('pipe_bl'), pbr: g('pipe_br'),
      spikes: atlas.get('spikes'), lavaTop0: atlas.get('lava_top0'), lavaTop1: atlas.get('lava_top1'), lava0: atlas.get('lava0'), lava1: atlas.get('lava1'),
      ice: atlas.get('ice'), swOn: atlas.get('switch_on'), swOff: atlas.get('switch_off'), redOn: atlas.get('red_on'), redOff: atlas.get('red_off'),
      blueOn: atlas.get('blue_on'), blueOff: atlas.get('blue_off'), cannon: atlas.get('cannon'), coin0: atlas.get('coin'), coin1: atlas.get('coin1'), coin2: atlas.get('coin2'),
    };
  }

  render(g: CanvasRenderingContext2D) {
    if (!this.tc) this.buildTileCache();
    const tc = this.tc!;
    let sx = 0;
    let sy = 0;
    if (this.shakeA > 0 && this.shakeOn) {
      sx = Math.round((Math.random() - 0.5) * this.shakeA * 2);
      sy = Math.round((Math.random() - 0.5) * this.shakeA * 2);
    }
    const cx = Math.round(this.camX) + sx;
    const cy = Math.round(this.camY) + sy;
    drawBackground(g, this.theme, cx, cy, this.vw, this.vh, this.realTime);
    const L = this.level;
    const p = this.player;
    if (this.flag) this.drawGoal(g, cx, cy);
    for (const e of this.entities) if (e.behind && e.active && !e.dead) e.draw(g, cx, cy);
    if (p.lock === 'pipe') p.draw(g, cx, cy);
    const tx0 = Math.max(0, Math.floor(cx / TILE));
    const tx1 = Math.min(L.w - 1, Math.floor((cx + this.vw) / TILE));
    const ty0 = Math.max(0, Math.floor(cy / TILE));
    const ty1 = Math.min(L.h - 1, Math.floor((cy + this.vh) / TILE));
    const t = this.realTime;
    const qf = [0, 0, 0, 1, 2, 1][Math.floor(t * 7) % 6];
    const qc = qf === 0 ? tc.q0 : qf === 1 ? tc.q1 : tc.q2;
    const lf = Math.floor(t * 3) % 2;
    const cf = [tc.coin0, tc.coin0, tc.coin1, tc.coin2, tc.coin1][Math.floor(t * 8) % 5];
    const tiles = L.tiles;
    const W = L.w;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const id = tiles[ty * W + tx];
        if (id === 0) continue;
        let c: Cnv | null = null;
        switch (id) {
          case T.GROUND: c = ty > 0 && tiles[(ty - 1) * W + tx] === T.GROUND ? tc.ground : tc.groundTop; break;
          case T.HARD: case T.GATE: c = tc.hard; break;
          case T.BRICK: case T.MULTICOIN: c = tc.brick; break;
          case T.QCOIN: case T.QPOWER: case T.QFIRE: case T.QICE: case T.QPROP: case T.QSTAR: c = qc; break;
          case T.USED: c = tc.used; break;
          case T.DASH: c = tc.dash; break;
          case T.SEMI: c = tc.semi; break;
          case T.PIPE_TL: c = tc.ptl; break;
          case T.PIPE_TR: c = tc.ptr; break;
          case T.PIPE_BL: c = tc.pbl; break;
          case T.PIPE_BR: c = tc.pbr; break;
          case T.SPIKES: c = tc.spikes; break;
          case T.LAVA: c = ty > 0 && tiles[(ty - 1) * W + tx] === T.LAVA ? (lf ? tc.lava1 : tc.lava0) : lf ? tc.lavaTop1 : tc.lavaTop0; break;
          case T.ICE: c = tc.ice; break;
          case T.SWITCH: c = this.switchOn ? tc.swOn : tc.swOff; break;
          case T.RED: c = this.switchOn ? tc.redOn : tc.redOff; break;
          case T.BLUE: c = this.switchOn ? tc.blueOff : tc.blueOn; break;
          case T.CANNON: c = tc.cannon; break;
          case T.COIN: c = cf; break;
        }
        if (!c) continue;
        let oy = 0;
        if (this.bumps.length) for (const b of this.bumps) if (b.tx === tx && b.ty === ty) oy = -Math.round(Math.sin((b.t / 0.18) * Math.PI) * 5);
        g.drawImage(c, tx * TILE - cx, ty * TILE - cy + oy);
      }
    }
    if (this.flag) this.drawCastle(g, cx, cy);
    for (const e of this.entities) if (!e.behind && e.active && !e.dead) e.draw(g, cx, cy);
    if (p.lock !== 'pipe') p.draw(g, cx, cy);
    this.particles.draw(g, cx, cy);
    if (this.theme === 'snow') this.drawSnow(g);
    drawHud(g, this);
  }

  private drawGoal(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const f = this.flag!;
    const x = Math.round(f.x - cx);
    g.fillStyle = '#2a7a2a';
    g.fillRect(x - 1, Math.round(f.top - cy), 3, f.bottom - f.top);
    g.fillStyle = '#7ae07a';
    g.fillRect(x - 1, Math.round(f.top - cy), 1, f.bottom - f.top);
    g.fillStyle = '#1c5c1c';
    g.beginPath();
    g.arc(x + 0.5, Math.round(f.top - cy) - 3, 4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#7ae07a';
    g.fillRect(x - 2, Math.round(f.top - cy) - 6, 2, 2);
    const fy = Math.round(f.y - cy);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x - 1, fy);
    g.lineTo(x - 17, fy + 7);
    g.lineTo(x - 1, fy + 14);
    g.fill();
    g.fillStyle = '#30b830';
    g.fillRect(x - 9, fy + 5, 4, 4);
    g.fillStyle = '#6a6a74';
    g.fillRect(x - 7, Math.round(f.bottom - cy) - 16, 16, 16);
    g.fillStyle = '#a0a0ac';
    g.fillRect(x - 7, Math.round(f.bottom - cy) - 16, 16, 2);
  }

  private drawCastle(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const c = atlas.get('castle');
    g.drawImage(c, Math.round(this.castleX - cx), Math.round(this.flag!.bottom - c.height - cy));
  }

  private drawSnow(g: CanvasRenderingContext2D) {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    const t = this.realTime;
    for (let i = 0; i < 40; i++) {
      const x = ((i * 73 + t * (12 + (i % 5) * 4) - this.camX * 0.5) % (this.vw + 20) + this.vw + 20) % (this.vw + 20) - 10;
      const y = ((i * 41 + t * (20 + (i % 7) * 5)) % (this.vh + 10)) - 5;
      g.fillRect(Math.round(x + Math.sin(t + i) * 3), Math.round(y), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
    }
  }
}

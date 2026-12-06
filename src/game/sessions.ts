import { audio } from '../engine/audio.ts';
import type { Input } from '../engine/input.ts';
import { Rng } from '../engine/rng.ts';
import { store, todayKey } from '../engine/storage.ts';
import type { LevelDef } from '../content/types.ts';
import { LEVELS, WORLDS } from '../content/levels.ts';
import { generateDailyStage, generateEndlessStage } from '../content/generator.ts';
import { World, type SessionLike } from './world.ts';
import type { Power } from './player.ts';
import { defaultBuffs, rollCards, takeBuff, type BuffDef, type Buffs } from './buffs.ts';
import { BOSS_NAMES } from './bosses.ts';
import { updateStreakOnDaily } from '../ui/meta.ts';

export interface ResultInfo {
  kind: 'campaign' | 'endless' | 'daily';
  title: string;
  fail?: boolean;
  time: number;
  par?: number;
  coins: number;
  score: number;
  deaths: number;
  stars?: boolean[];
  newStars?: boolean[];
  newBest?: boolean;
  best?: number | null;
  medal?: boolean;
  noHit?: boolean;
  stage?: number;
  reward?: number;
  streak?: number;
  next?: string | null;
  levelId?: string;
}

export interface Host {
  input: Input;
  setWorld(w: World): void;
  hint(text: string): void;
  toast(text: string): void;
  banner(text: string, sub?: string): void;
  titleCard(a: string, b: string): void;
  showResult(r: ResultInfo): void;
  showCards(cards: BuffDef[], buffs: Buffs, onPick: (d: BuffDef) => void): void;
  onPower(p: Power): void;
  afterStats(): void;
}

export const LEVEL_ORDER: string[] = WORLDS.flatMap((w) => w.levels);

export function nextLevelId(id: string): string | null {
  const i = LEVEL_ORDER.indexOf(id);
  return i >= 0 && i < LEVEL_ORDER.length - 1 ? LEVEL_ORDER[i + 1] : null;
}

export function levelById(id: string): LevelDef | undefined {
  return LEVELS.find((l) => l.id === id);
}

export function isUnlocked(id: string): boolean {
  const i = LEVEL_ORDER.indexOf(id);
  if (i <= 0) return true;
  return !!store.data.levels[LEVEL_ORDER[i - 1]]?.clear || !!store.data.levels[id]?.clear;
}

export abstract class BaseSession implements SessionLike {
  abstract kind: 'campaign' | 'endless' | 'daily' | 'demo';
  hearts = 0;
  maxHearts = 0;
  label = '';
  host: Host;
  def!: LevelDef;
  checkpoint = -1;
  starCoins = [false, false, false];
  coins = 0;
  score = 0;
  time = 0;
  deaths = 0;
  power: Power = 'small';
  buffs: Buffs | null = null;
  world: World | null = null;

  constructor(host: Host) {
    this.host = host;
  }

  makeWorld(): World {
    const w = new World(this.def, this, this.host.input, {
      checkpoint: this.checkpoint, starCoins: this.starCoins, coins: this.coins, score: this.score, time: this.time,
      deaths: this.deaths, power: this.power, skin: store.data.skin, buffs: this.buffs,
    });
    w.shakeOn = store.data.settings.shake;
    this.world = w;
    this.host.setWorld(w);
    audio.playMusic(w.curSong, { restart: true });
    this.host.onPower(w.player.power);
    return w;
  }

  snapshot(w: World) {
    this.checkpoint = w.checkpointIdx;
    this.starCoins = [...w.starCoins];
    this.coins = w.coins;
    this.score = w.score;
    this.time = w.time;
    this.deaths = w.deaths;
  }

  restartLevel() {
    this.checkpoint = -1;
    this.coins = 0;
    this.score = this.baseScore();
    this.time = 0;
    this.deaths = 0;
    this.starCoins = [false, false, false];
    this.makeWorld();
  }

  baseScore() {
    return 0;
  }

  onEvent(name: string, data?: unknown) {
    switch (name) {
      case 'stat': {
        const d = data as { key: string; n: number };
        store.stat(d.key, d.n);
        break;
      }
      case 'hint': {
        const text = String(data);
        if (!store.hintSeen(text)) this.host.hint(text);
        break;
      }
      case 'combo': {
        const c = data as number;
        if (c > store.getStat('maxCombo')) store.data.stats.maxCombo = c;
        if (c === 5 || c === 8 || c === 12) this.host.toast(`${c} 连踩！`);
        break;
      }
      case 'starcoin':
        store.stat('starcoins');
        break;
      case 'power':
        this.host.onPower(data as Power);
        break;
      case 'bossStart': {
        const k = data as keyof typeof BOSS_NAMES;
        if (k) this.host.banner(BOSS_NAMES[k], 'BOSS 战');
        break;
      }
      case 'flagTop':
        store.stat('flagTop');
        break;
      case 'checkpoint':
        this.host.toast('到达检查点');
        break;
    }
  }

  onDeath(w: World) {
    this.snapshot(w);
    this.deaths++;
    this.power = 'small';
    this.afterDeath();
  }

  abstract afterDeath(): void;
  abstract onClear(w: World): void;
}

export class CampaignSession extends BaseSession {
  kind = 'campaign' as const;
  levelId: string;
  constructor(host: Host, levelId: string, power: Power = 'small') {
    super(host);
    this.levelId = levelId;
    this.def = levelById(levelId) ?? LEVELS[0];
    this.label = '';
    this.power = power;
  }
  start() {
    this.makeWorld();
    this.host.titleCard(this.def.id, this.def.name);
  }
  afterDeath() {
    this.makeWorld();
  }
  onClear(w: World) {
    this.snapshot(w);
    const rec = store.level(this.levelId);
    const newStars = w.starCoins.map((s, i) => s && !rec.stars[i]);
    rec.clear = true;
    rec.stars = rec.stars.map((s, i) => s || w.starCoins[i]);
    const newBest = rec.best === null || w.time < rec.best;
    if (newBest) rec.best = w.time;
    const medal = w.time <= this.def.par;
    if (medal) rec.medal = true;
    const noHit = w.player.noHit && this.deaths === 0;
    if (noHit) {
      rec.noHit = true;
      store.stat('nohit');
    }
    store.data.coins += w.coins;
    store.stat('clears');
    store.save(true);
    this.power = w.player.power === 'small' ? 'small' : w.player.power;
    this.host.afterStats();
    this.host.showResult({
      kind: 'campaign', title: `${this.def.id} ${this.def.name}`, time: w.time, par: this.def.par, coins: w.coins, score: w.score,
      deaths: this.deaths, stars: rec.stars, newStars, newBest, best: rec.best, medal, noHit, next: nextLevelId(this.levelId), levelId: this.levelId,
    });
  }
}

export class EndlessSession extends BaseSession {
  kind = 'endless' as const;
  stage = 1;
  runSeed: number;
  total = 0;
  coinsRun = 0;
  rng: Rng;
  constructor(host: Host) {
    super(host);
    this.runSeed = (Math.random() * 1e9) >>> 0;
    this.rng = new Rng(this.runSeed ^ 0x5bd1e995);
    this.hearts = 3;
    this.maxHearts = 3;
    this.buffs = defaultBuffs();
  }
  baseScore() {
    return this.total;
  }
  start() {
    this.loadStage();
  }
  loadStage() {
    this.def = generateEndlessStage(this.stage, this.runSeed);
    this.checkpoint = -1;
    this.starCoins = [false, false, false];
    this.coins = 0;
    this.score = this.total;
    this.time = 0;
    this.deaths = 0;
    this.label = `STAGE ${this.stage}`;
    this.makeWorld();
    this.host.titleCard(`第 ${this.stage} 关`, this.def.boss ? `BOSS：${BOSS_NAMES[this.def.boss]}` : this.def.name);
  }
  afterDeath() {
    this.hearts--;
    if (this.hearts > 0) {
      this.makeWorld();
      return;
    }
    if (this.buffs && this.buffs.revive > 0) {
      this.buffs.revive--;
      this.hearts = this.maxHearts;
      this.makeWorld();
      this.host.toast('复活币生效！满血复活');
      return;
    }
    this.gameOver();
  }
  gameOver() {
    const coins = this.coinsRun + this.coins;
    const score = Math.max(this.total, this.score);
    store.data.coins += coins;
    const e = store.data.endless;
    e.runs++;
    const newBest = score > e.best;
    if (newBest) e.best = score;
    if (this.stage > e.bestStage) e.bestStage = this.stage;
    e.top.push({ score, stage: this.stage, date: todayKey() });
    e.top.sort((a, b) => b.score - a.score);
    e.top = e.top.slice(0, 10);
    store.save(true);
    this.host.afterStats();
    this.host.showResult({ kind: 'endless', title: '无尽冲刺', fail: true, time: this.time, coins, score, deaths: this.deaths, stage: this.stage, newBest, best: e.best });
  }
  onClear(w: World) {
    this.snapshot(w);
    this.total = w.score + this.stage * 1000;
    this.coinsRun += w.coins;
    store.stat('endlessStages');
    if (this.stage + 1 > store.data.endless.bestStage) store.data.endless.bestStage = this.stage + 1;
    this.power = w.player.power;
    this.stage++;
    store.save();
    this.host.afterStats();
    const ctx = { hearts: this.hearts, maxHearts: this.maxHearts };
    const cards = rollCards(this.buffs!, ctx, () => this.rng.next(), 3);
    audio.playMusic('card');
    this.host.showCards(cards, this.buffs!, (d) => {
      takeBuff(this.buffs!, ctx, d);
      this.hearts = ctx.hearts;
      this.maxHearts = ctx.maxHearts;
      this.loadStage();
    });
  }
}

export class DailySession extends BaseSession {
  kind = 'daily' as const;
  dateKey: string;
  constructor(host: Host) {
    super(host);
    this.dateKey = todayKey();
    this.hearts = 3;
    this.maxHearts = 3;
    this.label = 'DAILY';
  }
  start() {
    this.def = generateDailyStage(this.dateKey);
    const c = store.data.challenge;
    if (c.date !== this.dateKey) {
      c.date = this.dateKey;
      c.best = null;
      c.rewarded = false;
      c.attempts = 0;
    }
    c.attempts++;
    store.save();
    this.makeWorld();
    this.host.titleCard('每日挑战', this.def.name);
  }
  restartLevel() {
    this.hearts = this.maxHearts;
    super.restartLevel();
  }
  afterDeath() {
    this.hearts--;
    if (this.hearts > 0) {
      this.makeWorld();
      return;
    }
    store.data.coins += this.coins;
    store.save(true);
    this.host.showResult({ kind: 'daily', title: '每日挑战', fail: true, time: this.time, coins: this.coins, score: this.score, deaths: this.deaths, best: store.data.challenge.best, streak: store.data.challenge.streak });
  }
  onClear(w: World) {
    this.snapshot(w);
    const c = store.data.challenge;
    const newBest = c.best === null || w.time < c.best;
    if (newBest) c.best = w.time;
    let reward = 0;
    if (!c.rewarded) {
      c.rewarded = true;
      const streak = updateStreakOnDaily();
      reward = 300 + Math.min(500, (streak - 1) * 50);
      store.data.coins += reward;
      store.stat('dailyClears');
    }
    store.data.coins += w.coins;
    store.save(true);
    this.host.afterStats();
    this.host.showResult({ kind: 'daily', title: '每日挑战', time: w.time, coins: w.coins, score: w.score, deaths: this.deaths, newBest, best: c.best, reward, streak: c.streak });
  }
}

export class DemoSession extends BaseSession {
  kind = 'demo' as const;
  constructor(host: Host, def: LevelDef) {
    super(host);
    this.def = def;
  }
  onEvent() {}
  afterDeath() {}
  onClear() {}
}

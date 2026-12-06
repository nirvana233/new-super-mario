import { SAVE_KEY } from '../config.ts';

export interface LevelRecord {
  clear: boolean;
  stars: boolean[];
  best: number | null;
  medal: boolean;
  noHit: boolean;
}

export interface MissionState {
  id: string;
  text: string;
  stat: string;
  target: number;
  base: number;
  reward: number;
  claimed: boolean;
}

export interface Settings {
  music: number;
  sfx: number;
  ctrlScale: number;
  ctrlAlpha: number;
  vibrate: boolean;
  showFps: boolean;
  shake: boolean;
}

export interface SaveData {
  v: number;
  coins: number;
  levels: Record<string, LevelRecord>;
  skin: string;
  skins: string[];
  settings: Settings;
  stats: Record<string, number>;
  ach: Record<string, number>;
  daily: { date: string; missions: MissionState[]; bonusClaimed: boolean };
  sign: { last: string; day: number };
  challenge: { date: string; best: number | null; streak: number; lastDone: string; rewarded: boolean; attempts: number };
  endless: { best: number; bestStage: number; runs: number; top: { score: number; stage: number; date: string }[] };
  seenIntro: boolean;
  seenHints: string[];
  firstDate: string;
  lastDate: string;
  daysPlayed: number;
}

export function todayKey(d = new Date()): string {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

export function dayDiff(a: string, b: string): number {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((tb - ta) / 86400000);
}

export function defaultSave(): SaveData {
  const t = todayKey();
  return {
    v: 1,
    coins: 0,
    levels: {},
    skin: 'classic',
    skins: ['classic'],
    settings: { music: 0.6, sfx: 0.8, ctrlScale: 1, ctrlAlpha: 0.55, vibrate: true, showFps: false, shake: true },
    stats: {},
    ach: {},
    daily: { date: '', missions: [], bonusClaimed: false },
    sign: { last: '', day: 0 },
    challenge: { date: '', best: null, streak: 0, lastDone: '', rewarded: false, attempts: 0 },
    endless: { best: 0, bestStage: 0, runs: 0, top: [] },
    seenIntro: false,
    seenHints: [],
    firstDate: t,
    lastDate: '',
    daysPlayed: 0,
  };
}

function merge<T>(base: T, src: unknown): T {
  if (!src || typeof src !== 'object' || Array.isArray(base)) return (src as T) ?? base;
  const out = { ...base } as Record<string, unknown>;
  for (const k of Object.keys(src as object)) {
    const bv = (base as Record<string, unknown>)[k];
    const sv = (src as Record<string, unknown>)[k];
    if (bv && typeof bv === 'object' && !Array.isArray(bv) && sv && typeof sv === 'object' && !Array.isArray(sv) && Object.keys(bv).length) out[k] = merge(bv, sv);
    else if (sv !== undefined) out[k] = sv;
  }
  return out as T;
}

class Store {
  data: SaveData = defaultSave();
  private timer: ReturnType<typeof setTimeout> | null = null;
  listeners: (() => void)[] = [];

  load() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SAVE_KEY) : null;
      if (raw) this.data = merge(defaultSave(), JSON.parse(raw));
    } catch {
      this.data = defaultSave();
    }
    return this.data;
  }

  save(now = false) {
    if (this.timer) clearTimeout(this.timer);
    const write = () => {
      this.timer = null;
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
      } catch {
        /* storage unavailable */
      }
    };
    if (now) write();
    else this.timer = setTimeout(write, 300);
    for (const l of this.listeners) l();
  }

  reset() {
    this.data = defaultSave();
    this.save(true);
  }

  level(id: string): LevelRecord {
    let r = this.data.levels[id];
    if (!r) {
      r = { clear: false, stars: [false, false, false], best: null, medal: false, noHit: false };
      this.data.levels[id] = r;
    }
    return r;
  }

  stat(key: string, add = 1) {
    this.data.stats[key] = (this.data.stats[key] ?? 0) + add;
  }

  hintSeen(text: string) {
    return this.data.seenHints.includes(text);
  }

  markHintSeen(text: string) {
    if (this.hintSeen(text)) return;
    this.data.seenHints.push(text);
    this.save();
  }

  getStat(key: string) {
    return this.data.stats[key] ?? 0;
  }

  totalStars(): number {
    let n = 0;
    for (const r of Object.values(this.data.levels)) n += r.stars.filter(Boolean).length;
    return n;
  }
}

export const store = new Store();

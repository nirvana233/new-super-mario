import type { BossKind, ChunkDef, LevelDef, PowerKind, SongId, Theme } from './types.ts';
import { BOSS_ARENAS, CHUNKS } from './chunks.ts';
import { Rng, hashString } from '../engine/rng.ts';

const H = 15;
const THEME_CYCLE: Theme[] = ['grass', 'cave', 'sky', 'snow', 'castle'];
const BOSS_CYCLE: BossKind[] = ['goombaKing', 'hammerKing', 'lakituKing', 'iceKoopaKing', 'bowser'];
const BOSS_THEME: Record<BossKind, Theme> = {
  goombaKing: 'grass',
  hammerKing: 'cave',
  lakituKing: 'sky',
  iceKoopaKing: 'snow',
  bowser: 'castle',
};
const BOSS_NAME: Record<BossKind, string> = {
  goombaKing: '栗子大王',
  hammerKing: '锤子兄弟王',
  lakituKing: '拉奇大王',
  iceKoopaKing: '冰霜龟王',
  bowser: '酷霸王',
};

function powerFor(theme: Theme): PowerKind {
  return theme === 'snow' ? 'ice' : theme === 'sky' ? 'propeller' : 'fire';
}

function parFor(width: number, boss: boolean): number {
  return Math.round(width / 6 + 10 + (boss ? 40 : 0));
}

// 平地段：第 12 行可放标记（@ / K / G）
function flat(width: number, marks: Record<number, string> = {}): string[] {
  const out: string[] = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      if (y >= 13) row += '#';
      else if (y === 12 && marks[x]) row += marks[x];
      else row += '.';
    }
    out.push(row);
  }
  return out;
}

function stitch(parts: string[][]): string[] {
  const out: string[] = new Array<string>(H).fill('');
  for (const p of parts) for (let y = 0; y < H; y++) out[y] += p[y];
  return out;
}

function withCeiling(map: string[], theme: Theme): string[] {
  if (theme !== 'cave' && theme !== 'castle') return map;
  const ch = theme === 'castle' ? '=' : '#';
  return map.map((row, y) => (y === 0 ? ch.repeat(row.length) : row));
}

function pool(theme: Theme, filter: (c: ChunkDef) => boolean = () => true): ChunkDef[] {
  return CHUNKS.filter((c) => (!c.themes || c.themes.includes(theme)) && filter(c));
}

// 按目标难度加权抽取（同一关内不重复）
function pickChunks(rng: Rng, candidates: ChunkDef[], targets: number[]): ChunkDef[] {
  const left = candidates.slice();
  const out: ChunkDef[] = [];
  for (const target of targets) {
    if (!left.length) left.push(...candidates.filter((c) => !out.includes(c)));
    if (!left.length) break;
    const pick = rng.weighted(left, (c) => {
      const d = c.diff - target;
      return Math.exp(-(d * d) / 0.9) + 0.002;
    });
    out.push(pick);
    left.splice(left.indexOf(pick), 1);
  }
  return out;
}

// 起点 8 列 + 区块（每 3 个之间插入 3 列检查点平地）+ 结尾
function layout(chunks: ChunkDef[], tail: string[]): string[] {
  const parts: string[][] = [flat(8, { 2: '@' })];
  chunks.forEach((c, i) => {
    parts.push(c.map);
    if ((i + 1) % 3 === 0 && i < chunks.length - 1) parts.push(flat(3, { 1: 'K' }));
  });
  parts.push(tail);
  return stitch(parts);
}

function stageTarget(stage: number): number {
  return Math.min(4.6, 1 + (stage - 1) * 0.42);
}

export function endlessTheme(stage: number): Theme {
  if (stage % 5 === 0) return BOSS_THEME[BOSS_CYCLE[(stage / 5 - 1) % BOSS_CYCLE.length]];
  return THEME_CYCLE[Math.floor((stage - 1) / 2) % THEME_CYCLE.length];
}

export function generateEndlessStage(stage: number, runSeed: number): LevelDef {
  const s = Math.max(1, Math.floor(stage));
  const rng = new Rng(hashString(`endless:${runSeed >>> 0}:${s}`));
  const target = stageTarget(s);
  if (s % 5 === 0) {
    const boss = BOSS_CYCLE[(s / 5 - 1) % BOSS_CYCLE.length];
    const theme = BOSS_THEME[boss];
    const chunks = pickChunks(rng, pool(theme, (c) => c.map[0].length <= 28), [target - 0.5, target]);
    const parts: string[][] = [flat(8, { 2: '@' }), ...chunks.map((c) => c.map), flat(3, { 1: 'K' }), BOSS_ARENAS[boss]];
    const map = withCeiling(stitch(parts), theme);
    return {
      id: `E-${s}`,
      name: `无尽冲刺 第${s}关 · ${BOSS_NAME[boss]}`,
      theme,
      map,
      par: parFor(map[0].length, true),
      power: powerFor(theme),
      music: boss === 'bowser' ? 'final' : 'boss',
      boss,
    };
  }
  const theme = endlessTheme(s);
  const n = 5 + Math.min(4, Math.floor(s / 2));
  const targets: number[] = [];
  for (let i = 0; i < n; i++) targets.push(target - 0.5 + (n > 1 ? i / (n - 1) : 0) + rng.range(-0.3, 0.3));
  const chunks = pickChunks(rng, pool(theme), targets);
  const map = withCeiling(layout(chunks, flat(14, { 1: 'G' })), theme);
  const music: SongId = theme;
  return {
    id: `E-${s}`,
    name: `无尽冲刺 第${s}关`,
    theme,
    map,
    par: parFor(map[0].length, false),
    power: powerFor(theme),
    music,
  };
}

export function generateDailyStage(dateKey: string): LevelDef {
  const seed = hashString(`daily:${dateKey}`);
  const rng = new Rng(seed);
  const theme = THEME_CYCLE[seed % THEME_CYCLE.length];
  const candidates = pool(theme, (c) => c.diff >= 2 && c.diff <= 4);
  const targets = [2, 2.5, 3, 3, 3.5, 3.5, 4, 3.5, 4].map((t) => t + rng.range(-0.4, 0.4));
  const chunks = pickChunks(rng, candidates, targets);
  const map = withCeiling(layout(chunks, flat(14, { 1: 'G' })), theme);
  const parts = dateKey.split('-').map((p) => parseInt(p, 10));
  const label = parts.length === 3 && !isNaN(parts[1]) && !isNaN(parts[2]) ? `${parts[1]}月${parts[2]}日` : dateKey;
  const music: SongId = theme;
  return {
    id: `D-${dateKey}`,
    name: `每日挑战 ${label}`,
    theme,
    map,
    par: parFor(map[0].length, false),
    power: powerFor(theme),
    music,
  };
}

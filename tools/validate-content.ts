// 内容校验：node tools/validate-content.ts
// 校验关卡/区块/歌曲/生成器的结构规则，并做近似可达性检查（见 tools/reach.ts）。有 ERROR 时退出码为 1。
import { LEGEND } from '../src/content/types.ts';
import type { LevelDef, Song, SongId, Theme } from '../src/content/types.ts';
import { LEVELS, WORLDS } from '../src/content/levels.ts';
import { CHUNKS } from '../src/content/chunks.ts';
import { SONGS } from '../src/content/songs.ts';
import { generateDailyStage, generateEndlessStage } from '../src/content/generator.ts';
import { buildGrid, reach, standReached, MODE_MAIN, MODE_NODASH, MODE_SECRET, MODE_STRICT } from './reach.ts';
import type { Mode, ReachResult } from './reach.ts';

declare const process: { exit(code?: number): never; argv: string[] };

const errors: string[] = [];
const warnings: string[] = [];
const confirmed: string[] = [];
const err = (m: string): void => {
  errors.push(m);
};

// 已人工确认的启发式误报：匹配到的 WARNING 会转为"已确认误报"并附说明
const KNOWN_FALSE_POSITIVES: { match: string; why: string }[] = [];

const warn = (m: string): void => {
  const fp = KNOWN_FALSE_POSITIVES.find((k) => m.includes(k.match));
  if (fp) confirmed.push(`${m}\n      → ${fp.why}`);
  else warnings.push(m);
};

const SONG_IDS: SongId[] = ['title', 'map', 'grass', 'cave', 'sky', 'snow', 'castle', 'boss', 'final', 'star', 'card', 'ending', 'clear', 'bossClear', 'death', 'gameover'];
const THEMES: Theme[] = ['grass', 'cave', 'sky', 'snow', 'castle'];
const SOLID_CH = new Set('#=B?MFIPS$X[]()^%!CeE|'.split(''));
const ENEMY_CH = 'gkfsphtyEe';
const PLACEHOLDERS = ['{JUMP}', '{DASH}', '{SKILL}', '{DOWN}', '{MOVE}', '{UP}'];

function norm(map: string[]): string[] {
  const w = Math.max(...map.map((r) => r.length));
  return map.map((r) => r.padEnd(w, '.'));
}

interface Pos {
  x: number;
  y: number;
}

function findAll(rows: string[], ch: string): Pos[] {
  const out: Pos[] = [];
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) if (r[x] === ch) out.push({ x, y });
  });
  return out;
}

function count(rows: string[], chars: string): number {
  let n = 0;
  for (const r of rows) for (const c of r) if (chars.includes(c)) n++;
  return n;
}

const at = (rows: string[], x: number, y: number): string => (y < 0 || y >= rows.length || x < 0 || x >= rows[0].length ? '.' : rows[y][x]);
const isSolidCh = (c: string): boolean => SOLID_CH.has(c);
const isEmptyCh = (c: string): boolean => c === '.' || c === ' ';

function hintLen(s: string): number {
  let t = s;
  for (const p of PLACEHOLDERS) t = t.split(p).join('键');
  return [...t].length;
}

// ---------------------------------------------------------------- 通用地图规则

function checkCommonMap(label: string, rows: string[]): void {
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const c = rows[y][x];
      if (!(c in LEGEND) && !(c >= '1' && c <= '9')) err(`${label}: 非法字符 '${c}' @(${x},${y})`);
    }
  }
  const W = rows[0].length;
  const H = rows.length;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = rows[y][x];
      if (c === '[' && at(rows, x + 1, y) !== ']') err(`${label}: '[' 右侧不是 ']' @(${x},${y})`);
      if (c === ']' && at(rows, x - 1, y) !== '[') err(`${label}: ']' 左侧不是 '[' @(${x},${y})`);
      if (c === '(' && at(rows, x + 1, y) !== ')') err(`${label}: '(' 右侧不是 ')' @(${x},${y})`);
      if (c === ')' && at(rows, x - 1, y) !== '(') err(`${label}: ')' 左侧不是 '(' @(${x},${y})`);
      if (c === '[') {
        let yy = y + 1;
        while (yy < H && at(rows, x, yy) === '(') yy++;
        const below = at(rows, x, yy);
        const belowR = at(rows, x + 1, yy);
        if (yy >= H || !isSolidCh(below) || below === '(' || !isSolidCh(belowR)) err(`${label}: 水管 @(${x},${y}) 底部没有落在实心地面上`);
      }
      if (c === 'p' && at(rows, x, y + 1) !== '[') err(`${label}: 食人花 p 不在 '[' 正上方 @(${x},${y})`);
      if (c >= '1' && c <= '9' && at(rows, x, y + 1) !== '[') err(`${label}: 传送数字 ${c} 不在 '[' 正上方 @(${x},${y})`);
      if (c === 't') {
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) {
          if (!isEmptyCh(at(rows, x + dx, y + dy))) err(`${label}: 咚咚 t @(${x},${y}) 的 2x2 区域被占用`);
        }
      }
      if (c === 'm') {
        for (let k = 1; k < 8; k++) {
          const cc = at(rows, x + k, y);
          if (isSolidCh(cc) || x + k >= W) err(`${label}: 横向移动平台 m @(${x},${y}) 路径上有障碍 (${x + k},${y})`);
        }
      }
      if (c === 'v') {
        for (let k = 1; k <= 6; k++) {
          for (let j = 0; j < 3; j++) {
            const cc = at(rows, x + j, y - k);
            if (isSolidCh(cc)) err(`${label}: 纵向移动平台 v @(${x},${y}) 上方路径有障碍 (${x + j},${y - k})`);
          }
        }
      }
    }
  }
  // 传送数字成对
  for (let d = 1; d <= 9; d++) {
    const n = count(rows, String(d));
    if (n !== 0 && n !== 2) err(`${label}: 传送数字 ${d} 出现 ${n} 次（必须恰好 2 次）`);
  }
  // 区域分隔列必须占满整列
  for (let x = 0; x < W; x++) {
    let bars = 0;
    for (let y = 0; y < H; y++) if (rows[y][x] === '|') bars++;
    if (bars > 0 && bars !== H) err(`${label}: 区域分隔列 x=${x} 没有占满整列（${bars}/${H}）`);
  }
}

// 无落脚点跨度：整列没有任何可站立物（实心/单向/移动平台/弹簧/掉落砖）的连续列
function voidSpans(rows: string[]): { x0: number; len: number; crystal: boolean }[] {
  const W = rows[0].length;
  const H = rows.length;
  const support = new Uint8Array(W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = rows[y][x];
      if (isSolidCh(c) || c === '-' || c === 'T' || c === '_' || c === 'R' || c === 'L' || c === '~') support[x] = 1;
      if (c === 'm') for (let k = 0; k < 8 && x + k < W; k++) support[x + k] = 1;
      if (c === 'v') for (let k = 0; k < 3 && x + k < W; k++) support[x + k] = 1;
    }
  }
  const out: { x0: number; len: number; crystal: boolean }[] = [];
  let x = 0;
  while (x < W) {
    if (support[x]) {
      x++;
      continue;
    }
    const x0 = x;
    while (x < W && !support[x]) x++;
    let crystal = false;
    for (let xx = x0; xx < x; xx++) for (let y = 0; y < H; y++) if (rows[y][xx] === 'D') crystal = true;
    out.push({ x0, len: x - x0, crystal });
  }
  return out;
}

// ---------------------------------------------------------------- 关卡

type Kind = 'campaign' | 'endless' | 'daily';

interface LevelStat {
  id: string;
  line: string;
}

const levelStats: LevelStat[] = [];

function runReach(rows: string[], mode: Mode, sx: number, sy: number, ceiling = false, sw0 = 0): ReachResult {
  const r = ceiling ? rows.map((row, y) => (y === 0 ? '#'.repeat(row.length) : row)) : rows;
  return reach(buildGrid(r), mode, sx, sy, sw0);
}

function reachedGoal(r: ReachResult, rows: string[], goal: Pos | null, gate: Pos | null, boss: Pos | null): boolean {
  if (goal) return standReached(r, goal.x, goal.y);
  if (!gate || !boss) return false;
  let pastGate = false;
  for (let y = 0; y < r.H && !pastGate; y++) for (let x = gate.x + 1; x < r.W; x++) if (standReached(r, x, y)) pastGate = true;
  let atBoss = false;
  for (let dx = -2; dx <= 2; dx++) if (standReached(r, boss.x + dx, boss.y)) atBoss = true;
  void rows;
  return pastGate && atBoss;
}

function checkLevel(lv: LevelDef, kind: Kind, opts: { world?: number; reach?: boolean; quiet?: boolean } = {}): void {
  const label = `关卡 ${lv.id}`;
  if (!lv.map || lv.map.length < 15) {
    err(`${label}: 地图高度不足 15 行`);
    return;
  }
  const raw = lv.map;
  const widths = new Set(raw.map((r) => r.length));
  if (widths.size > 1) warn(`${label}: 各行长度不一致 (${[...widths].join(',')})`);
  const rows = norm(raw);
  const W = rows[0].length;
  const H = rows.length;
  checkCommonMap(label, rows);
  const isBoss = !!lv.boss;
  const starts = findAll(rows, '@');
  const goals = findAll(rows, 'G');
  const gates = findAll(rows, 'A');
  const bosses = findAll(rows, 'Z');
  const stars = findAll(rows, '*');
  const hintsN = count(rows, 'i');
  const ks = findAll(rows, 'K');
  if (starts.length !== 1) err(`${label}: '@' 数量为 ${starts.length}（必须 1）`);
  const start = starts[0];
  if (start && !isSolidCh(at(rows, start.x, start.y + 1))) err(`${label}: '@' 正下方不是实心 @(${start.x},${start.y})`);
  if (start) {
    // 开头安全平地
    let l = start.x;
    let r = start.x;
    const flat = (x: number): boolean => isSolidCh(at(rows, x, start.y + 1)) && !isSolidCh(at(rows, x, start.y)) && !isSolidCh(at(rows, x, start.y - 1));
    while (l - 1 >= 0 && flat(l - 1)) l--;
    while (r + 1 < W && flat(r + 1)) r++;
    if (r - l + 1 < 6) warn(`${label}: 起点附近平地只有 ${r - l + 1} 格（建议 ≥6）`);
    for (let x = start.x; x <= Math.min(W - 1, start.x + 6); x++) {
      for (let y = 0; y < H; y++) if (ENEMY_CH.includes(rows[y][x]) && rows[y][x] !== 'p') warn(`${label}: 起点 6 格内有敌人 '${rows[y][x]}' @(${x},${y})`);
    }
  }
  if (isBoss) {
    if (goals.length) err(`${label}: Boss 关不应有 G`);
    if (gates.length !== 1) err(`${label}: 'A' 数量为 ${gates.length}（必须 1）`);
    if (bosses.length !== 1) err(`${label}: 'Z' 数量为 ${bosses.length}（必须 1）`);
    const A = gates[0];
    const Z = bosses[0];
    if (A) {
      const arena = W - 1 - A.x;
      if (arena < 26 || arena > 30) err(`${label}: 竞技场宽 ${arena}（大门之后应为 26~30 列）`);
      if (kind === 'campaign' && (A.x < 60 || A.x > 110)) err(`${label}: 闯关段长 ${A.x}（应为 60~110 列）`);
      for (let y = 2; y <= 12 && y < H; y++) if (isSolidCh(at(rows, A.x, y))) err(`${label}: 大门列 x=${A.x} 第 ${y} 行被实心挡住`);
      if (!isSolidCh(at(rows, A.x, 13))) err(`${label}: 大门列 x=${A.x} 下方没有地面`);
      for (let x = A.x + 1; x < W - 1; x++) if (!isSolidCh(at(rows, x, 13))) err(`${label}: 竞技场地面不平坦/有坑 x=${x}`);
      for (let y = 0; y < H; y++) if (!isSolidCh(at(rows, W - 1, y))) err(`${label}: 竞技场右端没有用实心墙封闭 (第 ${y} 行)`);
      const helpers = count(rows.map((r) => r.slice(A.x + 1)), '-T');
      if (helpers < 2) err(`${label}: 竞技场缺少单向平台/弹簧（${helpers}）`);
      for (const s of stars) if (s.x > A.x) err(`${label}: 星币 @(${s.x},${s.y}) 位于竞技场内（应放在闯关段）`);
      if (Z && Z.x <= A.x + (W - A.x) / 2) warn(`${label}: Boss 出生点 Z 不在竞技场右半边`);
      if (Z && !isSolidCh(at(rows, Z.x, Z.y + 1))) err(`${label}: Z 下方不是地面`);
    }
  } else {
    if (gates.length || bosses.length) err(`${label}: 非 Boss 关不应有 A/Z`);
    if (goals.length !== 1) err(`${label}: 'G' 数量为 ${goals.length}（必须 1）`);
    const G = goals[0];
    if (G) {
      if (!isSolidCh(at(rows, G.x, G.y + 1))) err(`${label}: G 下方不是地面`);
      for (let k = 1; k <= 9; k++) if (G.y - k >= 0 && !isEmptyCh(at(rows, G.x, G.y - k))) err(`${label}: G 上方第 ${k} 格不空 @(${G.x},${G.y - k})`);
      for (let k = 1; k <= 10; k++) {
        const x = G.x + k;
        if (!isSolidCh(at(rows, x, G.y + 1)) || isSolidCh(at(rows, x, G.y)) || x >= W || at(rows, x, G.y) === '|') err(`${label}: G 右侧第 ${k} 格不是平坦地面 @(${x},${G.y})`);
      }
    }
  }
  if (kind === 'campaign') {
    if (stars.length !== 3) err(`${label}: 星币数量 ${stars.length}（必须 3）`);
    if (!isBoss && (ks.length < 1 || ks.length > 2)) warn(`${label}: 检查点 K 数量 ${ks.length}（建议 1~2）`);
    if (!isBoss && H === 15 && (W < 180 || W > 280)) err(`${label}: 关卡宽度 ${W}（普通关应为 180~280）`);
    if (!isBoss && H > 15 && (W < 35 || W * H < 180 * 15)) err(`${label}: 竖向关卡 ${W}×${H} 偏小`);
  } else if (stars.length) err(`${label}: 生成关卡不应含星币`);
  for (const k of ks) if (!isSolidCh(at(rows, k.x, k.y + 1))) err(`${label}: 检查点 K 下方不是地面 @(${k.x},${k.y})`);
  const hints = lv.hints ?? [];
  if (hints.length !== hintsN) err(`${label}: hints 数量 ${hints.length} ≠ 'i' 数量 ${hintsN}`);
  hints.forEach((h, i) => {
    if (hintLen(h) > 24) warn(`${label}: 提示 ${i + 1} 过长（${hintLen(h)} 字）：${h}`);
    const ph = h.match(/\{[A-Z]+\}/g) ?? [];
    for (const p of ph) if (!PLACEHOLDERS.includes(p)) err(`${label}: 提示 ${i + 1} 含未知占位符 ${p}`);
  });
  const expectPar = Math.round((W * H) / 15 / 6 + 10 + (isBoss ? 40 : 0));
  if (Math.abs(lv.par - expectPar) > 3) warn(`${label}: par=${lv.par}，按公式应约为 ${expectPar}`);
  if (lv.music && !(lv.music in SONGS)) err(`${label}: music '${lv.music}' 不存在`);
  if (!THEMES.includes(lv.theme)) err(`${label}: 未知主题 ${lv.theme}`);
  // 区域宽度（摄像机）
  {
    let a0 = 0;
    for (let x = 0; x <= W; x++) {
      if (x === W || rows[0][x] === '|') {
        const w = x - a0;
        if (w > 0 && w < 35) warn(`${label}: 区域 [${a0},${x - 1}] 宽仅 ${w} 列，窄于最大视口 35 格`);
        a0 = x + 1;
      }
    }
  }
  // 无落脚点跨度
  for (const v of voidSpans(rows)) {
    if (v.crystal) continue;
    if (v.len >= 8) warn(`${label}: x=${v.x0}~${v.x0 + v.len - 1} 连续 ${v.len} 列没有任何落脚点（超出冲刺规格）`);
    else if (v.len >= 6 && (opts.world === 1 && lv.id === '1-1')) warn(`${label}: x=${v.x0} 处 ${v.len} 列宽的坑对 1-1 太难`);
  }

  // ---------------- 统计
  const enemies: Record<string, number> = {};
  for (const c of 'gkfsphty') {
    const n = count(rows, c);
    if (n) enemies[c] = n;
  }
  const enemyTotal = Object.values(enemies).reduce((a, b) => a + b, 0);
  const mech: [string, string][] = [
    ['X', '裂纹砖'], ['D', '水晶'], ['T', '弹簧'], ['!', '开关'], ['R', '红砖'], ['L', '蓝砖'], ['m', '横移台'], ['v', '升降台'],
    ['_', '掉落砖'], ['-', '单向台'], ['%', '冰'], ['C', '炮台'], ['^', '尖刺'], ['~', '岩浆'], ['e', '火棍'], ['E', '火棍'],
    ['H', '隐藏币'], ['U', '隐藏道具'], ['$', '金币砖'], ['M', 'M砖'], ['F', '火花'], ['I', '冰花'], ['P', '螺旋桨'], ['S', '星星'],
  ];
  const mechParts: string[] = [];
  const merged = new Map<string, number>();
  for (const [c, name] of mech) {
    const n = count(rows, c);
    if (n) merged.set(name, (merged.get(name) ?? 0) + n);
  }
  for (const [name, n] of merged) mechParts.push(`${name}${n}`);
  const pipes = count(rows, '[');
  let warps = 0;
  for (let d = 1; d <= 9; d++) if (count(rows, String(d)) === 2) warps++;
  const coins = count(rows, 'o');
  const qb = count(rows, '?');

  // ---------------- 可达性
  let reachText = '';
  if (opts.reach !== false && start) {
    const G = goals[0] ?? null;
    const A = gates[0] ?? null;
    const Z = bosses[0] ?? null;
    const main = runReach(rows, MODE_MAIN, start.x, start.y);
    const ok = reachedGoal(main, rows, G, A, Z);
    if (!ok) {
      const target = G ? `终点 G(${G.x},${G.y})` : `大门/Boss A(${A?.x}) Z(${Z?.x},${Z?.y})`;
      warn(`${label}: 不可达 —— ${target}；最远到达可站立格 (${main.best[0]},${main.best[1]})`);
    }
    const parts: string[] = [ok ? '通关✓' : '通关✗'];
    if (ok) {
      const strict = runReach(rows, MODE_STRICT, start.x, start.y);
      if (!reachedGoal(strict, rows, G, A, Z)) parts.push('需破砖');
      const nd = runReach(rows, MODE_NODASH, start.x, start.y);
      const ndOk = reachedGoal(nd, rows, G, A, Z);
      parts.push(ndOk ? '免冲刺✓' : '需冲刺');
      if (!ndOk && lv.id === '1-1') warn(`${label}: 1-1 应当不需要冲刺即可通关`);
      // 全部检查点可达
      for (const k of ks) if (!standReached(main, k.x, k.y)) warn(`${label}: 检查点 K(${k.x},${k.y}) 不可达`);
    }
    if (kind === 'campaign') {
      const secret: Mode = { ...MODE_SECRET, prop: lv.power === 'propeller' || count(rows, 'P') > 0 };
      const sr = runReach(rows, secret, start.x, start.y);
      let got = 0;
      for (const s of stars) {
        const idx = s.y * W + s.x;
        if (sr.touched && sr.touched[idx]) got++;
        else warn(`${label}: 星币 *(${s.x},${s.y}) 不可达`);
      }
      parts.push(`星币${got}/${stars.length}`);
      // 传送水管两端都应能到达（至少一端在主路线上）
      for (let d = 1; d <= 9; d++) {
        const ps = findAll(rows, String(d));
        if (ps.length !== 2) continue;
        const a = standReached(sr, ps[0].x, ps[0].y) || standReached(sr, ps[0].x + 1, ps[0].y);
        const b = standReached(sr, ps[1].x, ps[1].y) || standReached(sr, ps[1].x + 1, ps[1].y);
        if (!a && !b) warn(`${label}: 传送水管 ${d} 两端都不可达`);
      }
    }
    reachText = parts.join(' ');
  }
  if (!opts.quiet) {
    const enemyText = Object.entries(enemies).map(([c, n]) => `${c}${n}`).join(' ');
    levelStats.push({
      id: lv.id,
      line: `${lv.id.padEnd(6)} ${lv.name}〔${lv.theme}${lv.boss ? '·' + lv.boss : ''}〕 ${W}×${H} par${lv.par} | 敌${enemyTotal}(${enemyText}) | 币o${coins} ?${qb} | ★${stars.length} | 管${pipes} 传送${warps} 提示${hintsN} K${ks.length} | ${mechParts.join(' ')} | ${reachText}`,
    });
  }
  void H;
}

// ---------------------------------------------------------------- 战役

function checkCampaign(): void {
  if (WORLDS.length !== 5) err(`WORLDS 数量 ${WORLDS.length}（应为 5）`);
  if (LEVELS.length !== 20) err(`LEVELS 数量 ${LEVELS.length}（应为 20）`);
  const ids = new Set<string>();
  for (const lv of LEVELS) {
    if (ids.has(lv.id)) err(`关卡 id 重复 ${lv.id}`);
    ids.add(lv.id);
  }
  const expectTheme: Theme[] = ['grass', 'cave', 'sky', 'snow', 'castle'];
  const expectBoss = ['goombaKing', 'hammerKing', 'lakituKing', 'iceKoopaKing', 'bowser'];
  WORLDS.forEach((w, wi) => {
    if (w.id !== wi + 1) err(`世界 ${wi + 1} 的 id 为 ${w.id}`);
    if (w.theme !== expectTheme[wi]) err(`世界 ${w.id} 主题应为 ${expectTheme[wi]}`);
    if (w.levels.length !== 4) err(`世界 ${w.id} 关卡数 ${w.levels.length}`);
    w.levels.forEach((id, li) => {
      if (id !== `${wi + 1}-${li + 1}`) err(`世界 ${w.id} 第 ${li + 1} 关 id 为 ${id}`);
      const lv = LEVELS.find((l) => l.id === id);
      if (!lv) {
        err(`世界 ${w.id} 引用了不存在的关卡 ${id}`);
        return;
      }
      if (lv.theme !== w.theme) err(`关卡 ${id} 主题 ${lv.theme} 与世界主题 ${w.theme} 不一致`);
      if (li === 3 && lv.boss !== expectBoss[wi]) err(`关卡 ${id} 应为 Boss ${expectBoss[wi]}`);
      if (li !== 3 && lv.boss) err(`关卡 ${id} 不应是 Boss 关`);
      if (wi === 2 && lv.power !== 'propeller') err(`关卡 ${id} power 应为 propeller`);
      if (wi === 3 && lv.power !== 'ice') err(`关卡 ${id} power 应为 ice`);
    });
  });
  for (const lv of LEVELS) {
    const wi = Number(lv.id.split('-')[0]);
    checkLevel(lv, 'campaign', { world: wi });
  }
}

// ---------------------------------------------------------------- 区块

const chunkLines: string[] = [];

function checkChunks(): void {
  const ids = new Set<string>();
  const byDiff = [0, 0, 0, 0, 0, 0];
  const FORBID = '@GKAZ|i*123456789';
  const themeOnly: Record<string, Theme[]> = { '~': ['castle'], t: ['castle'], y: ['castle'], e: ['castle', 'cave'], E: ['castle', 'cave'], '%': ['snow'], C: ['sky', 'castle'] };
  for (const c of CHUNKS) {
    const label = `区块 ${c.id}`;
    if (ids.has(c.id)) err(`${label}: id 重复`);
    ids.add(c.id);
    if (![1, 2, 3, 4, 5].includes(c.diff)) err(`${label}: diff 非法 ${c.diff}`);
    byDiff[c.diff]++;
    const rows = c.map;
    if (rows.length !== 15) {
      err(`${label}: 行数 ${rows.length}（必须 15）`);
      continue;
    }
    const W = rows[0].length;
    if (rows.some((r) => r.length !== W)) err(`${label}: 各行不等长`);
    if (W < 12 || W > 32) err(`${label}: 宽度 ${W}（应为 12~32）`);
    const nr = norm(rows);
    checkCommonMap(label, nr);
    for (const x of [0, 1, W - 2, W - 1]) {
      for (let y = 0; y < 15; y++) {
        const ch = nr[y][x];
        if (y >= 13 && ch !== '#') err(`${label}: 边缘列 x=${x} 第 ${y} 行应为 '#'`);
        if (y <= 12 && ch !== '.') err(`${label}: 边缘列 x=${x} 第 ${y} 行应为 '.'`);
      }
    }
    if (nr[0].replace(/\./g, '') !== '') err(`${label}: 第 0 行必须为空（洞窟/城堡主题会在此加天花板）`);
    for (const r of nr) for (const ch of r) if (FORBID.includes(ch)) err(`${label}: 含禁用字符 '${ch}'`);
    for (const [ch, allowed] of Object.entries(themeOnly)) {
      if (!nr.some((r) => r.includes(ch))) continue;
      if (!c.themes || c.themes.some((t) => !allowed.includes(t))) err(`${label}: 含主题专属元素 '${ch}'，themes 只能取 ${allowed.join('/')}（当前 ${c.themes?.join('/') ?? '无'}）`);
    }
    const coins = count(nr, 'o') + count(nr, '?$');
    if (coins === 0) warn(`${label}: 没有任何金币/问号砖`);
    // 可达性：左入口 (1,12) → 右出口 (W-2,12)
    const main = runReach(nr, MODE_MAIN, 1, 12);
    let ok = standReached(main, W - 2, 12) || standReached(main, W - 1, 12);
    if (!ok) warn(`${label}: 左入口无法到达右出口；最远 (${main.best[0]},${main.best[1]})`);
    const ceilingThemes = !c.themes || c.themes.includes('cave') || c.themes.includes('castle');
    if (ok && ceilingThemes) {
      const cr = runReach(nr, MODE_MAIN, 1, 12, true);
      if (!(standReached(cr, W - 2, 12) || standReached(cr, W - 1, 12))) {
        warn(`${label}: 加天花板（洞窟/城堡）后无法通过；最远 (${cr.best[0]},${cr.best[1]})`);
        ok = false;
      }
    }
    if (ok && nr.some((r) => r.includes('R') || r.includes('L'))) {
      // 开关状态在整关内共享：区块必须在 ON/OFF 两种初始状态下都能通过
      const r1 = runReach(nr, MODE_MAIN, 1, 12, false, 1);
      if (!(standReached(r1, W - 2, 12) || standReached(r1, W - 1, 12))) {
        warn(`${label}: 以 OFF 状态进入时无法通过；最远 (${r1.best[0]},${r1.best[1]})`);
        ok = false;
      }
    }
    let nd = '';
    if (ok) {
      const r2 = runReach(nr, MODE_NODASH, 1, 12);
      const ndOk = standReached(r2, W - 2, 12) || standReached(r2, W - 1, 12);
      nd = ndOk ? '免冲刺' : '需冲刺';
      if (!ndOk && c.diff === 1) warn(`${label}: 1 级区块不应强制冲刺`);
    }
    for (const v of voidSpans(nr)) if (!v.crystal && v.len >= 8) warn(`${label}: x=${v.x0} 起连续 ${v.len} 列没有落脚点`);
    const enemies = count(nr, 'gkfsphty');
    chunkLines.push(`  ${c.id.padEnd(16)} d${c.diff} ${String(W).padStart(2)}列 ${(c.themes ?? ['通用']).join('/').padEnd(11)} 敌${enemies} 币${coins} ${ok ? '✓' : '✗'}${nd}`);
  }
  if (CHUNKS.length < 70) err(`区块数量 ${CHUNKS.length}（至少 70）`);
  chunkLines.unshift(`区块数量 ${CHUNKS.length}：1级${byDiff[1]} 2级${byDiff[2]} 3级${byDiff[3]} 4级${byDiff[4]} 5级${byDiff[5]}`);
  // 每个主题每个难度附近都要有足够区块
  for (const th of THEMES) {
    const pool = CHUNKS.filter((c) => !c.themes || c.themes.includes(th));
    for (let d = 1; d <= 5; d++) {
      const near = pool.filter((c) => Math.abs(c.diff - d) <= 1).length;
      if (near < 10) warn(`主题 ${th} 难度 ${d}±1 的可用区块只有 ${near} 个`);
    }
  }
}

// ---------------------------------------------------------------- 歌曲

const songLines: string[] = [];
const NOTE_RE = /^[A-G](#|b)?[1-7]$/;

function toks(s: string | undefined): string[] {
  if (!s) return [];
  return s.split(/\s+/).filter((t) => t && t !== '|');
}

function checkSongs(): void {
  const jingles: Record<string, [number, number]> = { clear: [3, 4.5], bossClear: [4.5, 6], death: [1.5, 2.8], gameover: [3.5, 5] };
  for (const id of SONG_IDS) {
    const song: Song | undefined = SONGS[id];
    const label = `歌曲 ${id}`;
    if (!song) {
      err(`${label}: 缺失`);
      continue;
    }
    if (!(song.bpm > 30 && song.bpm < 300)) err(`${label}: bpm 非法 ${song.bpm}`);
    const spb = song.steps ?? 4;
    for (const d of [song.duty1, song.duty2]) if (d !== undefined && ![0.125, 0.25, 0.5].includes(d)) err(`${label}: duty 非法 ${d}`);
    let total = 0;
    const partLens = new Map<string, number>();
    for (const [name, part] of Object.entries(song.parts)) {
      let len = -1;
      for (const ch of ['sq1', 'sq2', 'tri', 'noi'] as const) {
        const s = part[ch];
        if (s === undefined) continue;
        const ts = toks(s);
        ts.forEach((t, i) => {
          const ok = ch === 'noi' ? /^[ksho.]$/.test(t) : NOTE_RE.test(t) || t === '-' || t === '.';
          if (!ok) err(`${label}.${name}.${ch}: 非法 token '${t}' (#${i})`);
        });
        if (ch !== 'noi' && ts[0] === '-') warn(`${label}.${name}.${ch}: 以 '-' 开头（会延续上一段的音）`);
        if (len === -1) len = ts.length;
        else if (len !== ts.length) err(`${label}.${name}: 声道长度不一致（${ch}=${ts.length}，其他=${len}）`);
      }
      if (len <= 0) err(`${label}.${name}: 空段落`);
      partLens.set(name, len);
    }
    for (const p of song.order) {
      if (!partLens.has(p)) err(`${label}: order 引用了不存在的段落 '${p}'`);
      else total += partLens.get(p) ?? 0;
    }
    const secs = (total * 60) / song.bpm / spb;
    const bars = total / (spb * 4);
    const distinct = new Set(song.order).size;
    const loop = song.loop !== false;
    if (id in jingles) {
      if (loop) err(`${label}: 应为非循环 jingle（loop:false）`);
      const [a, b] = jingles[id];
      if (secs < a || secs > b) warn(`${label}: 时长 ${secs.toFixed(1)}s，建议 ${a}~${b}s`);
    } else {
      if (!loop) err(`${label}: 应为循环曲`);
      if (bars < 16 || bars > 32) warn(`${label}: ${bars} 小节（建议 16~32）`);
      if (distinct < 3) warn(`${label}: 只有 ${distinct} 个不同段落（建议 ≥3）`);
    }
    songLines.push(`  ${id.padEnd(10)} ${String(song.bpm).padStart(3)}bpm ${bars.toFixed(1).padStart(5)}小节 ${secs.toFixed(1).padStart(5)}s 段落${distinct} ${loop ? '循环' : '单次'}`);
  }
}

// ---------------------------------------------------------------- 生成器

const genLines: string[] = [];

function checkGenerator(): void {
  const seeds = [1, 42, 12345, 987654321];
  const bossTheme: Record<string, Theme> = { goombaKing: 'grass', hammerKing: 'cave', lakituKing: 'sky', iceKoopaKing: 'snow', bowser: 'castle' };
  let n = 0;
  let unreachable = 0;
  const t0 = Date.now();
  for (const seed of seeds) {
    for (let stage = 1; stage <= 30; stage++) {
      const a = generateEndlessStage(stage, seed);
      const b = generateEndlessStage(stage, seed);
      if (JSON.stringify(a) !== JSON.stringify(b)) err(`无尽 stage ${stage} seed ${seed}: 结果不确定`);
      if (a.id !== `E-${stage}`) err(`无尽 stage ${stage}: id 应为 E-${stage}`);
      if (a.map.length !== 15) err(`无尽 ${a.id}: 高度 ${a.map.length}`);
      const isBoss = stage % 5 === 0;
      if (isBoss !== !!a.boss) err(`无尽 ${a.id}: Boss 关判定错误`);
      if (isBoss) {
        const expect = ['goombaKing', 'hammerKing', 'lakituKing', 'iceKoopaKing', 'bowser'][(stage / 5 - 1) % 5];
        if (a.boss !== expect) err(`无尽 ${a.id}: Boss 应为 ${expect}，实际 ${a.boss}`);
        if (a.boss && a.theme !== bossTheme[a.boss]) err(`无尽 ${a.id}: Boss 主题不对应`);
      } else {
        const expectTheme = THEMES[Math.floor((stage - 1) / 2) % 5];
        if (a.theme !== expectTheme) err(`无尽 ${a.id}: 主题应为 ${expectTheme}，实际 ${a.theme}`);
      }
      const expectPower = a.theme === 'snow' ? 'ice' : a.theme === 'sky' ? 'propeller' : 'fire';
      if (a.power !== expectPower) err(`无尽 ${a.id}: power 应为 ${expectPower}`);
      if ((a.theme === 'cave' || a.theme === 'castle') && !/^[#=]+$/.test(a.map[0])) err(`无尽 ${a.id}: ${a.theme} 主题第 0 行应为天花板`);
      const before = warnings.length;
      checkLevel(a, 'endless', { reach: seed === 1 || seed === 12345, quiet: true });
      if (warnings.length > before) {
        unreachable++;
        for (let i = before; i < warnings.length; i++) warnings[i] = `[seed ${seed}] ${warnings[i]}`;
      }
      if (stage <= 12 && seed === 1) {
        const W = a.map[0].length;
        genLines.push(`  ${a.id.padEnd(5)} ${a.name} ${a.theme.padEnd(6)} ${String(W).padStart(3)}列 par${a.par}${a.boss ? ' Boss:' + a.boss : ''}`);
      }
      n++;
    }
  }
  const dates = ['2026-01-01', '2026-02-14', '2026-03-09', '2026-04-30', '2026-05-20', '2026-06-18', '2026-07-04', '2026-08-15', '2026-09-10', '2026-10-31', '2026-11-11', '2026-12-05'];
  for (const d of dates) {
    const a = generateDailyStage(d);
    const b = generateDailyStage(d);
    if (JSON.stringify(a) !== JSON.stringify(b)) err(`每日 ${d}: 结果不确定`);
    if (a.id !== `D-${d}`) err(`每日 ${d}: id 应为 D-${d}`);
    if (a.boss) err(`每日 ${d}: 不应有 Boss`);
    const [, mm, dd] = d.split('-').map(Number);
    if (!a.name.includes(`${mm}月${dd}日`)) err(`每日 ${d}: 名称应含 ${mm}月${dd}日（${a.name}）`);
    const before = warnings.length;
    checkLevel(a, 'daily', { quiet: true });
    if (warnings.length > before) unreachable++;
    genLines.push(`  ${a.id} ${a.name} ${a.theme} ${a.map[0].length}列 par${a.par}`);
    n++;
  }
  const s1 = JSON.stringify(generateEndlessStage(3, 1));
  const s2 = JSON.stringify(generateEndlessStage(3, 2));
  if (s1 === s2) warn('无尽模式：不同 runSeed 生成了相同关卡');
  genLines.unshift(`生成关卡 ${n} 个（无尽 stage1~30 × ${seeds.length} 种子 + 每日 ${dates.length} 天），有问题的 ${unreachable} 个，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

// ---------------------------------------------------------------- main

const t0 = Date.now();
checkCampaign();
checkChunks();
checkSongs();
checkGenerator();

console.log('==================== 战役关卡 ====================');
for (const s of levelStats) console.log(s.line);
console.log('\n==================== 区块 ====================');
console.log(chunkLines[0]);
if (process.argv.includes('--chunks')) for (const l of chunkLines.slice(1)) console.log(l);
console.log('\n==================== 歌曲 ====================');
for (const l of songLines) console.log(l);
console.log('\n==================== 生成器 ====================');
for (const l of genLines) console.log(l);
console.log('');
if (confirmed.length) {
  console.log(`已确认的启发式误报 ${confirmed.length} 条：`);
  for (const c of confirmed) console.log('  [误报] ' + c);
}
for (const w of warnings) console.log('WARNING ' + w);
for (const e of errors) console.log('ERROR   ' + e);
console.log(`\n结果：${errors.length} 个错误，${warnings.length} 个警告，${confirmed.length} 个已确认误报（用时 ${((Date.now() - t0) / 1000).toFixed(1)}s）`);
if (errors.length) process.exit(1);

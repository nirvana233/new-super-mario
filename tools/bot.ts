// 无头机器人：用真实引擎物理验证关卡可通关。
// 用法：node tools/bot.ts [关卡id...] [--stars] [--endless] [--daily] [--boss] [--budget=N] [--small]
// 方法：以"宏动作"（8 帧一组的输入序列）为单位做带去重的 best-first 搜索，分支时深拷贝整个 World。
import { World } from '../src/game/world.ts';
import type { SessionLike, WorldOpts } from '../src/game/world.ts';
import type { Input } from '../src/engine/input.ts';
import type { LevelDef } from '../src/content/types.ts';
import { LEVELS } from '../src/content/levels.ts';
import { generateDailyStage, generateEndlessStage } from '../src/content/generator.ts';
import { CHUNKS } from '../src/content/chunks.ts';
import { SOLID, T } from '../src/game/tiles.ts';

declare const process: { argv: string[]; exit(code?: number): never; stdout: { write(s: string): void } };

// ---------------------------------------------------------------- 确定性随机数：状态挂在 world 上，随克隆一起复制
type RngHost = { __rs: number };
let active: RngHost = { __rs: 0x2f6b1a3 };
Math.random = (): number => {
  let s = (active.__rs + 0x6d2b79f5) | 0;
  active.__rs = s;
  s = Math.imul(s ^ (s >>> 15), 1 | s);
  s ^= s + Math.imul(s ^ (s >>> 7), 61 | s);
  return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- 假输入 / 假会话
interface Frame {
  x: number;
  y: number;
  j: boolean; // 按住跳
  pj: boolean; // 本帧按下跳
  pd: boolean; // 本帧按下冲刺
  ps: boolean; // 本帧按下技能
  sk: boolean; // 按住技能
}
const cur: Frame = { x: 0, y: 0, j: false, pj: false, pd: false, ps: false, sk: false };
const input = {
  axisX: (): number => cur.x,
  axisY: (): number => cur.y,
  pressed: (b: string): boolean => (b === 'jump' ? cur.pj : b === 'dash' ? cur.pd : b === 'skill' ? cur.ps : false),
  down: (b: string): boolean => (b === 'jump' ? cur.j : b === 'skill' ? cur.sk : false),
  released: (): boolean => false,
} as unknown as Input;

function makeSession(kind: SessionLike['kind']): SessionLike {
  return { kind, hearts: 3, maxHearts: 3, label: '', onClear() {}, onDeath() {}, onEvent() {} };
}

const noopParticles = {
  add() {},
  dust() {},
  burst() {},
  sparkle() {},
  debris() {},
  text() {},
  ring() {},
  update() {},
  draw() {},
};

// ---------------------------------------------------------------- 深拷贝（保留原型、处理循环引用、共享只读对象）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function deep(o: Any, seen: Map<Any, Any>): Any {
  if (o === null || typeof o !== 'object') return o;
  const hit = seen.get(o);
  if (hit !== undefined) return hit;
  if (ArrayBuffer.isView(o)) {
    const c = (o as Any).slice();
    seen.set(o, c);
    return c;
  }
  if (Array.isArray(o)) {
    const c: Any[] = new Array(o.length);
    seen.set(o, c);
    for (let i = 0; i < o.length; i++) c[i] = deep(o[i], seen);
    return c;
  }
  if (o instanceof Map) {
    const c = new Map();
    seen.set(o, c);
    for (const [k, v] of o) c.set(deep(k, seen), deep(v, seen));
    return c;
  }
  if (o instanceof Set) {
    const c = new Set();
    seen.set(o, c);
    for (const v of o) c.add(deep(v, seen));
    return c;
  }
  const c = Object.create(Object.getPrototypeOf(o));
  seen.set(o, c);
  for (const k of Object.keys(o)) c[k] = deep(o[k], seen);
  return c;
}

let shared: Any[] = [];
export function cloneWorld(w: World): World {
  const seen = new Map<Any, Any>();
  for (const s of shared) seen.set(s, s);
  return deep(w, seen) as World;
}

// ---------------------------------------------------------------- 宏动作
const ML = 8;
function mk(f: (i: number) => Partial<Frame>, n = ML): Frame[] {
  const out: Frame[] = [];
  for (let i = 0; i < n; i++) out.push({ x: 0, y: 0, j: false, pj: false, pd: false, ps: false, sk: false, ...f(i) });
  return out;
}
const MACROS: Record<string, Frame[]> = {
  R: mk(() => ({ x: 1 })),
  L: mk(() => ({ x: -1 })),
  N: mk(() => ({})),
  RJ: mk((i) => ({ x: 1, pj: i === 0, j: true })),
  RJs: mk((i) => ({ x: 1, pj: i === 0, j: i < 3 })),
  J: mk((i) => ({ pj: i === 0, j: true })),
  LJ: mk((i) => ({ x: -1, pj: i === 0, j: true })),
  LJs: mk((i) => ({ x: -1, pj: i === 0, j: i < 3 })),
  RH: mk(() => ({ x: 1, j: true })),
  LH: mk(() => ({ x: -1, j: true })),
  H: mk(() => ({ j: true })),
  RD: mk((i) => ({ x: 1, pd: i === 0 })),
  RUD: mk((i) => ({ x: 1, y: i === 0 ? -1 : 0, pd: i === 0, j: true })),
  UD: mk((i) => ({ y: i === 0 ? -1 : 0, pd: i === 0, j: true })),
  LUD: mk((i) => ({ x: -1, y: i === 0 ? -1 : 0, pd: i === 0, j: true })),
  LD: mk((i) => ({ x: -1, pd: i === 0 })),
  RDD: mk((i) => ({ x: 1, y: i === 0 ? 1 : 0, pd: i === 0 })),
  P: mk((i) => ({ y: i < 2 ? 1 : 0, pd: i === 0 })),
  DN: mk(() => ({ y: 1 })),
  RDN: mk((i) => (i < 2 ? { x: 1 } : { y: 1 })),
  LDN: mk((i) => (i < 2 ? { x: -1 } : { y: 1 })),
  Rt: mk((i) => (i < 2 ? { x: 1 } : {})),
  Lt: mk((i) => (i < 2 ? { x: -1 } : {})),
  DJ: mk((i) => ({ y: 1, pj: i === 0 })),
  SK: mk((i) => ({ x: 1, ps: i === 0, sk: true, j: true })),
  SKN: mk((i) => ({ ps: i === 0, sk: true, j: true })),
  RSK: mk(() => ({ x: 1, sk: true, j: true })),
};
const GROUND_ACTS = ['R', 'RJ', 'RJs', 'J', 'L', 'LJ', 'N', 'RD', 'RUD', 'UD', 'LUD', 'LD'];
const AIR_ACTS = ['R', 'RH', 'L', 'LH', 'H', 'N', 'RJ', 'LJ', 'RD', 'RUD', 'UD', 'LUD', 'LD', 'RDD', 'P'];

// ---------------------------------------------------------------- 距离场（启发式）
interface Field {
  W: number;
  H: number;
  d: Float32Array; // 开关 ON 时的距离
  d2: Float32Array; // 开关 OFF 时的距离
}

export function buildField(w: World, targets: [number, number][]): Field {
  const on = buildOne(w, targets, true);
  const hasSwitch = w.level.tiles.some((t) => t === T.RED || t === T.BLUE);
  return { W: w.level.w, H: w.level.h, d: on, d2: hasSwitch ? buildOne(w, targets, false) : on };
}

function buildOne(w: World, targets: [number, number][], switchOn: boolean): Float32Array {
  const L = w.level;
  const W = L.w;
  const H = L.h;
  const d = new Float32Array(W * H).fill(Infinity);
  const cost = (x: number, y: number): number => {
    const t = L.tiles[y * W + x];
    if (t === T.SPIKES || t === T.LAVA) return Infinity;
    if (t === T.BRICK || t === T.DASH) return 3;
    // 当前状态下实心的红/蓝砖：代价很高但有限，促使机器人先去切换开关
    if (t === T.RED) return switchOn ? 25 : 1;
    if (t === T.BLUE) return switchOn ? 1 : 25;
    if (t === T.HIDDEN_COIN || t === T.HIDDEN_POWER) return 1;
    return SOLID[t] ? Infinity : 1;
  };
  // 传送水管：管口上方格子互相连通
  const warp = new Map<number, number[]>();
  for (const [, arr] of L.pipes) {
    if (arr.length !== 2) continue;
    const cells = arr.map((p) => [p.tx, p.ty - 1, p.tx + 1, p.ty - 1]);
    for (let i = 0; i < 2; i++) {
      const [ax, ay, bx, by] = cells[i];
      const [cx, cy] = cells[1 - i];
      for (const k of [ay * W + ax, by * W + bx]) warp.set(k, [...(warp.get(k) ?? []), cy * W + cx]);
    }
  }
  // 支撑：脚下 5 格内有可站立物，或左右相邻有墙（可蹬墙/贴墙）
  const solidish = (x: number, y: number): boolean => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const t = L.tiles[y * W + x];
    return (SOLID[t] === 1 && t !== T.SPIKES) || t === T.SEMI || t === T.RED || t === T.BLUE;
  };
  const support = new Uint8Array(W * H);
  const springs = new Set<number>();
  for (const e of w.entities) {
    const n = (e.constructor as { name: string }).name;
    if (n === 'Spring' || n === 'MovingPlatform' || n === 'Crystal' || n === 'Donut') springs.add(Math.floor(e.y / 16) * W + Math.floor(e.x / 16));
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // 竖井：一侧紧贴墙、另一侧 4 格内也有墙，才能来回蹬墙上升
      let ok = false;
      for (const side of [-1, 1]) {
        if (!solidish(x + side, y) && !solidish(x + side, y + 1)) continue;
        for (let k = 1; k <= 4 && !ok; k++) if (solidish(x - side * k, y) || solidish(x - side * k, y + 1)) ok = true;
      }
      for (let k = 1; k <= 5 && !ok; k++) for (let dx = -1; dx <= 1 && !ok; dx++) if (solidish(x + dx, y + k)) ok = true;
      for (let k = 0; k <= 14 && !ok; k++) for (let dx = -2; dx <= 2 && !ok; dx++) if (springs.has((y + k) * W + x + dx)) ok = true;
      if (ok) support[y * W + x] = 1;
    }
  // 简单 Dijkstra（桶队列）
  const buckets: number[][] = [];
  const push = (k: number, v: number): void => {
    if (v >= d[k]) return;
    d[k] = v;
    const b = Math.floor(v);
    (buckets[b] ??= []).push(k);
  };
  for (const [x, y] of targets) if (x >= 0 && y >= 0 && x < W && y < H && cost(x, y) < Infinity) push(y * W + x, 0);
  for (let b = 0; b < buckets.length; b++) {
    const list = buckets[b];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      if (Math.floor(d[k]) !== b) continue;
      const x = k % W;
      const y = (k - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        let c = cost(nx, ny);
        if (c === Infinity) continue;
        // 反向搜索：从 (nx,ny) 走到 (x,y)。dy=1 表示玩家从下方 (nx,ny) 向上到 (x,y)：附近没有支撑（脚下 4 格内的地面/平台、或相邻墙壁）时代价更高
        if (dy === 1 && !support[ny * W + nx]) c += 5;
        push(ny * W + nx, d[k] + c);
      }
      const ws = warp.get(k);
      if (ws) for (const k2 of ws) push(k2, d[k] + 2);
    }
  }
  return d;
}

function hOf(f0: Field, w: World): number {
  const f = { W: f0.W, H: f0.H, d: w.switchOn ? f0.d : f0.d2 };
  const p = w.player;
  const tx = Math.floor(p.cx / 16);
  const ty = Math.floor((p.bottom - 6) / 16);
  let best = Infinity;
  for (const [dx, dy, add] of [[0, 0, 0], [0, -1, 0.5], [1, 0, 1], [-1, 0, 1], [0, 1, 1]]) {
    const x = tx + dx;
    const y = ty + dy;
    if (x < 0 || x >= f.W) continue;
    if (y < 0) {
      // 地图上方开放：按最近的可达格估算
      const v = f.d[x] + (0 - y);
      if (v + add < best) best = v + add;
      continue;
    }
    if (y >= f.H) continue;
    const v = f.d[y * f.W + x] + add;
    if (v < best) best = v;
  }
  return best === Infinity ? 999 : best;
}

// ---------------------------------------------------------------- 搜索
interface Node {
  w: World | null;
  f: number;
  h: number;
  frames: number;
  hurt: number;
  parent: Node | null;
  act: string;
}

class Heap {
  a: Node[] = [];
  push(n: Node): void {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): Node | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size(): number {
    return this.a.length;
  }
  // 裁剪时保留多样性：每个格子先保留最好的 3 个节点，再按 f 补足
  trim(keep: number, cell: (n: Node) => number): void {
    this.a.sort((x, y) => x.f - y.f);
    const per = new Map<number, number>();
    const first: Node[] = [];
    const rest: Node[] = [];
    for (const n of this.a) {
      const c = cell(n);
      const k = per.get(c) ?? 0;
      if (k < 3) {
        per.set(c, k + 1);
        first.push(n);
      } else rest.push(n);
    }
    const out = first.length >= keep ? first.slice(0, keep) : first.concat(rest.slice(0, keep - first.length));
    this.a = [];
    for (const n of out) this.push(n);
  }
}

const powerRank: Record<string, number> = { small: 0, big: 1, fire: 2, ice: 2, prop: 2 };

function key(w: World, frames: number): [string, string] {
  const p = w.player;
  const sp = `${Math.round(p.x / 6)},${Math.round(p.y / 6)},${Math.round(p.vx / 40)},${Math.round(p.vy / 90)},${p.onGround ? 1 : 0},${p.dashes},${w.switchOn ? 1 : 0},${p.power},${p.propUsed ? 1 : 0},${(w as Any).__broken ?? 0},${p.lock}`;
  return [sp, `${sp}|${Math.floor(frames / 24)}`];
}

type Goal = (w: World) => boolean;

interface Result {
  ok: boolean;
  frames: number;
  nodes: number;
  best: { tx: number; ty: number; h: number };
  path: string[];
  ms: number;
  final: World | null;
}

function simulate(w: World, frames: Frame[], goal: Goal): 'ok' | 'dead' | 'go' {
  active = w as unknown as RngHost;
  for (const fr of frames) {
    Object.assign(cur, fr);
    w.update(1 / 60);
    if (goal(w)) return 'ok';
    if (w.player.dead || w.state === 'dying' || w.state === 'done') return 'dead';
  }
  return 'go';
}

export function search(root: World, goal: Goal, field: Field, budget: number, extraActs: string[] = [], hFn?: (w: World) => number): Result {
  const H = (q: World): number => (hFn ? hFn(q) : hOf(field, q));
  const t0 = Date.now();
  const open = new Heap();
  const seen = new Set<string>();
  const spCount = new Map<string, number>();
  const h0 = H(root);
  open.push({ w: root, f: h0, h: h0, frames: 0, hurt: 0, parent: null, act: '' });
  let nodes = 0;
  let best = { tx: Math.floor(root.player.cx / 16), ty: Math.floor((root.player.bottom - 1) / 16), h: h0 };
  let sinceBest = 0;
  // 探索惩罚：同一格子被展开越多次，优先级越低（防止在局部死角里耗尽预算）
  const visits = new Map<number, number>();
  const cellOf = (q: World): number => Math.floor(q.player.cx / 16) * 4096 + Math.floor((q.player.bottom - 1) / 16);
  const penalty = (q: World): number => 0.35 * (visits.get(cellOf(q)) ?? 0);
  while (open.size && nodes < budget) {
    const n = open.pop()!;
    if (n.parent) {
      const f2 = n.h + n.frames * 0.004 + n.hurt * 12 + penalty(n.w!);
      if (f2 > n.f + 1) {
        n.f = f2;
        open.push(n);
        continue;
      }
    }
    const w = n.w!;
    n.w = null;
    nodes++;
    const ck = cellOf(w);
    visits.set(ck, (visits.get(ck) ?? 0) + 1);
    if (open.size > 16000) open.trim(9000, (q) => (q.w ? Math.floor(q.w.player.cx / 16) * 4096 + Math.floor(q.w.player.bottom / 16) : 0));
    const p = w.player;
    const acts = p.onGround ? GROUND_ACTS.slice() : AIR_ACTS.slice();
    for (const a of extraActs) acts.push(a);
    if (p.onGround) acts.push('DN', 'DJ', 'RDN', 'LDN', 'Rt', 'Lt');
    if (p.power === 'prop' && !p.propUsed) acts.push('SK', 'SKN');
    if (p.power === 'prop' && !p.onGround) acts.push('RSK');
    for (const a of acts) {
      const c = cloneWorld(w);
      const pw0 = powerRank[c.player.power];
      const r = simulate(c, MACROS[a], goal);
      if (r === 'dead') continue;
      const node: Node = { w: c, f: 0, h: 0, frames: n.frames + MACROS[a].length, hurt: n.hurt, parent: n, act: a };
      if (r === 'ok') {
        const path: string[] = [];
        for (let q: Node | null = node; q && q.parent; q = q.parent) path.push(q.act);
        path.reverse();
        return { ok: true, frames: node.frames, nodes, best, path, ms: Date.now() - t0, final: c };
      }
      if (powerRank[c.player.power] < pw0) node.hurt++;
      if (node.hurt > 2) continue;
      const [sp, full] = key(c, node.frames);
      if (seen.has(full)) continue;
      const cnt = spCount.get(sp) ?? 0;
      if (cnt >= 8) continue;
      seen.add(full);
      spCount.set(sp, cnt + 1);
      // 钻管/抓旗等锁定动画中玩家可能位于实心格内，沿用父节点的启发值
      node.h = c.player.lock ? Math.max(0, n.h - 0.5) : H(c);
      node.f = node.h + node.frames * 0.004 + node.hurt * 12 + penalty(c);
      if (node.h < best.h) {
        best = { tx: Math.floor(c.player.cx / 16), ty: Math.floor((c.player.bottom - 1) / 16), h: node.h };
        sinceBest = 0;
      }
      open.push(node);
    }
    if (++sinceBest > budget * 0.75) break;
  }
  return { ok: false, frames: 0, nodes, best, path: [], ms: Date.now() - t0, final: null };
}

// ---------------------------------------------------------------- 关卡驱动
export function newWorld(def: LevelDef, kind: SessionLike['kind'], power: 'small' | 'big'): World {
  active = { __rs: 0x2f6b1a3 };
  const opts: WorldOpts = { checkpoint: -1, starCoins: [], coins: 0, score: 0, time: 0, deaths: 0, power, skin: 'classic', buffs: null };
  const w = new World(def, makeSession(kind), input, opts);
  (w as Any).__rs = hashSeed(def.id);
  w.particles = noopParticles as unknown as World['particles'];
  const orig = w.breakTile;
  (w as Any).breakTile = function (this: Any, tx: number, ty: number) {
    this.__broken = (this.__broken ?? 0) + 1;
    return orig.call(this, tx, ty);
  };
  const L = w.level;
  shared = [w.session, w.input, w.def, w.opts, w.particles, L.def, L.spawns, L.hints, L.areas, L.checkpoints, L.pipes, L.start, L.goal, L.boss];
  return w;
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}

function snippet(def: LevelDef, tx: number, ty: number): string {
  const rows = def.map;
  const out: string[] = [];
  for (let y = Math.max(0, ty - 5); y <= Math.min(rows.length - 1, ty + 3); y++) {
    let s = '';
    for (let x = tx - 12; x <= tx + 12; x++) s += x === tx && y === ty ? '☺' : (rows[y][x] ?? '.');
    out.push(`      ${String(y).padStart(2)}| ${s}`);
  }
  return out.join('\n');
}

function goalTargets(w: World): [number, number][] {
  const L = w.level;
  const t: [number, number][] = [];
  if (L.goal) for (let k = 0; k <= 9; k++) t.push([L.goal.tx, L.goal.ty - k]);
  else if (L.gateX !== null) for (let y = 0; y < L.h; y++) for (let x = L.gateX + 1; x < L.w; x++) t.push([x, y]);
  return t;
}

function starTargets(def: LevelDef): [number, number][] {
  const out: [number, number][] = [];
  def.map.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '*') out.push([x, y]);
  });
  return out;
}

interface LevelReport {
  id: string;
  ok: boolean;
  sec: number;
  nodes: number;
  ms: number;
  best: string;
  stars: string;
  boss: string;
}

function runLevel(def: LevelDef, kind: SessionLike['kind'], o: { stars: boolean; boss: boolean; budget: number; power: 'small' | 'big' }): LevelReport {
  const root = newWorld(def, kind, o.power);
  const isBoss = !!def.boss;
  const goal: Goal = isBoss ? (w) => w.gateClosed : (w) => !!w.flag?.grabbed;
  const field = buildField(root, goalTargets(root));
  const r = search(root, goal, field, o.budget);
  const rep: LevelReport = {
    id: def.id,
    ok: r.ok,
    sec: r.frames / 60,
    nodes: r.nodes,
    ms: r.ms,
    best: r.ok ? '' : `最远 (${r.best.tx},${r.best.ty}) 剩余距离 ${r.best.h.toFixed(0)}\n${snippet(def, r.best.tx, r.best.ty)}`,
    stars: '',
    boss: '',
  };
  if (r.ok && isBoss && o.boss && r.final) {
    const bw = r.final;
    const bossGoal: Goal = (w) => w.bossDefeated || !!(w.boss as Any)?.defeated;
    const bf = buildField(bw, def.map.flatMap((row, y) => [...row].map((_, x) => [x, y] as [number, number]).filter(([x]) => x > (bw.level.gateX ?? 0) + 1 && y >= 2 && y <= 12)));
    // Boss 战启发：剩余血量为主，其次是接近 Boss 头顶（踩踏）
    const bossH = (q: World): number => {
      const b = q.boss as Any;
      if (!b) return 0;
      if (b.defeated) return 0;
      const p = q.player;
      return b.hp * 20 + Math.abs(p.cx - b.cx) / 16 + Math.max(0, p.bottom - b.y + 4) / 32;
    };
    const br = search(bw, bossGoal, bf, o.budget * 2, [], bossH);
    rep.boss = br.ok ? `击败 Boss ✓（${(br.frames / 60).toFixed(1)}s，节点 ${br.nodes}）` : `Boss 未击败（节点 ${br.nodes}，最低评估 ${br.best.h.toFixed(1)}，Boss 满血 ${(bw.boss as Any)?.maxHp}）`;
  }
  if (o.stars && kind === 'campaign') {
    const st = starTargets(def);
    const got: string[] = [];
    st.forEach(([sx, sy], idx) => {
      const w0 = newWorld(def, kind, o.power);
      const sf = buildField(w0, [[sx, sy]]);
      const sr = search(w0, (w) => w.starCoins[idx], sf, o.budget);
      got.push(sr.ok ? '✓' : `✗(${sx},${sy})[最近 ${sr.best.tx},${sr.best.ty} 距${sr.best.h.toFixed(0)}]`);
    });
    rep.stars = got.join(' ');
  }
  return rep;
}

// ---------------------------------------------------------------- main
const isMain = process.argv[1]?.endsWith('bot.ts');
const argv = isMain ? process.argv.slice(2) : ['--none'];
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const budgetArg = argv.find((a) => a.startsWith('--budget='));
const budget = budgetArg ? parseInt(budgetArg.split('=')[1], 10) : 6000;
const ids = argv.filter((a) => !a.startsWith('--'));
const opt = { stars: flags.has('--stars'), boss: flags.has('--boss'), budget, power: (flags.has('--small') ? 'small' : 'big') as 'small' | 'big' };

const jobs: { def: LevelDef; kind: SessionLike['kind']; tag?: string }[] = [];
if (flags.has('--endless')) for (const seed of [1, 2]) for (let s = 1; s <= 10; s++) jobs.push({ def: generateEndlessStage(s, seed), kind: 'endless', tag: `${'E-' + s}/种子${seed}` });
if (flags.has('--daily')) for (const d of ['2026-01-01', '2026-06-18', '2026-12-05']) jobs.push({ def: generateDailyStage(d), kind: 'daily' });
// 单区块测试：起点 8 列平地 + 区块 + 14 列终点平地；可放天花板的区块再测一遍城堡天花板版本
function chunkLevel(c: (typeof CHUNKS)[number], ceiling: boolean): LevelDef {
  const flat = (n: number, mark?: [number, string]): string[] =>
    Array.from({ length: 15 }, (_, y) => (y >= 13 ? '#'.repeat(n) : y === 12 && mark ? '.'.repeat(mark[0]) + mark[1] + '.'.repeat(n - mark[0] - 1) : '.'.repeat(n)));
  const a = flat(8, [2, '@']);
  const b = flat(14, [1, 'G']);
  let map = a.map((r, y) => r + c.map[y] + b[y]);
  if (ceiling) map = map.map((r, y) => (y === 0 ? '='.repeat(r.length) : r));
  const theme = ceiling ? 'castle' : (c.themes?.[0] ?? 'grass');
  return { id: `${c.id}${ceiling ? '+顶' : ''}`, name: c.id, theme, map, par: 99, power: theme === 'snow' ? 'ice' : theme === 'sky' ? 'propeller' : 'fire' };
}
if (flags.has('--chunks')) {
  for (const c of CHUNKS) {
    jobs.push({ def: chunkLevel(c, false), kind: 'endless', tag: `${c.id}(d${c.diff})` });
    if (!c.themes || c.themes.includes('cave') || c.themes.includes('castle')) jobs.push({ def: chunkLevel(c, true), kind: 'endless', tag: `${c.id}+顶` });
  }
}
if (ids.length) for (const id of ids) {
  const def = LEVELS.find((l) => l.id === id);
  if (def) jobs.push({ def, kind: 'campaign' });
}
if (!jobs.length && isMain) for (const def of LEVELS) jobs.push({ def, kind: 'campaign' });

let fails = 0;
for (const j of jobs) {
  const label = j.tag ?? j.def.id;
  const r = runLevel(j.def, j.kind, opt);
  if (!r.ok) fails++;
  const line = `${label.padEnd(14)} ${r.ok ? '通关✓' : '失败✗'} ${r.ok ? (r.sec.toFixed(1) + 's').padStart(6) : '      '} 节点${String(r.nodes).padStart(6)} 用时${(r.ms / 1000).toFixed(1).padStart(5)}s ${r.stars ? '星币 ' + r.stars : ''} ${r.boss}`;
  if (!flags.has('--quiet') || !r.ok) process.stdout.write(line + '\n');
  if (!r.ok) process.stdout.write(r.best + '\n');
}
if (isMain) process.stdout.write(`\n共 ${jobs.length} 关，失败 ${fails} 关\n`);
if (fails) process.exit(1);

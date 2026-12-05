// 近似可达性分析：用 PHYS 常量在空旷空间里预先模拟一批"操作模板"（跳跃/助跑/冲刺/蹬墙/弹簧/冲刺水晶/重击/螺旋桨），
// 记录每帧碰撞盒覆盖的图块，然后在关卡图块上做 BFS：模板被实心挡住即截断，下落触地即得到新的可站立格。
// 这是启发式检查，用来发现"跳不过去/够不着/被堵死"的设计错误，并不追求与引擎逐帧一致。
// 假设：玩家碰撞盒宽 12px；小个子高 14px，大个子高 28px；起跳点位于格子中央。
import { PHYS } from '../src/config.ts';

const TS = 16;
const DT = 1 / 60;
const HALF_W = 6;
const INF = 99;

// 舒适余量：校验时把玩家能力打一点折扣，保证"能过"的设计不是贴着极限
export const MARGIN = {
  jump: 0.97, // 起跳/蹬墙/弹簧初速度
  speed: 0.92, // 走路/跑步/空中加速
  dashTime: 0.12, // 冲刺持续（引擎 0.14）
  dashCarryUp: 0, // 向上冲刺结束后保留的竖直速度比例（保守取 0）
};
const WALK = PHYS.walkMax * MARGIN.speed;
const RUN = PHYS.runMax * MARGIN.speed;
const AIR_ACC = PHYS.airAccel * MARGIN.speed;
const JV = (v: number): number => v * MARGIN.jump;

export const C_EMPTY = 0;
export const C_SOLID = 1;
export const C_SEMI = 2;
export const C_SPIKE = 3;
export const C_LAVA = 4;
export const C_RED = 5;
export const C_BLUE = 6;
export const C_BRK = 7;
export const C_TOGGLE = 8;
export const C_SPRING = 9;
export const C_HIDDEN = 10;
export const C_DONUT = 11;

export function tileClass(ch: string): number {
  switch (ch) {
    case '#': case '=': case '?': case 'M': case 'F': case 'I': case 'P': case 'S': case '$':
    case '[': case ']': case '(': case ')': case '%': case 'C': case 'e': case 'E': case '|':
      return C_SOLID;
    case 'B': case 'X':
      return C_BRK;
    case '^':
      return C_SPIKE;
    case '~':
      return C_LAVA;
    case 'R':
      return C_RED;
    case 'L':
      return C_BLUE;
    case '!':
      return C_TOGGLE;
    case 'T':
      return C_SPRING;
    case '_':
      return C_DONUT;
    case 'H': case 'U':
      return C_HIDDEN;
    case '-':
      return C_SEMI;
    default:
      return C_EMPTY;
  }
}

export interface Grid {
  W: number;
  H: number;
  rows: string[];
  cls: Uint8Array;
  semi: Uint8Array;
  crystal: Uint8Array;
  solid: [Uint8Array, Uint8Array];
  warp: Map<number, number>;
  hasSwitch: boolean;
  hasCrystal: boolean;
}

export function buildGrid(rows0: string[]): Grid {
  const H = rows0.length;
  const W = Math.max(...rows0.map((r) => r.length));
  const rows = rows0.map((r) => r.padEnd(W, '.'));
  const N = W * H;
  const cls = new Uint8Array(N);
  const semi = new Uint8Array(N);
  const crystal = new Uint8Array(N);
  const s0 = new Uint8Array(N);
  const s1 = new Uint8Array(N);
  const digits = new Map<string, number[]>();
  let hasSwitch = false;
  let hasCrystal = false;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ch = rows[y][x];
      const id = y * W + x;
      const c = tileClass(ch);
      cls[id] = c;
      if (c === C_SEMI) semi[id] = 1;
      if (ch === 'D') {
        crystal[id] = 1;
        hasCrystal = true;
      }
      if (ch === '!') hasSwitch = true;
      if (ch >= '1' && ch <= '9') {
        const a = digits.get(ch) ?? [];
        a.push(id);
        digits.set(ch, a);
      }
    }
  }
  // 移动平台的整条路径视为单向平台（可以乘坐到路径上任意位置）
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ch = rows[y][x];
      if (ch === 'm') for (let k = 0; k < 8; k++) if (x + k < W) semi[y * W + x + k] = 1;
      if (ch === 'v') for (let k = 0; k <= 5; k++) for (let j = 0; j < 3; j++) if (y - k >= 0 && x + j < W) semi[(y - k) * W + x + j] = 1;
    }
  }
  for (let id = 0; id < N; id++) {
    const c = cls[id];
    const always = c === C_SOLID || c === C_BRK || c === C_SPIKE || c === C_TOGGLE || c === C_SPRING || c === C_DONUT;
    s0[id] = always || c === C_RED ? 1 : 0;
    s1[id] = always || c === C_BLUE ? 1 : 0;
  }
  const warp = new Map<number, number>();
  for (const ids of digits.values()) {
    if (ids.length !== 2) continue;
    const [a, b] = ids;
    warp.set(a, b);
    warp.set(a + 1, b);
    warp.set(b, a);
    warp.set(b + 1, a);
  }
  return { W, H, rows, cls, semi, crystal, solid: [s0, s1], warp, hasSwitch, hasCrystal };
}

// ---------------------------------------------------------------- 轨迹模板

type Ctl = 0 | 1 | 2 | 3; // 0 无输入 1 向前 2 刹车 3 反向

interface Step {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  cx: number;
  desc: boolean;
  rise: boolean;
  dash: boolean;
  used: boolean;
  dir: number;
  px: number; // 该步首帧的连续状态（相对起点格左上角，像素）
  py: number;
  vx: number;
  vy: number;
  hold: boolean;
}

interface Tpl {
  steps: Step[];
  dir: number;
  runway: number;
  dash: boolean;
}

interface SimOpt {
  dir: number;
  cx0: number;
  vx0: number;
  vy0: number;
  hold: number;
  vmax: number;
  ctl: (t: number) => Ctl;
  lock?: number;
  dashAt?: number;
  dashDir?: readonly [number, number];
  hpx: number;
  maxT: number;
  maxFall?: number;
}

function sim(o: SimOpt): Step[] {
  const steps: Step[] = [];
  let x = o.cx0;
  let y = TS;
  let vx = o.vx0;
  let vy = o.vy0;
  let t = 0;
  let vmax = o.vmax;
  let dashing = false;
  let used = false;
  let dEnd = 0;
  let dvx = 0;
  let dvy = 0;
  let vyBefore = 0;
  let inDir = 0;
  const maxFall = o.maxFall ?? PHYS.maxFall;
  let lastKey = '';
  const rec = (): void => {
    const x0 = Math.floor((x - HALF_W) / TS);
    const x1 = Math.floor((x + HALF_W - 0.01) / TS);
    const y0 = Math.floor((y - o.hpx) / TS);
    const y1 = Math.floor((y - 0.01) / TS);
    const v = dashing ? dvy : vy;
    const desc = v > 0;
    const rise = v < 0;
    const key = `${x0},${x1},${y0},${y1},${desc ? 1 : 0}${rise ? 1 : 0}${dashing ? 1 : 0}${used ? 1 : 0},${inDir}`;
    if (key === lastKey) return;
    lastKey = key;
    steps.push({ x0, x1, y0, y1, cx: Math.floor(x / TS), desc, rise, dash: dashing, used, dir: inDir, px: x, py: y, vx: dashing ? dvx : vx, vy: v, hold: t < o.hold });
  };
  rec();
  while (t < o.maxT) {
    t += DT;
    if (!dashing && !used && o.dashAt !== undefined && o.dashDir && t >= o.dashAt) {
      dashing = true;
      used = true;
      vyBefore = vy;
      dEnd = t + MARGIN.dashTime;
      const len = Math.hypot(o.dashDir[0], o.dashDir[1]);
      dvx = ((o.dashDir[0] * o.dir) / len) * PHYS.dashSpeed;
      dvy = (o.dashDir[1] / len) * PHYS.dashSpeed;
    }
    if (dashing) {
      inDir = Math.sign(dvx);
      x += dvx * DT;
      y += dvy * DT;
      if (t >= dEnd) {
        dashing = false;
        vx = (dvx / PHYS.dashSpeed) * PHYS.dashEndSpeed * MARGIN.speed;
        // 保守：向上冲刺结束后不保留上升速度；水平/斜下冲刺不"重置"下落速度
        vy = dvy < 0 ? (dvy / PHYS.dashSpeed) * PHYS.dashEndSpeed * MARGIN.dashCarryUp : Math.max(vyBefore, (dvy / PHYS.dashSpeed) * PHYS.dashEndSpeed);
        vmax = Math.max(vmax, Math.abs(vx));
      }
    } else {
      const locked = o.lock !== undefined && t < o.lock;
      const c: Ctl = locked ? 0 : o.ctl(t);
      const f = o.dir;
      inDir = locked ? Math.sign(vx) : c === 1 ? f : c === 3 ? -f : 0;
      if (c === 1) {
        if (vx * f < vmax) vx = f * Math.min(vmax, vx * f + AIR_ACC * DT);
      } else if (c === 3) {
        if (-vx * f < vmax) vx = -f * Math.min(vmax, -vx * f + AIR_ACC * DT);
      } else if (c === 2) {
        const s = Math.sign(vx);
        vx = s * Math.max(0, Math.abs(vx) - AIR_ACC * DT);
      }
      const gr = vy < 0 ? (t < o.hold ? PHYS.gravityUp : PHYS.gravityCut) : PHYS.gravityDown;
      vy = Math.min(maxFall, vy + gr * DT);
      x += vx * DT;
      y += vy * DT;
    }
    rec();
    if (y > TS * 80) break;
  }
  return steps;
}

function mk(o: SimOpt, runway = 0): Tpl {
  return { steps: sim(o), dir: o.dir, runway, dash: o.dashAt !== undefined };
}

function dedupe(list: Tpl[]): Tpl[] {
  const seen = new Set<string>();
  const out: Tpl[] = [];
  for (const t of list) {
    const k = t.steps.map((s) => `${s.x0},${s.x1},${s.y0},${s.y1},${+s.desc}${+s.rise}${+s.dash}${+s.used}${s.dir}`).join(';');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

const D_F = [1, 0] as const;
const D_U = [0, -1] as const;
const D_FU = [1, -1] as const;
const D_FD = [1, 1] as const;
const D_BU = [-1, -1] as const;
const fwd = (): Ctl => 1;
const none = (): Ctl => 0;
const back = (): Ctl => 3;
const late = (a: number) => (t: number): Ctl => (t < a ? 0 : 1);
const brake = (a: number) => (t: number): Ctl => (t < a ? 1 : 2);
const rev = (a: number) => (t: number): Ctl => (t < a ? 1 : 3);

interface Sets {
  jump: Tpl[];
  edge: Tpl[][];
  gen: Tpl[];
  pound: Tpl[];
  wall: Tpl[][];
  crystal: Tpl[];
  spring: Tpl[];
  prop: Tpl[];
}

const setCache = new Map<number, Sets>();

function getSets(hpx: number): Sets {
  const hit = setCache.get(hpx);
  if (hit) return hit;
  const jump: Tpl[] = [];
  for (const dir of [1, -1]) {
    for (const v0 of [0, WALK, RUN]) {
      const runway = v0 >= RUN ? 4 : v0 > 0 ? 1 : 0;
      const vy0 = -JV(v0 >= RUN ? PHYS.jumpV + PHYS.jumpRunBonus * PHYS.runMax : PHYS.jumpV);
      const base = { dir, cx0: 8, vx0: dir * v0, vy0, vmax: Math.max(WALK, v0), hpx, maxT: 2.4 };
      for (const hold of [0, 0.08, 0.16, INF]) {
        for (const ctl of [fwd, none, late(0.12), late(0.25), brake(0.12), brake(0.25), brake(0.4), rev(0.3)]) {
          jump.push(mk({ ...base, hold, ctl }, runway));
        }
      }
      for (const ctl of [fwd, none]) {
        for (const td of [0.1, 0.25, 0.4, 0.55]) {
          for (const dd of [D_F, D_U, D_FU, D_FD]) jump.push(mk({ ...base, hold: INF, ctl, dashAt: td, dashDir: dd }, runway));
        }
      }
    }
  }
  // 地面直接冲刺（不起跳）
  for (const dir of [1, -1]) {
    for (const v0 of [0, WALK]) {
      for (const dd of [D_F, D_FU]) {
        jump.push(mk({ dir, cx0: 8, vx0: dir * v0, vy0: 0, vmax: Math.max(WALK, v0), hpx, maxT: 2.4, hold: 0, ctl: fwd, dashAt: 0.01, dashDir: dd }, v0 > 0 ? 1 : 0));
      }
    }
  }
  const edge: Tpl[][] = [];
  for (const d of [-1, 1]) {
    for (const fast of [false, true]) {
      const v0 = fast ? RUN : WALK;
      const base = { dir: d, cx0: 8, vx0: d * v0, vy0: 0, vmax: v0, hpx, maxT: 2.4, hold: 0 };
      const list: Tpl[] = [];
      for (const ctl of [fwd, none, brake(0.1), rev(0.15)]) list.push(mk({ ...base, ctl }));
      for (const td of [0.05, 0.2]) for (const dd of [D_F, D_U, D_FU]) list.push(mk({ ...base, ctl: fwd, dashAt: td, dashDir: dd }));
      edge[(d > 0 ? 2 : 0) + (fast ? 1 : 0)] = dedupe(list);
    }
  }
  const gen: Tpl[] = [];
  for (const d of [1, -1]) {
    const base = { dir: d, cx0: 8, vx0: 0, vy0: 0, vmax: WALK, hpx, maxT: 2.4, hold: 0 };
    for (const ctl of [fwd, none]) gen.push(mk({ ...base, ctl }));
    for (const td of [0.05, 0.2]) for (const dd of [D_F, D_U, D_FU, D_FD]) gen.push(mk({ ...base, ctl: fwd, dashAt: td, dashDir: dd }));
  }
  const pound = [mk({ dir: 1, cx0: 8, vx0: 0, vy0: PHYS.poundSpeed, vmax: 0, hpx, maxT: 2.4, hold: 0, ctl: none, maxFall: PHYS.poundSpeed })];
  const wall: Tpl[][] = [[], []];
  for (const side of [-1, 1]) {
    const dir = -side;
    const wvx = PHYS.wallJumpVX * MARGIN.speed;
    const base = { dir, cx0: 8 + 2 * side, vx0: dir * wvx, vy0: -JV(PHYS.wallJumpVY), vmax: wvx, hpx, maxT: 2.4, lock: PHYS.wallJumpLock };
    const list: Tpl[] = [];
    for (const hold of [INF, 0.1]) for (const ctl of [fwd, none, back]) list.push(mk({ ...base, hold, ctl }));
    for (const td of [0.16, 0.3]) for (const dd of [D_F, D_U, D_FU, D_BU]) list.push(mk({ ...base, hold: INF, ctl: fwd, dashAt: td, dashDir: dd }));
    for (const dd of [D_BU, D_U]) list.push(mk({ ...base, hold: INF, ctl: back, dashAt: 0.2, dashDir: dd }));
    wall[side > 0 ? 1 : 0] = dedupe(list);
  }
  const crystal: Tpl[] = [];
  for (const d of [1, -1]) {
    for (const v0 of [0, RUN]) {
      for (const vy0 of [-200, 0, 200]) {
        for (const ctl of [fwd, none]) {
          const base = { dir: d, cx0: 8, vx0: d * v0, vy0, vmax: Math.max(WALK, v0), hpx, maxT: 2.4, hold: INF, ctl };
          crystal.push(mk(base));
          for (const td of [0.01, 0.12]) for (const dd of [D_F, D_U, D_FU, D_FD]) crystal.push(mk({ ...base, dashAt: td, dashDir: dd }));
        }
      }
    }
  }
  const spring: Tpl[] = [];
  for (const d of [1, -1]) {
    for (const vy0 of [-JV(PHYS.springV), -JV(PHYS.springVHold)]) {
      for (const v0 of [0, WALK]) {
        const base = { dir: d, cx0: 8, vx0: d * v0, vy0, vmax: WALK, hpx, maxT: 2.8, hold: INF };
        for (const ctl of [fwd, none, late(0.3), brake(0.3)]) spring.push(mk({ ...base, ctl }));
        for (const td of [0.35, 0.6]) for (const dd of [D_F, D_U, D_FU]) spring.push(mk({ ...base, ctl: fwd, dashAt: td, dashDir: dd }));
      }
    }
  }
  const prop: Tpl[] = [];
  for (const d of [1, -1]) {
    for (const v0 of [0, WALK]) {
      for (const ctl of [fwd, none, late(0.5), brake(0.8)]) {
        prop.push(mk({ dir: d, cx0: 8, vx0: d * v0, vy0: -JV(PHYS.propellerV), vmax: WALK, hpx, maxT: 4.5, hold: INF, ctl, maxFall: PHYS.propellerFall }));
      }
    }
  }
  const sets: Sets = {
    jump: dedupe(jump),
    edge,
    gen: dedupe(gen),
    pound,
    wall,
    crystal: dedupe(crystal),
    spring: dedupe(spring),
    prop: dedupe(prop),
  };
  setCache.set(hpx, sets);
  return sets;
}

// ---------------------------------------------------------------- BFS

export interface Mode {
  h: 1 | 2; // 碰撞盒高度（格）
  dash: boolean; // 允许冲刺（含冲刺水晶）
  brk: boolean; // 冲刺/重击可以打碎 B 与 X
  pound: boolean; // 允许地面重击（砸开关、砸砖）
  secrets: boolean; // 隐藏砖视为可站立（先顶出再站上去）
  prop: boolean; // 螺旋桨
  track: boolean; // 记录碰撞盒经过的格子（用于星币/金币可达）
}

export interface ReachResult {
  W: number;
  H: number;
  stand: Uint8Array; // [(y*W+x)*2+sw]
  touched: Uint8Array | null;
  best: [number, number];
  nodes: number;
}

export function standReached(r: ReachResult, x: number, y: number): boolean {
  if (x < 0 || x >= r.W || y < 0 || y >= r.H) return false;
  const k = (y * r.W + x) * 2;
  return r.stand[k] === 1 || r.stand[k + 1] === 1;
}

export function reach(g: Grid, mode: Mode, sx: number, sy: number, sw0 = 0): ReachResult {
  const { W, H, cls, semi, crystal } = g;
  const N = W * H;
  const hpx = mode.h === 2 ? 28 : 14;
  const sets = getSets(hpx);
  const stand = new Uint8Array(N * 2);
  const visS = new Uint8Array(N * 6); // ((id*2+sw)*3+fast)
  const visW = new Uint8Array(N * 8);
  const visF = new Uint8Array(N * 24);
  const visD = new Uint8Array(N * 2);
  const climbSeen = new Set<number>();
  const touched = mode.track ? new Uint8Array(N) : null;
  const q: number[] = [];
  let nodes = 0;
  let best: [number, number] = [sx, sy];
  const scanCells = g.hasCrystal || touched !== null;
  const FAST = RUN * 0.9;

  const solidAt = (x: number, y: number, sw: number): boolean => {
    if (x < 0 || x >= W) return true;
    if (y < 0 || y >= H) return false;
    return g.solid[sw][y * W + x] === 1;
  };
  const freeAt = (x: number, y: number, sw: number): boolean => {
    if (x < 0 || x >= W) return false;
    if (y < 0) return true;
    if (y >= H) return false;
    const id = y * W + x;
    return g.solid[sw][id] === 0 && cls[id] !== C_LAVA;
  };
  const bodyFree = (x: number, y: number, sw: number): boolean => {
    for (let k = 0; k < mode.h; k++) if (!freeAt(x, y - k, sw)) return false;
    return true;
  };
  const landableAt = (x: number, y: number, sw: number): boolean => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const id = y * W + x;
    const c = cls[id];
    if (c === C_SPIKE || c === C_LAVA) return false;
    if (g.solid[sw][id] === 1) return true;
    if (semi[id] === 1) return true;
    return mode.secrets && c === C_HIDDEN;
  };
  const standable = (x: number, y: number, sw: number): boolean =>
    x >= 0 && x < W && y >= 0 && y + 1 < H && bodyFree(x, y, sw) && landableAt(x, y + 1, sw);
  const runway = (x: number, y: number, dir: number, sw: number, need: number): boolean => {
    for (let k = 1; k <= need; k++) if (!standable(x - dir * k, y, sw)) return false;
    return true;
  };

  const pushS = (x: number, y: number, sw: number, fast: number): void => {
    const id = y * W + x;
    const k = (id * 2 + sw) * 3 + (fast > 0 ? 1 : fast < 0 ? 2 : 0);
    if (visS[k]) return;
    visS[k] = 1;
    stand[id * 2 + sw] = 1;
    q.push(0, x, y, sw, fast, 0);
  };
  const pushW = (x: number, y: number, d: number, da: number, sw: number): void => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const k = (((y * W + x) * 2 + (d > 0 ? 1 : 0)) * 2 + da) * 2 + sw;
    if (visW[k]) return;
    visW[k] = 1;
    q.push(1, x, y, sw, d, da);
  };
  const pushF = (x: number, y: number, sw: number, da: number, kind: number): void => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const k = (((y * W + x) * 6 + kind) * 2 + da) * 2 + sw;
    if (visF[k]) return;
    visF[k] = 1;
    q.push(2, x, y, sw, kind, da);
  };
  const pushD = (x: number, y: number, sw: number): void => {
    const k = (y * W + x) * 2 + sw;
    if (visD[k]) return;
    visD[k] = 1;
    q.push(3, x, y, sw, 0, 0);
  };

  const land = (ax0: number, ax1: number, pref: number, row: number, sw: number, vx: number): void => {
    if (row < 0) return;
    const fast = Math.abs(vx) >= FAST ? Math.sign(vx) : 0;
    if (pref >= ax0 && pref <= ax1 && standable(pref, row, sw)) {
      pushS(pref, row, sw, fast);
      return;
    }
    for (let x = ax0; x <= ax1; x++) {
      if (x !== pref && standable(x, row, sw)) {
        pushS(x, row, sw, fast);
        return;
      }
    }
  };

  const wallHit = (x: number, y: number, d: number, da: number, sw: number): void => {
    // 地图最底两行内视为正在坠落（不算"坑壁蹬墙自救"），保守
    if (y < 0 || y >= H - 2 || x < 0 || x >= W) return;
    if (!bodyFree(x, y, sw)) return;
    const wx = x + d;
    let wall = false;
    for (let k = 0; k < mode.h; k++) {
      const yy = y - k;
      if (wx < 0 || wx >= W) {
        wall = true;
        continue;
      }
      if (yy < 0) continue;
      const id = yy * W + wx;
      if (cls[id] === C_SPIKE) return;
      if (g.solid[sw][id] === 1) wall = true;
    }
    if (wall) pushW(x, y, d, da, sw);
  };

  // 碰撞盒（像素，左上角 + 宽高）是否碰到实心；碰到岩浆/尖刺返回 2
  const boxHit = (bx: number, by: number, sw: number): number => {
    const tx0 = Math.floor(bx / TS);
    const tx1 = Math.floor((bx + HALF_W * 2 - 0.01) / TS);
    const ty0 = Math.floor(by / TS);
    const ty1 = Math.floor((by + hpx - 0.01) / TS);
    let hit = 0;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (tx < 0 || tx >= W) {
          hit = 1;
          continue;
        }
        if (ty < 0 || ty >= H) continue;
        const id = ty * W + tx;
        const c = cls[id];
        if (c === C_LAVA || c === C_SPIKE) return 2;
        if (g.solid[sw][id] === 1) hit = 1;
      }
    }
    return hit;
  };

  // 贴墙后继续上升、按住方向翻上墙顶（引擎里横向被挡只清 vx，竖直运动继续）
  const climb = (ax: number, ay: number, vy0: number, d: number, holding: boolean, sw: number): void => {
    const key = ((((Math.round(ax / 2) * 4096 + Math.round(ay / 2)) * 64 + Math.round(-vy0 / 12)) * 2 + (d > 0 ? 1 : 0)) * 2 + (holding ? 1 : 0)) * 2 + sw;
    if (climbSeen.has(key)) return;
    climbSeen.add(key);
    let x = ax;
    let y = ay;
    let vx = 0;
    let vy = vy0;
    for (let f = 0; f < 150; f++) {
      vx = d * Math.min(WALK, Math.abs(vx) + AIR_ACC * DT);
      const nx = x + vx * DT;
      const hx = boxHit(nx - HALF_W, y - hpx, sw);
      if (hx === 2) return;
      if (hx === 0) x = nx;
      else vx = 0;
      const gr = vy < 0 ? (holding ? PHYS.gravityUp : PHYS.gravityCut) : PHYS.gravityDown;
      vy = Math.min(PHYS.maxFall, vy + gr * DT);
      const ny = y + vy * DT;
      const hy = boxHit(x - HALF_W, ny - hpx, sw);
      if (hy === 2) return;
      if (hy === 1) {
        if (vy > 0) {
          const row = Math.floor((y - 0.01) / TS);
          land(Math.floor((x - HALF_W) / TS), Math.floor((x + HALF_W - 0.01) / TS), Math.floor(x / TS), row, sw, 0);
          return;
        }
        vy = 0;
        continue;
      }
      if (vy > 0) {
        const r0 = Math.floor((y - 0.01) / TS);
        const r1 = Math.floor((ny - 0.01) / TS);
        if (r1 > r0 && r1 >= 0 && r1 < H) {
          for (let tx = Math.floor((x - HALF_W) / TS); tx <= Math.floor((x + HALF_W - 0.01) / TS); tx++) {
            if (tx >= 0 && tx < W && semi[r1 * W + tx] === 1) {
              land(Math.floor((x - HALF_W) / TS), Math.floor((x + HALF_W - 0.01) / TS), Math.floor(x / TS), r0, sw, 0);
              return;
            }
          }
        }
        if (vx === 0 && f > 4) {
          // 贴着墙往下滑：交给蹬墙节点处理
          wallHit(Math.floor(x / TS), Math.floor((ny - 0.01) / TS), d, 0, sw);
          return;
        }
      }
      y = ny;
      if (y > (H + 2) * TS) return;
    }
  };

  const runTpl = (steps: Step[], ox: number, oy: number, sw: number, da: number, brokenInit: number): void => {
    const S = g.solid[sw];
    let broken: number[] | null = brokenInit >= 0 ? [brokenInit] : null;
    let prev: Step | null = null;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.used && !da) return;
      const ax0 = ox + s.x0;
      const ax1 = ox + s.x1;
      const ay0 = oy + s.y0;
      const ay1 = oy + s.y1;
      if (ay1 >= H) return;
      const lead = s.dir > 0 ? ax1 : s.dir < 0 ? ax0 : -9999;
      let blocked = false;
      let onlyBottom = true;
      let onlyTop = true;
      let onlyLead = true;
      let hitToggle = false;
      for (let ty = ay0; ty <= ay1; ty++) {
        for (let tx = ax0; tx <= ax1; tx++) {
          let isBlock = false;
          if (tx < 0 || tx >= W) isBlock = true;
          else if (ty >= 0) {
            const id = ty * W + tx;
            const c = cls[id];
            if (c === C_LAVA) return;
            if (S[id] === 1) {
              if (broken !== null && broken.indexOf(id) >= 0) continue;
              if (c === C_BRK && mode.brk && s.dash) {
                if (broken === null) broken = [];
                broken.push(id);
                continue;
              }
              if (c === C_SPIKE) return;
              isBlock = true;
              if (c === C_TOGGLE) hitToggle = true;
            }
          }
          if (isBlock) {
            blocked = true;
            if (ty !== ay1) onlyBottom = false;
            if (ty !== ay0) onlyTop = false;
            if (tx !== lead) onlyLead = false;
          }
        }
      }
      if (blocked) {
        if (prev !== null) {
          const py1 = oy + prev.y1;
          const pda = da && !prev.used ? 1 : 0;
          if (s.desc && onlyBottom && s.y1 > prev.y1) land(ax0, ax1, ox + prev.cx, py1, sw, prev.vx);
          else if (s.dir !== 0 && onlyLead && (s.dir > 0 ? s.x1 > prev.x1 : s.x0 < prev.x0)) {
            wallHit(lead - s.dir, py1, s.dir, pda, sw);
            if (!s.dash && s.vy < 0) {
              const wallX = s.dir > 0 ? lead * TS - HALF_W - 0.01 : (lead + 1) * TS + HALF_W + 0.01;
              climb(wallX, oy * TS + s.py, s.vy, s.dir, s.hold, sw);
            }
          } else if (hitToggle && s.rise && onlyTop && s.y0 < prev.y0) pushF(ox + prev.cx, py1, 1 - sw, pda, 0);
        }
        return;
      }
      if (prev !== null && s.desc && s.y1 > prev.y1 && ay1 >= 0) {
        let hit = false;
        for (let tx = Math.max(0, ax0); tx <= Math.min(W - 1, ax1); tx++) {
          const id = ay1 * W + tx;
          if (semi[id] === 1 || (mode.secrets && cls[id] === C_HIDDEN)) {
            hit = true;
            break;
          }
        }
        if (hit) {
          land(ax0, ax1, ox + s.cx, ay1 - 1, sw, s.vx);
          return;
        }
      }
      if (scanCells) {
        for (let ty = Math.max(0, ay0); ty <= ay1; ty++) {
          for (let tx = Math.max(0, ax0); tx <= Math.min(W - 1, ax1); tx++) {
            const id = ty * W + tx;
            if (touched !== null) touched[id] = 1;
            if (crystal[id] === 1 && mode.dash) pushD(tx, ty, sw);
          }
        }
      }
      prev = s;
    }
  };

  const procS = (x: number, y: number, sw: number, fast: number): void => {
    if (x > best[0]) best = [x, y];
    if (touched !== null) for (let k = 0; k < mode.h; k++) if (y - k >= 0) touched[(y - k) * W + x] = 1;
    for (const d of [-1, 1]) {
      const nx = x + d;
      if (nx < 0 || nx >= W) continue;
      const run = fast === d || runway(x, y, d, sw, 3);
      if (standable(nx, y, sw)) pushS(nx, y, sw, run ? d : 0);
      else if (bodyFree(nx, y, sw)) pushF(nx, y, sw, mode.dash ? 1 : 0, 2 + (d > 0 ? 2 : 0) + (run ? 1 : 0));
    }
    const da = mode.dash ? 1 : 0;
    for (const t of sets.jump) {
      if (t.dash && !mode.dash) continue;
      if (t.runway > 0 && fast !== t.dir && !runway(x, y, t.dir, sw, t.runway)) continue;
      runTpl(t.steps, x, y, sw, da, -1);
    }
    if (y + 1 < H) {
      const cb = cls[(y + 1) * W + x];
      if (cb === C_SPRING) {
        for (const t of sets.spring) {
          if (t.dash && !mode.dash) continue;
          runTpl(t.steps, x, y, sw, da, -1);
        }
      }
      if (mode.pound && mode.brk && cb === C_BRK) pushF(x, y + 1, sw, da, 1);
      if (mode.pound && cb === C_TOGGLE) pushS(x, y, 1 - sw, 0);
    }
    const wp = g.warp.get(y * W + x);
    if (wp !== undefined) {
      const wx = wp % W;
      const wy = Math.floor(wp / W);
      if (standable(wx, wy, sw)) pushS(wx, wy, sw, 0);
    }
    if (mode.prop) for (const t of sets.prop) runTpl(t.steps, x, y, sw, 0, -1);
  };

  const procW = (x: number, y: number, sw: number, d: number, da: number): void => {
    if (standable(x, y, sw)) pushS(x, y, sw, 0);
    else if (y + 1 < H && bodyFree(x, y + 1, sw)) {
      let wall = false;
      for (let k = 0; k < mode.h; k++) if (solidAt(x + d, y + 1 - k, sw)) wall = true;
      if (wall) pushW(x, y + 1, d, da, sw);
      else pushF(x, y + 1, sw, da, 0);
    }
    for (const t of sets.wall[d > 0 ? 1 : 0]) {
      if (t.dash && !(da && mode.dash)) continue;
      runTpl(t.steps, x, y, sw, da, -1);
    }
  };

  const procF = (x: number, y: number, sw: number, kind: number, da: number): void => {
    const list = kind === 0 ? sets.gen : kind === 1 ? sets.pound : sets.edge[kind - 2];
    const bi = kind === 1 ? y * W + x : -1;
    for (const t of list) {
      if (t.dash && !(da && mode.dash)) continue;
      runTpl(t.steps, x, y, sw, da, bi);
    }
  };

  const procD = (x: number, y: number, sw: number): void => {
    for (const t of sets.crystal) runTpl(t.steps, x, y, sw, 1, -1);
  };

  if (standable(sx, sy, sw0)) pushS(sx, sy, sw0, 0);
  for (let qi = 0; qi < q.length; qi += 6) {
    nodes++;
    const type = q[qi];
    const x = q[qi + 1];
    const y = q[qi + 2];
    const sw = q[qi + 3];
    const a = q[qi + 4];
    const b = q[qi + 5];
    if (type === 0) procS(x, y, sw, a);
    else if (type === 1) procW(x, y, sw, a, b);
    else if (type === 2) procF(x, y, sw, a, b);
    else procD(x, y, sw);
  }
  return { W, H, stand, touched, best, nodes };
}

export const MODE_MAIN: Mode = { h: 2, dash: true, brk: true, pound: true, secrets: false, prop: false, track: false };
export const MODE_STRICT: Mode = { h: 2, dash: true, brk: false, pound: true, secrets: false, prop: false, track: false };
export const MODE_NODASH: Mode = { h: 2, dash: false, brk: false, pound: false, secrets: false, prop: false, track: false };
export const MODE_SECRET: Mode = { h: 1, dash: true, brk: true, pound: true, secrets: true, prop: false, track: true };

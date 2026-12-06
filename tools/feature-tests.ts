// 引擎逻辑层逐项功能测试：node tools/feature-tests.ts [关键字过滤]
// 每个用例用一张内联小地图 + 脚本化输入若干帧，然后断言结果。
import { World } from '../src/game/world.ts';
import type { SessionLike, WorldOpts } from '../src/game/world.ts';
import type { Input } from '../src/engine/input.ts';
import type { LevelDef, PowerKind, Theme, BossKind } from '../src/content/types.ts';
import type { Power } from '../src/game/player.ts';
import { PHYS, TILE } from '../src/config.ts';
import { T } from '../src/game/tiles.ts';
import { Boo, Bullet, Firebar, Goomba, Hammer, HammerBro, Koopa, Piranha, Spiny, Thwomp } from '../src/game/enemies.ts';
import { BigStar, Donut, FrozenBlock, MovingPlatform, PowerItem, Shot } from '../src/game/items.ts';
import { defaultBuffs } from '../src/game/buffs.ts';
import type { Buffs } from '../src/game/buffs.ts';
import type { Entity } from '../src/game/entity.ts';

declare const process: { argv: string[]; exit(code?: number): never };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

// ---------------------------------------------------------------- 确定性随机数
let rs = 1;
Math.random = (): number => {
  let s = (rs = (rs + 0x6d2b79f5) | 0);
  s = Math.imul(s ^ (s >>> 15), 1 | s);
  s ^= s + Math.imul(s ^ (s >>> 7), 61 | s);
  return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- 假输入 / 会话
interface Frame {
  x: number;
  y: number;
  j: boolean;
  pj: boolean;
  pd: boolean;
  ps: boolean;
  sk: boolean;
}
const cur: Frame = { x: 0, y: 0, j: false, pj: false, pd: false, ps: false, sk: false };
const input = {
  axisX: (): number => cur.x,
  axisY: (): number => cur.y,
  pressed: (b: string): boolean => (b === 'jump' ? cur.pj : b === 'dash' ? cur.pd : b === 'skill' ? cur.ps : false),
  down: (b: string): boolean => (b === 'jump' ? cur.j : b === 'skill' ? cur.sk : false),
  released: (): boolean => false,
} as unknown as Input;

interface Sess extends SessionLike {
  cleared: boolean;
  died: boolean;
  events: string[];
}
function session(kind: SessionLike['kind'] = 'campaign'): Sess {
  return {
    kind,
    hearts: 3,
    maxHearts: 3,
    label: '',
    cleared: false,
    died: false,
    events: [],
    onClear() {
      this.cleared = true;
    },
    onDeath() {
      this.died = true;
    },
    onEvent(name: string) {
      this.events.push(name);
    },
  };
}

interface MkOpt {
  power?: Power;
  theme?: Theme;
  lvPower?: PowerKind;
  boss?: BossKind;
  kind?: SessionLike['kind'];
  checkpoint?: number;
  buffs?: Partial<Buffs>;
}
function mk(rows: string[], o: MkOpt = {}): { w: World; s: Sess } {
  rs = 12345;
  const def: LevelDef = { id: 'TEST', name: 'TEST', theme: o.theme ?? 'grass', map: rows, par: 99, power: o.lvPower ?? 'fire' };
  if (o.boss) def.boss = o.boss;
  const s = session(o.kind ?? 'campaign');
  const opts: WorldOpts = {
    checkpoint: o.checkpoint ?? -1,
    starCoins: [],
    coins: 0,
    score: 0,
    time: 0,
    deaths: 0,
    power: o.power ?? 'small',
    skin: 'classic',
    buffs: o.buffs ? { ...defaultBuffs(), ...o.buffs } : null,
  };
  const w = new World(def, s, input, opts);
  return { w, s };
}

type In = Partial<Frame> | ((i: number) => Partial<Frame>);
function run(w: World, n: number, inp: In = {}, each?: (i: number) => boolean | void): void {
  for (let i = 0; i < n; i++) {
    Object.assign(cur, { x: 0, y: 0, j: false, pj: false, pd: false, ps: false, sk: false }, typeof inp === 'function' ? inp(i) : inp);
    w.update(1 / 60);
    if (each && each(i)) break;
  }
  Object.assign(cur, { x: 0, y: 0, j: false, pj: false, pd: false, ps: false, sk: false });
}
// 等待到落地（最多 n 帧）
function settle(w: World, n = 120): void {
  run(w, n, {}, () => w.player.onGround);
}
const ents = <C>(w: World, cls: abstract new (...a: Any[]) => C): C[] => w.entities.filter((e) => e instanceof cls) as unknown as C[];
const first = <C>(w: World, cls: abstract new (...a: Any[]) => C): C => ents(w, cls)[0];
// 把玩家放到某格（脚底贴着该格底部）
function place(w: World, tx: number, ty: number, vx = 0, vy = 0): void {
  const p = w.player;
  p.x = tx * TILE + 2;
  p.y = (ty + 1) * TILE - p.h;
  p.prevX = p.x;
  p.prevY = p.y;
  p.vx = vx;
  p.vy = vy;
  p.onGround = false;
}

// ---------------------------------------------------------------- 测试框架
interface Res {
  name: string;
  ok: boolean;
  msg: string;
}
const results: Res[] = [];
const filter = process.argv[2];
function test(name: string, fn: () => void): void {
  if (filter && !name.includes(filter)) return;
  try {
    fn();
    results.push({ name, ok: true, msg: '' });
  } catch (e) {
    results.push({ name, ok: false, msg: e instanceof Error ? e.message : String(e) });
  }
}
function ok(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}
const f1 = (n: number): string => n.toFixed(1);

// 常用地图
const FLAT = ['......................', '......................', '......................', '......................', '......................', '......................', '..@...................', '######################', '######################'];
const ICE = Array.from({ length: 9 }, (_, y) => (y === 8 ? '#'.repeat(80) : y === 7 ? '##' + '%'.repeat(78) : y === 6 ? '..@' + '.'.repeat(77) : '.'.repeat(80)));
const WIDE = Array.from({ length: 9 }, (_, y) => (y >= 7 ? '#'.repeat(80) : y === 6 ? '..@' + '.'.repeat(77) : '.'.repeat(80)));
const HIGH = Array.from({ length: 14 }, (_, y) => (y === 13 ? '#'.repeat(30) : y === 12 ? '..@' + '.'.repeat(27) : '.'.repeat(30)));

// ====================================================================== 1. 移动
test('移动/走跑加速到上限', () => {
  const { w } = mk(FLAT);
  settle(w);
  let maxWalkPhase = 0;
  run(w, 12, { x: 1 }, () => {
    maxWalkPhase = Math.max(maxWalkPhase, w.player.vx);
  });
  ok(maxWalkPhase <= PHYS.walkMax + 0.01, `前 12 帧速度 ${f1(maxWalkPhase)} 超过 walkMax`);
  run(w, 90, { x: 1 });
  ok(Math.abs(w.player.vx - PHYS.runMax) < 0.5, `持续按住后速度 ${f1(w.player.vx)}，应为 runMax ${PHYS.runMax}`);
});
test('移动/松手摩擦停下', () => {
  const { w } = mk(FLAT);
  settle(w);
  run(w, 90, { x: 1 });
  run(w, 14);
  ok(w.player.vx === 0, `松手 14 帧后 vx=${f1(w.player.vx)}`);
});
test('移动/转向急刹', () => {
  const { w } = mk(FLAT);
  settle(w);
  run(w, 90, { x: 1 });
  let skid = false;
  run(w, 6, { x: -1 }, () => {
    if (w.player.skidding) skid = true;
  });
  ok(skid, '反向时没有进入 skidding');
  ok(w.player.vx < 20, `反向 6 帧后 vx=${f1(w.player.vx)}，急刹太慢`);
});
test('移动/冰面打滑', () => {
  const a = mk(WIDE).w;
  const b = mk(ICE).w;
  for (const w of [a, b]) {
    settle(w);
    run(w, 120, { x: 1 });
    run(w, 14);
  }
  ok(a.player.vx === 0, `普通地面未停下 vx=${f1(a.player.vx)}`);
  ok(b.player.vx > 100, `冰面松手 14 帧后 vx=${f1(b.player.vx)}，减速过快`);
});

// ====================================================================== 2. 跳跃
function apex(w: World, inp: In, frames = 60): number {
  settle(w);
  const y0 = w.player.bottom;
  let top = y0;
  run(w, frames, inp, () => {
    top = Math.min(top, w.player.bottom);
  });
  return (y0 - top) / TILE;
}
test('跳跃/短按与长按高度', () => {
  const long = apex(mk(HIGH).w, (i) => ({ pj: i === 0, j: true }));
  const short = apex(mk(HIGH).w, (i) => ({ pj: i === 0, j: i < 2 }));
  ok(long >= 4 && long <= 5, `长按高度 ${f1(long)} 格（期望 4~5）`);
  ok(short < long * 0.6, `短按高度 ${f1(short)} 格，应明显低于长按 ${f1(long)}`);
});
test('跳跃/助跑跳更高', () => {
  const stand = apex(mk(HIGH).w, (i) => ({ pj: i === 0, j: true }));
  const { w } = mk(HIGH);
  settle(w);
  run(w, 70, { x: 1 });
  const run1 = apex(w, (i) => ({ x: 1, pj: i === 0, j: true }));
  ok(run1 > stand + 0.3, `助跑跳 ${f1(run1)} 格不高于原地跳 ${f1(stand)} 格`);
});
test('跳跃/土狼时间', () => {
  const rows = ['........', '........', '........', '........', '@.......', '###.....', '........', '........', '........', '........'];
  const tryAt = (delay: number): boolean => {
    const { w } = mk(rows);
    settle(w);
    let left = -1;
    let jumped = false;
    run(w, 80, (i) => ({ x: 1, pj: left >= 0 && i === left + delay, j: left >= 0 && i >= left + delay }), (i) => {
      if (left < 0 && !w.player.onGround) left = i;
      if (left >= 0 && i > left + delay && w.player.vy < -200) jumped = true;
      return jumped;
    });
    return jumped;
  };
  ok(tryAt(2), '离开平台 2 帧后按跳没有起跳');
  ok(!tryAt(12), '离开平台 12 帧后仍能起跳（土狼时间过长）');
});
test('跳跃/跳跃缓冲', () => {
  const { w } = mk(HIGH);
  place(w, 5, 6);
  let pressAt = -1;
  let jumpedAfterLand = false;
  let landed = -1;
  run(w, 90, (i) => ({ pj: i === pressAt, j: pressAt >= 0 && i >= pressAt }), (i) => {
    const p = w.player;
    if (pressAt < 0 && p.vy > 0 && p.bottom > 12 * TILE + 16 - 30) pressAt = i + 1;
    if (landed < 0 && p.onGround) landed = i;
    if (landed >= 0 && i <= landed + 2 && p.vy < -200) jumpedAfterLand = true;
    if (landed < 0 && pressAt >= 0 && p.vy < -200) jumpedAfterLand = true;
    return jumpedAfterLand;
  });
  ok(jumpedAfterLand, '落地前按跳，落地后没有立刻起跳');
});

// ====================================================================== 3. 砖块
const BRICKROW = (ch: string): string[] => ['..........', '..........', '..........', '..........', `....${ch}.....`, '..........', '..........', '..@.......', '##########', '##########'];
function headBump(rows: string[], power: Power, o: MkOpt = {}): World {
  const { w } = mk(rows, { power, ...o });
  settle(w);
  place(w, 4, 7);
  settle(w);
  run(w, 40, (i) => ({ pj: i === 0, j: true }));
  return w;
}
test('砖块/小个子顶砖不碎', () => {
  const w = headBump(BRICKROW('B'), 'small');
  ok(w.level.get(4, 4) === T.BRICK, `小个子顶后砖块变成 ${w.level.get(4, 4)}`);
});
test('砖块/大个子顶碎', () => {
  const w = headBump(BRICKROW('B'), 'big');
  ok(w.level.get(4, 4) === T.EMPTY, `大个子顶后砖块仍为 ${w.level.get(4, 4)}`);
});
test('砖块/问号砖出金币', () => {
  const w = headBump(BRICKROW('?'), 'small');
  ok(w.level.get(4, 4) === T.USED, '问号砖没有变成 USED');
  ok(w.coins === 1, `金币数 ${w.coins}`);
});
test('砖块/M 砖小个子出蘑菇', () => {
  const w = headBump(BRICKROW('M'), 'small');
  const it = first(w, PowerItem) as Any;
  ok(it && it.kind === 'mushroom', `道具为 ${it?.kind}`);
});
test('砖块/M 砖大个子出关卡对应花', () => {
  const a = first(headBump(BRICKROW('M'), 'big', { lvPower: 'ice' }), PowerItem) as Any;
  const b = first(headBump(BRICKROW('M'), 'big', { lvPower: 'propeller' }), PowerItem) as Any;
  ok(a?.kind === 'ice', `power=ice 时出 ${a?.kind}`);
  ok(b?.kind === 'prop', `power=propeller 时出 ${b?.kind}`);
});
test('砖块/多金币砖', () => {
  const { w } = mk(BRICKROW('$'), { power: 'small' });
  settle(w);
  place(w, 4, 7);
  settle(w);
  for (let k = 0; k < 14 && w.level.get(4, 4) === T.MULTICOIN; k++) {
    run(w, 34, (i) => ({ pj: i === 0, j: i < 20 }));
    settle(w);
  }
  ok(w.coins >= 3, `只得到 ${w.coins} 个金币`);
  ok(w.level.get(4, 4) === T.USED, `多次顶后仍为 ${w.level.get(4, 4)}`);
});
test('砖块/隐藏砖顶出并可站立', () => {
  const w = headBump(BRICKROW('H'), 'small');
  ok(w.level.get(4, 4) === T.USED, `隐藏砖顶后为 ${w.level.get(4, 4)}`);
  ok(w.coins === 1, `隐藏金币砖金币数 ${w.coins}`);
  place(w, 4, 2);
  settle(w);
  ok(w.player.onGround && Math.abs(w.player.bottom - 4 * TILE) < 0.5, `没有站在 USED 砖上（bottom=${f1(w.player.bottom)}）`);
});

// ====================================================================== 4. 冲刺
test('冲刺/8 方向速度与距离', () => {
  // 注：空中纯 ↓+冲刺 触发的是地面重击（设计如此），所以正下方向不在此测
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
  for (const [dx, dy] of dirs) {
    const { w } = mk(HIGH, { power: 'big' });
    place(w, 15, 5);
    run(w, 2);
    const x0 = w.player.x;
    const y0 = w.player.y;
    let vx = 0;
    let vy = 0;
    run(w, 1, { x: dx, y: dy, pd: true });
    run(w, 3, { x: dx, y: dy }, () => {
      vx = w.player.vx;
      vy = w.player.vy;
    });
    const len = Math.hypot(dx, dy);
    ok(Math.abs(vx - (dx / len) * PHYS.dashSpeed) < 1 && Math.abs(vy - (dy / len) * PHYS.dashSpeed) < 1, `方向(${dx},${dy}) 速度 (${f1(vx)},${f1(vy)})`);
    run(w, 6, { x: dx, y: dy });
    const dist = Math.hypot(w.player.x - x0, w.player.y - y0);
    ok(dist > 30 && dist < 50, `方向(${dx},${dy}) 冲刺距离 ${f1(dist)} px`);
  }
});
test('冲刺/空中只能一次 + 落地恢复', () => {
  const { w } = mk(HIGH, { power: 'big' });
  place(w, 5, 6);
  run(w, 1, { x: 1, pd: true });
  run(w, 16);
  ok(w.player.dashes === 0, `冲刺后 dashes=${w.player.dashes}`);
  run(w, 1, { x: 1, pd: true });
  run(w, 2);
  ok(w.player.dashT <= 0, '空中第二次冲刺生效了');
  settle(w, 200);
  run(w, 2);
  ok(w.player.dashes === 1, `落地后 dashes=${w.player.dashes}`);
});
test('冲刺/水晶恢复', () => {
  const rows = HIGH.map((r, y) => (y === 6 ? r.slice(0, 8) + 'D' + r.slice(9) : r));
  const { w } = mk(rows, { power: 'big' });
  place(w, 5, 6);
  run(w, 1, { x: 1, pd: true });
  run(w, 30, { x: 1 }, () => w.player.dashes > 0);
  ok(w.player.dashes === 1, `碰水晶后 dashes=${w.player.dashes}`);
});
test('冲刺/撞碎 BRICK 与 X', () => {
  const rows = ['..........', '..........', '..........', '..........', '..........', '..........', '..@...B.X.', '##########', '##########'];
  const { w } = mk(rows, { power: 'small' });
  settle(w);
  for (let k = 0; k < 4; k++) {
    run(w, 1, { x: 1, pd: true });
    run(w, 14, { x: 1 });
    settle(w);
    run(w, 30, { x: 1 });
  }
  ok(w.level.get(6, 6) === T.EMPTY, `B 仍为 ${w.level.get(6, 6)}`);
  ok(w.level.get(8, 6) === T.EMPTY, `X 仍为 ${w.level.get(8, 6)}`);
});
test('冲刺/撞飞栗宝宝', () => {
  const rows = ['............', '............', '............', '............', '............', '............', '..@..g......', '############', '############'];
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  const g = first(w, Goomba);
  run(w, 1, { x: 1, pd: true });
  run(w, 12, { x: 1 });
  ok(g.dying || g.dead, '栗宝宝没有被撞飞');
  ok(w.player.power === 'big', `玩家受伤了（${w.player.power}）`);
});
test('冲刺/冲刺跳更远', () => {
  const measure = (dashJump: boolean): number => {
    const { w } = mk(HIGH, { power: 'big' });
    settle(w);
    run(w, 70, { x: 1 });
    const x0 = w.player.x;
    if (dashJump) {
      run(w, 1, { x: 1, pd: true });
      run(w, 3, { x: 1 });
    }
    run(w, 1, { x: 1, pj: true, j: true });
    run(w, 200, { x: 1, j: true }, () => w.player.onGround && w.player.vy >= 0);
    return (w.player.x - x0) / TILE;
  };
  const a = measure(false);
  const b = measure(true);
  ok(b > a + 0.8, `冲刺跳 ${f1(b)} 格，普通助跑跳 ${f1(a)} 格`);
});
test('冲刺/撞墙停止', () => {
  const rows = ['..........', '..........', '..........', '..........', '..........', '.....=....', '..@..=....', '##########', '##########'];
  const { w } = mk(rows, { power: 'small' });
  settle(w);
  run(w, 1, { x: 1, pd: true });
  run(w, 12, { x: 1 }, () => w.player.dashT <= 0);
  ok(w.player.dashT <= 0 && Math.abs(w.player.vx) < 1, `撞墙后 dashT=${f1(w.player.dashT)} vx=${f1(w.player.vx)}`);
});

// ====================================================================== 5. 蹬墙
const WALL = Array.from({ length: 14 }, (_, y) => (y === 13 ? '#'.repeat(20) : y === 12 ? '..@.........=.......' : y >= 2 ? '............=.......' : '....................'));
function onWall(): World {
  const { w } = mk(WALL, { power: 'big' });
  place(w, 11, 6, 0, 0);
  w.player.x = 12 * TILE - w.player.w - 0.5;
  run(w, 20, { x: 1 });
  return w;
}
test('蹬墙/下滑速度受限', () => {
  const w = onWall();
  let maxV = 0;
  run(w, 30, { x: 1 }, () => {
    maxV = Math.max(maxV, w.player.vy);
  });
  ok(w.player.wallSlide, '没有进入贴墙下滑');
  ok(maxV <= PHYS.wallSlideMax + 1, `下滑速度 ${f1(maxV)} 超过 ${PHYS.wallSlideMax}`);
});
test('蹬墙/反向弹出 + 锁定期间保持速度', () => {
  const w = onWall();
  run(w, 1, { x: 1, pj: true, j: true });
  ok(Math.abs(w.player.vx + PHYS.wallJumpVX) < 1 && w.player.vy < -300, `蹬墙后 vx=${f1(w.player.vx)} vy=${f1(w.player.vy)}`);
  run(w, 5, { x: 1, j: true });
  ok(w.player.vx < -PHYS.wallJumpVX + 1, `锁定期内按向墙，vx 变为 ${f1(w.player.vx)}`);
});

// ====================================================================== 6. 地面重击
test('重击/触发、悬停、高速下落', () => {
  const { w } = mk(HIGH, { power: 'big' });
  place(w, 5, 4);
  run(w, 2);
  run(w, 1, { y: 1, pd: true });
  ok(w.player.pound === 1 && w.player.vx === 0, `pound=${w.player.pound}`);
  run(w, 3, { y: 1 });
  ok(Math.abs(w.player.vy) < 1, `悬停时 vy=${f1(w.player.vy)}`);
  run(w, 6, { y: 1 });
  ok(w.player.pound === 2 && Math.abs(w.player.vy - PHYS.poundSpeed) < 1, `下落 pound=${w.player.pound} vy=${f1(w.player.vy)}`);
});
test('重击/砸穿多层砖继续下落', () => {
  const rows = HIGH.map((r, y) => (y === 9 || y === 10 ? r.slice(0, 4) + 'BBB' + r.slice(7) : r));
  const { w } = mk(rows, { power: 'big' });
  place(w, 5, 4);
  run(w, 2);
  run(w, 1, { y: 1, pd: true });
  run(w, 80, { y: 1 }, () => w.player.onGround && w.player.pound === 0);
  ok(w.level.get(5, 9) === T.EMPTY && w.level.get(5, 10) === T.EMPTY, `砖块剩余 ${w.level.get(5, 9)},${w.level.get(5, 10)}`);
  ok(w.player.bottom > 12 * TILE, `没有落到地面（bottom=${f1(w.player.bottom)}）`);
});
test('重击/震晕附近地面敌人', () => {
  const rows = HIGH.map((r, y) => (y === 12 ? r.slice(0, 8) + 'g' + r.slice(9) : r));
  const { w } = mk(rows, { power: 'big' });
  const g = first(w, Goomba);
  place(w, 6, 5);
  run(w, 2);
  run(w, 1, { y: 1, pd: true });
  run(w, 40, { y: 1 }, () => w.player.onGround);
  run(w, 2);
  ok(g.dying || g.dead || (g as Any).stun > 0, '附近的栗宝宝没受影响');
});
test('重击/触发脚下开关', () => {
  const rows = HIGH.map((r, y) => (y === 12 ? r.slice(0, 5) + '!' + r.slice(6) : r));
  const { w } = mk(rows, { power: 'big' });
  place(w, 5, 6);
  run(w, 2);
  run(w, 1, { y: 1, pd: true });
  run(w, 40, { y: 1 }, () => !w.switchOn);
  ok(!w.switchOn, '开关没有被重击切换');
});

// ====================================================================== 7. 变身
function touchItem(kind: string, power: Power): World {
  const { w } = mk(FLAT, { power });
  settle(w);
  const it = new PowerItem(w, 3, 6, kind as Any) as Any;
  it.x = w.player.x;
  it.y = w.player.y;
  it.rise = 0;
  it.t = 5;
  w.spawn(it);
  run(w, 40);
  return w;
}
test('变身/蘑菇变大', () => {
  const w = touchItem('mushroom', 'small');
  ok(w.player.power === 'big' && w.player.h === 28, `power=${w.player.power} h=${w.player.h}`);
});
test('变身/受伤降级与无敌时间', () => {
  const { w } = mk(FLAT, { power: 'fire' });
  settle(w);
  w.player.hurt();
  ok(w.player.power === 'big' && w.player.invuln > 1.5, `火→ ${w.player.power}，invuln=${f1(w.player.invuln)}`);
  w.player.hurt();
  ok(w.player.power === 'big', '无敌期间再次受伤生效了');
  run(w, Math.ceil(PHYS.hurtInvuln * 60) + 30);
  w.player.hurt();
  ok(w.player.power === 'small' && w.player.h === 14, `大→ ${w.player.power}`);
  run(w, Math.ceil(PHYS.hurtInvuln * 60) + 30);
  w.player.hurt();
  ok(w.player.dead, '小个子受伤没有死亡');
});
const ENEMYROW = (ch: string, n = 22): string[] => ['.'.repeat(n), '.'.repeat(n), '.'.repeat(n), '.'.repeat(n), '.'.repeat(n), '.'.repeat(n), '..@' + '.'.repeat(7) + ch + '.'.repeat(n - 11), '#'.repeat(n), '#'.repeat(n)];
test('变身/火球（最多 2 个）击杀栗宝宝', () => {
  const { w } = mk(ENEMYROW('g'), { power: 'fire' });
  settle(w);
  let maxShots = 0;
  run(w, 30, (i) => ({ ps: i % 3 === 0 }), () => {
    maxShots = Math.max(maxShots, ents(w, Shot).filter((s) => !s.dead).length);
  });
  ok(maxShots === 2, `同屏火球最多 ${maxShots} 个`);
  run(w, 60);
  const g = first(w, Goomba);
  ok(!g || g.dying || g.dead, '栗宝宝没被火球击杀');
});
test('变身/冰球冻结→可站立→解冻；火球打碎冰块', () => {
  const { w } = mk(ENEMYROW('g'), { power: 'ice' });
  settle(w);
  run(w, 150, (i) => ({ ps: i % 20 === 0 }), () => !!first(w, FrozenBlock));
  const fb = first(w, FrozenBlock) as Any;
  const g = first(w, Goomba);
  ok(fb && g.frozen, '敌人没有被冻住');
  place(w, Math.floor(fb.x / TILE), Math.floor(fb.y / TILE) - 3);
  settle(w);
  ok(w.player.onGround && Math.abs(w.player.bottom - fb.y) < 1, `没有站在冰块上（bottom=${f1(w.player.bottom)} 冰块 y=${f1(fb.y)}）`);
  run(w, 60 * 7);
  ok(!g.frozen || fb.dead, `冰块 7 秒后仍未解冻（life=${f1(fb.life)}）`);
  // 火球打碎冰块
  const b = mk(ENEMYROW('g'), { power: 'ice' }).w;
  settle(b);
  run(b, 150, (i) => ({ ps: i % 20 === 0 }), () => !!first(b, FrozenBlock));
  b.player.power = 'fire';
  run(b, 20);
  // 每发之间后退 3px 改变弹跳相位（同一站位的每发轨迹完全相同，见下一个用例）
  run(b, 240, (i) => ({ ps: i % 15 === 0 }), (i) => {
    if (i % 15 === 14) b.player.x -= 3;
    return ents(b, FrozenBlock).every((q) => q.dead);
  });
  const fb2 = first(b, FrozenBlock) as Any;
  ok(!fb2 || fb2.dead, '火球没有打碎冰块');
});
test('变身/火球对静止 1 格高目标无漏击距离', () => {
  const miss: number[] = [];
  for (let k = 0; k < 24; k++) {
    const { w } = mk(ENEMYROW('g'), { power: 'fire' });
    settle(w);
    const g = first(w, Goomba);
    w.freeze(g);
    const fb = first(w, FrozenBlock);
    w.player.x = fb.x - 40 - 2 * k;
    w.player.facing = 1;
    run(w, 1, { ps: true });
    run(w, 60, {}, () => fb.dead);
    if (!fb.dead) miss.push(40 + 2 * k);
  }
  ok(miss.length === 0, `与冰块间距 ${miss.length}/24 个取样稳定漏击：${miss.join(',')} px`);
});
test('变身/螺旋桨升空与缓降', () => {
  const { w } = mk(HIGH, { power: 'prop' });
  settle(w);
  run(w, 1, { ps: true, sk: true });
  ok(Math.abs(w.player.vy + PHYS.propellerV) < 20, `技能后 vy=${f1(w.player.vy)}`);
  let maxFall = 0;
  run(w, 120, { j: true }, () => {
    if (w.player.vy > 0) maxFall = Math.max(maxFall, w.player.vy);
    return w.player.onGround;
  });
  ok(maxFall <= PHYS.propellerFall + 1, `按住跳下落速度 ${f1(maxFall)}`);
});
test('变身/无敌星撞飞敌人并到时失效', () => {
  const { w } = mk(ENEMYROW('g'), { power: 'big' });
  settle(w);
  w.player.giveStar();
  run(w, 90, { x: 1 });
  const g = first(w, Goomba);
  ok(!g || g.dying || g.dead, '无敌星没有撞飞栗宝宝');
  ok(w.player.power === 'big', '无敌时受伤了');
  run(w, Math.ceil(PHYS.starTime * 60) + 10);
  ok(w.player.star <= 0, `无敌星没有结束 star=${f1(w.player.star)}`);
});

// ====================================================================== 8. 敌人
function stomp(w: World, e: Entity): void {
  place(w, Math.floor(e.cx / TILE), Math.floor(e.y / TILE) - 2, 0, 120);
  w.player.x = e.cx - w.player.w / 2;
  run(w, 20, {}, () => w.player.vy < 0);
}
test('敌人/栗宝宝踩扁并弹起', () => {
  const { w } = mk(ENEMYROW('g'), { power: 'big' });
  settle(w);
  const g = first(w, Goomba);
  stomp(w, g);
  ok(g.dying || g.dead || (g as Any).flat > 0, '栗宝宝没被踩扁');
  ok(w.player.vy < 0, '踩后没有弹起');
});
test('敌人/乌龟：踩成壳→踢壳→撞敌连击→踩停→复活', () => {
  const rows = ['........................', '........................', '........................', '........................', '........................', '........................', '..@.....k........g.g....', '########################', '########################'];
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  const k = first(w, Koopa);
  stomp(w, k);
  ok(k.state === 'shell', `踩后状态 ${k.state}`);
  settle(w);
  run(w, 30);
  // 从左侧碰壳 → 踢出
  place(w, Math.floor(k.x / TILE) - 1, Math.floor((k.bottom - 1) / TILE));
  w.player.x = k.x - w.player.w - 0.5;
  settle(w);
  run(w, 8, { x: 1 }, () => k.state === 'slide');
  ok(k.state === 'slide', `碰壳后状态 ${k.state}`);
  run(w, 2, { x: -1 });
  const score0 = w.score;
  run(w, 120, {}, () => ents(w, Goomba).every((g) => g.dying || g.dead));
  ok(ents(w, Goomba).every((g) => g.dying || g.dead), '滑行龟壳没有撞死栗宝宝');
  ok(w.score - score0 >= 300, `连击加分只有 ${w.score - score0}`);
  // 再踩停壳
  if (k.state === 'slide' && !k.dying) {
    const p = w.player;
    p.invuln = 5;
    p.x = k.cx - p.w / 2;
    p.y = k.y - p.h - 1;
    p.prevY = p.y;
    p.vy = 120;
    p.onGround = false;
    run(w, 3);
    ok((k.state as string) === 'shell', `踩滑行的壳后状态 ${k.state}`);
  }
  const b = mk(rows, { power: 'big' }).w;
  settle(b);
  const k2 = first(b, Koopa);
  stomp(b, k2);
  b.player.x = 2 * TILE;
  run(b, 60 * 8);
  ok(k2.state === 'walk', `壳 8 秒后状态 ${k2.state}（应复活）`);
});
test('敌人/飞龟踩掉翅膀', () => {
  const { w } = mk(ENEMYROW('f'), { power: 'big' });
  settle(w);
  const k = first(w, Koopa);
  run(w, 20);
  stomp(w, k);
  ok(!k.wings && !k.dying, `踩后 wings=${k.wings} dying=${k.dying}`);
});
test('敌人/刺猬不能踩', () => {
  const { w } = mk(ENEMYROW('s'), { power: 'big' });
  settle(w);
  const s = first(w, Spiny);
  stomp(w, s);
  ok(!s.dying && !s.dead, '刺猬被踩死了');
  ok(w.player.power === 'small', `踩刺猬后玩家 ${w.player.power}（应受伤）`);
});
test('敌人/食人花：玩家靠近水管时不出来', () => {
  const rows = ['..........', '..........', '..........', '..........', '......p...', '......[]..', '..@...()..', '##########', '##########'];
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  const pl = first(w, Piranha) as Any;
  place(w, 5, 6);
  w.player.x = 5 * TILE + 2;
  settle(w);
  const y0 = pl.y;
  let minY = y0;
  run(w, 60 * 5, {}, () => {
    minY = Math.min(minY, pl.y);
  });
  ok(minY >= y0 - 1, `玩家站在旁边时食人花升起了 ${f1(y0 - minY)} px`);
  const b = mk(rows, { power: 'big' }).w;
  const pl2 = first(b, Piranha) as Any;
  const y1 = pl2.y;
  let minY2 = y1;
  run(b, 60 * 5, {}, () => {
    minY2 = Math.min(minY2, pl2.y);
  });
  ok(minY2 < y1 - 8, '玩家远离时食人花也不出来');
});
test('敌人/炮台发射子弹', () => {
  const rows = ['......................', '......................', '......................', '......................', '......................', '..................C...', '..@...............=...', '######################', '######################'];
  const { w } = mk(rows, { power: 'big' });
  let shot = false;
  run(w, 60 * 6, {}, () => (shot = ents(w, Bullet).length > 0));
  ok(shot, '6 秒内炮台没有发射子弹');
});
test('敌人/锤子兄弟扔锤子', () => {
  const { w } = mk(ENEMYROW('h'), { power: 'big' });
  let thrown = false;
  run(w, 60 * 5, {}, () => (thrown = ents(w, Hammer).length > 0 || ents(w, HammerBro).length === 0));
  ok(thrown && ents(w, Hammer).length > 0, '5 秒内没有扔锤子');
});
test('敌人/咚咚：落下→停留→回升→顶部可站立', () => {
  const rows = ['..........', '....t.....', '..........', '..........', '..........', '..........', '..........', '..........', '..........', '..........', '..@.......', '##########', '##########'];
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  const t = first(w, Thwomp);
  place(w, 4, 10);
  w.player.x = t.cx + 40;
  settle(w);
  const seen = new Set<string>();
  run(w, 60 * 6, { x: -1 }, () => {
    seen.add(t.state);
    if (t.state === 'land' && w.player.cx < t.x) w.player.x = t.right + 30;
  });
  ok(seen.has('fall') && seen.has('land') && seen.has('rise'), `咚咚状态序列 ${[...seen].join(',')}`);
  const b = mk(rows, { power: 'big' }).w;
  const t2 = first(b, Thwomp);
  place(b, 4, 0);
  b.player.x = t2.cx - 6;
  b.player.y = t2.y - b.player.h - 4;
  run(b, 30);
  ok(b.player.onGround && Math.abs(b.player.bottom - t2.y) < 2, `不能站在咚咚顶部（bottom=${f1(b.player.bottom)} 咚咚 y=${f1(t2.y)}）`);
});
test('敌人/火棍旋转且碰到受伤', () => {
  const rows = ['..........', '..........', '..........', '....e.....', '..........', '..........', '..@.......', '##########', '##########'];
  const { w } = mk(rows, { power: 'big' });
  const fb = first(w, Firebar) as Any;
  const a0 = fb.ang;
  run(w, 30);
  const a1 = fb.ang;
  ok(a0 !== a1, '火棍没有旋转');
  place(w, 4, 6);
  settle(w);
  run(w, 60 * 4, {}, () => w.player.power !== 'big');
  ok(w.player.power !== 'big', '站在火棍旋转范围内 4 秒没受伤');
});
test('敌人/幽灵背对靠近、面对停止', () => {
  const rows = ['......................', '......................', '......................', '......................', '..................y...', '......................', '..@...................', '######################', '######################'];
  const away = mk(rows, { power: 'big' }).w;
  settle(away);
  run(away, 3, { x: -1 });
  const b1 = first(away, Boo);
  const d0 = Math.hypot(b1.cx - away.player.cx, b1.cy - away.player.cy);
  run(away, 60);
  const d1 = Math.hypot(b1.cx - away.player.cx, b1.cy - away.player.cy);
  ok(d1 < d0 - 10, `背对时幽灵距离 ${f1(d0)}→${f1(d1)}`);
  const face = mk(rows, { power: 'big' }).w;
  settle(face);
  run(face, 3, { x: 1 });
  run(face, 1);
  const b2 = first(face, Boo);
  const e0 = Math.hypot(b2.cx - face.player.cx, b2.cy - face.player.cy);
  run(face, 60);
  const e1 = Math.hypot(b2.cx - face.player.cx, b2.cy - face.player.cy);
  ok(Math.abs(e1 - e0) < 6, `面对时幽灵距离 ${f1(e0)}→${f1(e1)}`);
});

// ====================================================================== 9. 机关
test('机关/弹簧（按住跳更高）', () => {
  const rows = HIGH.map((r, y) => (y === 12 ? '..@..T' + r.slice(6) : r));
  const launch = (hold: boolean): number => {
    const { w } = mk(rows, { power: 'big' });
    place(w, 5, 8);
    let v = 0;
    run(w, 60, { j: hold }, () => {
      if (w.player.vy < -300) {
        v = w.player.vy;
        return true;
      }
    });
    return v;
  };
  const a = launch(false);
  const b = launch(true);
  ok(Math.abs(a + PHYS.springV) < 30, `弹簧速度 ${f1(a)}（期望 -${PHYS.springV}）`);
  ok(b < a - 80, `按住跳 ${f1(b)} 不比不按 ${f1(a)} 高`);
});
test('机关/横移平台载人', () => {
  const rows = ['....................', '....................', '....................', '....................', '....................', '....................', '....................', '....m...............', '....................', '..@.................', '####################'];
  const { w } = mk(rows, { power: 'big' });
  const mp = first(w, MovingPlatform);
  place(w, 5, 5);
  w.player.x = mp.x + 4;
  settle(w);
  const off0 = w.player.x - mp.x;
  const x0 = w.player.x;
  run(w, 60);
  ok(w.player.onGround && Math.abs(w.player.x - x0) > 16 && Math.abs(w.player.x - mp.x - off0) < 2, `玩家未跟随平台（玩家 Δ${f1(w.player.x - x0)}，相对偏移 ${f1(w.player.x - mp.x - off0)}）`);
});
test('机关/升降平台载人', () => {
  const rows = ['..........', '..........', '..........', '..........', '..........', '..........', '..........', '..........', '..........', '....v.....', '..@.......', '##########'];
  const { w } = mk(rows, { power: 'big' });
  const mp = first(w, MovingPlatform);
  place(w, 4, 6);
  w.player.x = mp.x + 8;
  settle(w);
  const y0 = w.player.y;
  run(w, 90);
  ok(w.player.onGround && Math.abs(w.player.y - y0) > 16 && Math.abs(w.player.bottom - mp.y) < 2, `玩家未随升降台移动（Δy=${f1(w.player.y - y0)}）`);
});
test('机关/掉落砖下落并重生', () => {
  const rows = ['..........', '..........', '..........', '..........', '....._....', '..........', '..........', '..........', '..........', '..@.......', '##########'];
  const { w } = mk(rows, { power: 'big' });
  const d = first(w, Donut) as Any;
  const y0 = d.y;
  place(w, 5, 1);
  w.player.x = d.x + 2;
  let fell = false;
  run(w, 60 * 3, {}, () => (fell = d.y > y0 + 16));
  ok(fell, '站上掉落砖 3 秒内没有下落');
  place(w, 2, 9);
  run(w, 60 * 5);
  ok(Math.abs(d.y - y0) < 1 && d.respawn <= 0, `掉落砖没有重生（y=${f1(d.y)} 原 ${f1(y0)}，respawn=${f1(d.respawn)} solidTop=${d.solidTop}）`);
});
test('机关/红蓝开关切换实心', () => {
  const { w } = mk(BRICKROW('!'), { power: 'big' });
  ok(w.solidAt(0, 0) === false, '');
  w.level.set(8, 2, T.RED);
  w.level.set(9, 2, T.BLUE);
  ok(w.solidAt(8, 2) && !w.solidAt(9, 2), '初始 ON：红应实心、蓝应穿透');
  settle(w);
  place(w, 4, 7);
  settle(w);
  run(w, 40, (i) => ({ pj: i === 0, j: true }));
  ok(!w.switchOn && !w.solidAt(8, 2) && w.solidAt(9, 2), `顶开关后 switchOn=${w.switchOn}`);
});
test('机关/传送水管', () => {
  const rows = ['....................', '....................', '....................', '....................', '....1..........1....', '....[].........[]...', '..@.().........()...', '####################', '####################'];
  const { w } = mk(rows, { power: 'big' });
  place(w, 4, 4);
  w.player.x = 4 * TILE + 10;
  settle(w);
  run(w, 60 * 3, { y: 1 }, () => w.player.cx > 14 * TILE && !w.player.lock);
  ok(w.player.cx > 14 * TILE, `没有从配对水管出来（x=${f1(w.player.cx / TILE)} lock=${w.player.lock}）`);
});
test('机关/单向平台：下穿上、↓+跳落下', () => {
  const rows = HIGH.map((r, y) => (y === 9 ? r.slice(0, 2) + '-----' + r.slice(7) : r));
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  run(w, 70, (i) => ({ pj: i === 0, j: true }), () => w.player.onGround && w.player.vy >= 0 && w.player.bottom <= 9 * TILE + 0.5);
  ok(w.player.onGround && Math.abs(w.player.bottom - 9 * TILE) < 1, `没能从下方跳上单向平台（bottom=${f1(w.player.bottom)}）`);
  run(w, 3);
  run(w, 1, { y: 1, pj: true });
  run(w, 40, { y: 1 });
  ok(w.player.bottom > 12 * TILE, `↓+跳没有落下（bottom=${f1(w.player.bottom)}）`);
});
test('机关/尖刺受伤', () => {
  const { w } = mk(ENEMYROW('^'), { power: 'big' });
  settle(w);
  run(w, 90, { x: 1 }, () => w.player.power !== 'big');
  ok(w.player.power === 'small', `碰尖刺后 ${w.player.power}`);
});
test('机关/岩浆与坑死亡', () => {
  const lava = mk(['..........', '..........', '..........', '..........', '..@.......', '###~~~~###', '###~~~~###'], { power: 'big' }).w;
  settle(lava);
  run(lava, 60, { x: 1 }, () => lava.player.dead);
  ok(lava.player.dead, '掉进岩浆没有死亡');
  const pit = mk(['..........', '..........', '..........', '..........', '..@.......', '###....###', '###....###'], { power: 'big' }).w;
  settle(pit);
  run(pit, 120, { x: 1 }, () => pit.player.dead);
  ok(pit.player.dead, '掉进坑没有死亡');
});

// ====================================================================== 10. 流程
test('流程/检查点与重生', () => {
  const rows = ['..............', '..............', '..............', '..............', '..............', '..............', '..@.....K.....', '##############', '##############'];
  const { w, s } = mk(rows, { power: 'big' });
  settle(w);
  run(w, 90, { x: 1 }, () => w.checkpointIdx >= 0);
  ok(w.checkpointIdx === 0 && s.events.includes('checkpoint'), `checkpointIdx=${w.checkpointIdx}`);
  const w2 = mk(rows, { power: 'big', checkpoint: 0 }).w;
  ok(Math.floor(w2.player.cx / TILE) === 8, `从检查点重生位置 x=${f1(w2.player.cx / TILE)}`);
});
test('流程/星币与金币', () => {
  const rows = ['..............', '..............', '..............', '..............', '..............', '..............', '..@..oo..*....', '##############', '##############'];
  const { w } = mk(rows, { power: 'big' });
  settle(w);
  run(w, 90, { x: 1 });
  ok(w.coins === 2, `金币 ${w.coins}`);
  ok(w.starCoins[0] === true, '星币没有记录');
});
test('流程/旗杆→城堡→onClear', () => {
  const rows = Array.from({ length: 14 }, (_, y) => (y === 13 ? '#'.repeat(32) : y === 12 ? '..@.....G' + '.'.repeat(23) : '.'.repeat(32)));
  const { w, s } = mk(rows, { power: 'big' });
  settle(w);
  run(w, 60 * 15, { x: 1 }, () => s.cleared);
  ok(w.flag?.grabbed, '没有抓到旗杆');
  ok(s.cleared, `onClear 未调用（state=${w.state}）`);
});
test('流程/Boss 关：大门封闭→Boss 生成→击败→大星星→onClear', () => {
  const rows = Array.from({ length: 15 }, (_, y) => (y >= 13 ? '#'.repeat(36) : y === 12 ? '..@...A' + '.'.repeat(20) + 'Z.......' : '.'.repeat(35) + '#'));
  const { w, s } = mk(rows, { power: 'big', boss: 'goombaKing' });
  settle(w);
  run(w, 60, { x: 1 }, () => w.gateClosed);
  ok(w.gateClosed && w.boss, `gateClosed=${w.gateClosed} boss=${!!w.boss}`);
  ok(w.level.get(6, 12) === T.GATE, '大门列没有封闭');
  const b = w.boss as Any;
  b.damage(b.hp);
  run(w, 60 * 3, {}, () => !!first(w, BigStar));
  const star = first(w, BigStar);
  ok(star, '击败 Boss 后没有出现大星星');
  run(w, 60 * 6, {}, () => {
    if (w.state === 'play') {
      w.player.x = star.cx - 6;
      w.player.y = star.y;
    }
    return s.cleared;
  });
  ok(s.cleared, `触碰大星星后 onClear 未调用（state=${w.state}）`);
});

// ====================================================================== 11. Boss
const ARENA = (kind: BossKind): string[] =>
  Array.from({ length: 15 }, (_, y) => (y >= 13 ? '#'.repeat(36) : y === 12 ? '..@...A' + '.'.repeat(16) + 'Z...........' : y < 2 && (kind === 'hammerKing' || kind === 'iceKoopaKing' || kind === 'bowser') ? '#'.repeat(36) : '.'.repeat(35) + '#'));
function bossWorld(kind: BossKind): { w: World; b: Any } {
  const { w } = mk(ARENA(kind), { power: 'fire', boss: kind });
  settle(w);
  run(w, 60, { x: 1 }, () => w.gateClosed);
  run(w, 30);
  return { w, b: w.boss as Any };
}
function stompBoss(w: World, b: Any): void {
  const p = w.player;
  p.invuln = 5;
  p.x = b.cx - p.w / 2;
  p.y = b.y - p.h - 6;
  p.prevY = p.y;
  p.vy = 200;
  p.onGround = false;
  run(w, 6, {}, () => p.vy < 0);
}
for (const kind of ['goombaKing', 'hammerKing', 'lakituKing', 'iceKoopaKing', 'bowser'] as BossKind[]) {
  test(`Boss/${kind} 踩踏伤害、无敌时间、击败`, () => {
    const { w, b } = bossWorld(kind);
    ok(b, 'Boss 没有生成');
    const hp0 = b.hp;
    if (kind === 'bowser') {
      b.inv = 0;
      stompBoss(w, b);
      ok(b.hp === hp0, `酷霸王非晕眩时被踩掉血（${hp0}→${b.hp}）`);
      b.state = 'stunned';
      b.stun = 1;
    }
    if (kind === 'iceKoopaKing') {
      b.inv = 0;
      b.state = 'spin';
      stompBoss(w, b);
      ok(b.hp === hp0, `冰霜龟王旋转时被踩掉血（${hp0}→${b.hp}）`);
      b.state = 'walk';
    }
    b.inv = 0;
    stompBoss(w, b);
    ok(b.hp === hp0 - 1, `踩踏后血量 ${hp0}→${b.hp}`);
    stompBoss(w, b);
    ok(b.hp === hp0 - 1, `无敌时间内再次踩踏仍掉血（${b.hp}）`);
    for (let k = 0; k < 20 && !b.defeated; k++) {
      b.inv = 0;
      if (kind === 'bowser') {
        b.state = 'stunned';
        b.stun = 1;
      }
      if (kind === 'iceKoopaKing') b.state = 'walk';
      stompBoss(w, b);
      run(w, 10);
    }
    ok(b.defeated && b.hp === 0, `多次踩踏后 defeated=${b.defeated} hp=${b.hp}`);
  });
}
for (const kind of ['goombaKing', 'hammerKing', 'lakituKing', 'iceKoopaKing', 'bowser'] as BossKind[]) {
  test(`Boss/${kind} 火球伤害（4 发 = 1 点）`, () => {
    const { w, b } = bossWorld(kind);
    const hp0 = b.hp;
    w.player.invuln = 99;
    for (let k = 0; k < 8 && b.hp === hp0; k++) {
      b.inv = 0;
      w.spawn(new Shot(w, b.x + 2, b.y + b.h / 2 - 4, 1, false, false));
      run(w, 2);
    }
    ok(b.hp === hp0 - 1, `火球命中后血量 ${hp0}→${b.hp}`);
  });
}

// ====================================================================== 12. 无尽 buff
test('buff/dashes=2 空中两次冲刺', () => {
  const { w } = mk(HIGH, { power: 'big', buffs: { dashes: 2 } });
  place(w, 5, 4);
  run(w, 1, { x: 1, pd: true });
  run(w, 24, { x: 1 });
  run(w, 1, { x: 1, pd: true });
  ok(w.player.dashT > 0, '第二次空中冲刺没有生效');
});
test('buff/airJumps=1 二段跳', () => {
  const { w } = mk(HIGH, { power: 'big', buffs: { airJumps: 1 } });
  place(w, 5, 6);
  run(w, 10);
  run(w, 1, { pj: true, j: true });
  ok(w.player.vy < -300, `空中跳 vy=${f1(w.player.vy)}`);
});
test('buff/magnet 吸金币', () => {
  const { w } = mk(['..........', '..........', '..........', '....o.....', '..........', '..........', '..@.......', '##########', '##########'], { power: 'big', buffs: { magnet: 64 } });
  run(w, 30);
  ok(w.coins === 1, `磁铁范围内金币未被吸取（coins=${w.coins}）`);
});
test('buff/glide 缓降', () => {
  const { w } = mk(HIGH, { power: 'big', buffs: { glide: true } });
  place(w, 5, 2);
  let maxV = 0;
  run(w, 60, { j: true }, () => {
    maxV = Math.max(maxV, w.player.vy);
    return w.player.onGround;
  });
  ok(maxV <= 86, `按住跳下落速度 ${f1(maxV)}`);
});
test('buff/shield 抵挡一次伤害', () => {
  const { w } = mk(FLAT, { power: 'big', buffs: { shield: 1 } });
  settle(w);
  w.player.hurt();
  ok(w.player.power === 'big' && w.player.shield === 0, `power=${w.player.power} shield=${w.player.shield}`);
});
test('buff/startPower 开局变身', () => {
  const { w } = mk(FLAT, { power: 'small', buffs: { startPower: 'fire' } });
  ok(w.player.power === 'fire' && w.player.h === 28, `power=${w.player.power} h=${w.player.h}`);
  settle(w);
  ok(w.player.onGround && Math.abs(w.player.bottom - 7 * TILE) < 1, `开局位置异常 bottom=${f1(w.player.bottom)}`);
});
test('buff/coinMul 金币翻倍', () => {
  const { w } = mk(['..........', '..........', '..........', '..........', '..........', '..........', '..@.o.....', '##########', '##########'], { power: 'big', buffs: { coinMul: 2 } });
  settle(w);
  run(w, 30, { x: 1 });
  ok(w.coins === 2, `coins=${w.coins}`);
});

// ---------------------------------------------------------------- 汇总
let pass = 0;
for (const r of results) {
  if (r.ok) pass++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  —— ' + r.msg}`);
}
console.log(`\n共 ${results.length} 个用例，通过 ${pass}，失败 ${results.length - pass}`);
if (pass !== results.length) process.exit(1);

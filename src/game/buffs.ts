import type { Power } from './player.ts';

export interface Buffs {
  dashes: number;
  airJumps: number;
  speedMul: number;
  jumpMul: number;
  magnet: number;
  glide: boolean;
  stompWave: boolean;
  pierce: boolean;
  starMul: number;
  shield: number;
  startPower: Power | null;
  coinMul: number;
  lucky: boolean;
  revive: number;
  taken: Record<string, number>;
}

export function defaultBuffs(): Buffs {
  return { dashes: 1, airJumps: 0, speedMul: 1, jumpMul: 1, magnet: 0, glide: false, stompWave: false, pierce: false, starMul: 1, shield: 0, startPower: null, coinMul: 1, lucky: false, revive: 0, taken: {} };
}

export interface BuffCtx {
  hearts: number;
  maxHearts: number;
}

export interface BuffDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  rarity: 1 | 2 | 3;
  max: number;
  apply(b: Buffs, c: BuffCtx): void;
}

export const BUFF_DEFS: BuffDef[] = [
  { id: 'dash', name: '双重冲刺', desc: '空中冲刺次数 +1', icon: 'crystal', rarity: 2, max: 2, apply: (b) => b.dashes++ },
  { id: 'djump', name: '二段跳', desc: '空中可以再跳一次', icon: 'wing1', rarity: 2, max: 2, apply: (b) => b.airJumps++ },
  { id: 'speed', name: '疾风之靴', desc: '移动速度 +12%', icon: 'bullet', rarity: 1, max: 3, apply: (b) => (b.speedMul += 0.12) },
  { id: 'jump', name: '弹簧鞋', desc: '跳跃高度提升', icon: 'spring0', rarity: 1, max: 2, apply: (b) => (b.jumpMul += 0.07) },
  { id: 'magnet', name: '金币磁铁', desc: '自动吸取附近金币', icon: 'coin', rarity: 1, max: 2, apply: (b) => (b.magnet += 40) },
  { id: 'glide', name: '滑翔披风', desc: '空中按住跳跃可缓慢滑翔', icon: 'wing2', rarity: 2, max: 1, apply: (b) => (b.glide = true) },
  { id: 'wave', name: '震地冲击', desc: '地面重击范围翻倍', icon: 'goomba_flat', rarity: 1, max: 1, apply: (b) => (b.stompWave = true) },
  { id: 'fire', name: '火焰之心', desc: '每关开始自带火焰花', icon: 'flower_fire', rarity: 2, max: 1, apply: (b) => (b.startPower = 'fire') },
  { id: 'ice', name: '冰霜之心', desc: '每关开始自带冰冻花', icon: 'flower_ice', rarity: 2, max: 1, apply: (b) => (b.startPower = 'ice') },
  { id: 'prop', name: '螺旋之心', desc: '每关开始自带螺旋桨', icon: 'propshroom', rarity: 2, max: 1, apply: (b) => (b.startPower = 'prop') },
  { id: 'pierce', name: '穿透弹', desc: '火球与冰球可穿透敌人', icon: 'fireball', rarity: 2, max: 1, apply: (b) => (b.pierce = true) },
  { id: 'shield', name: '泡泡护盾', desc: '每关抵挡一次伤害', icon: 'iceball', rarity: 2, max: 2, apply: (b) => b.shield++ },
  { id: 'heart', name: '生命蘑菇', desc: '生命上限 +1 并回满', icon: 'mushroom', rarity: 2, max: 3, apply: (_b, c) => { c.maxHearts++; c.hearts = c.maxHearts; } },
  { id: 'heal', name: '急救包', desc: '恢复 2 点生命', icon: 'heart', rarity: 1, max: 99, apply: (_b, c) => (c.hearts = Math.min(c.maxHearts, c.hearts + 2)) },
  { id: 'coin2', name: '招财猫', desc: '金币收益翻倍', icon: 'icon_coin', rarity: 3, max: 1, apply: (b) => (b.coinMul = 2) },
  { id: 'lucky', name: '幸运方块', desc: '问号砖有几率掉落道具', icon: 't_grass_q0', rarity: 1, max: 1, apply: (b) => (b.lucky = true) },
  { id: 'star', name: '星之加护', desc: '无敌星持续时间 +50%', icon: 'star', rarity: 1, max: 2, apply: (b) => (b.starMul += 0.5) },
  { id: 'revive', name: '复活币', desc: '生命耗尽时满血复活一次', icon: 'starcoin', rarity: 3, max: 1, apply: (b) => b.revive++ },
];

export function rollCards(b: Buffs, c: BuffCtx, rnd: () => number, n = 3): BuffDef[] {
  const pool = BUFF_DEFS.filter((d) => (b.taken[d.id] ?? 0) < d.max && !(d.id === 'heal' && c.hearts >= c.maxHearts) && !(['fire', 'ice', 'prop'].includes(d.id) && b.startPower));
  const out: BuffDef[] = [];
  while (out.length < n && pool.length) {
    let total = 0;
    for (const d of pool) total += d.rarity === 3 ? 1 : d.rarity === 2 ? 3 : 5;
    let r = rnd() * total;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].rarity === 3 ? 1 : pool[i].rarity === 2 ? 3 : 5;
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

export function takeBuff(b: Buffs, c: BuffCtx, d: BuffDef) {
  d.apply(b, c);
  b.taken[d.id] = (b.taken[d.id] ?? 0) + 1;
}

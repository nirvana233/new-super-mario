import { store, todayKey, dayDiff, type MissionState } from '../engine/storage.ts';
import { Rng, hashString } from '../engine/rng.ts';

export interface SkinDef {
  id: string;
  name: string;
  price: number;
  cond?: { type: 'stars' | 'boss' | 'streak' | 'endless'; n: number; text: string };
}

export const SKINS: SkinDef[] = [
  { id: 'classic', name: '经典红帽', price: 0 },
  { id: 'green', name: '绿衣兄弟', price: 800 },
  { id: 'fireWhite', name: '火焰白', price: 1200 },
  { id: 'iceBlue', name: '冰晶蓝', price: 1200 },
  { id: 'pink', name: '樱花粉', price: 1800 },
  { id: 'purple', name: '紫晶骑士', price: 2500 },
  { id: 'ninja', name: '暗夜忍者', price: 3500 },
  { id: 'gold', name: '黄金传说', price: 0, cond: { type: 'stars', n: 45, text: '收集 45 颗星币' } },
  { id: 'gb', name: '掌机怀旧', price: 0, cond: { type: 'streak', n: 7, text: '每日挑战连续 7 天' } },
  { id: 'shadow', name: '暗影战士', price: 0, cond: { type: 'boss', n: 1, text: '击败最终 Boss 酷霸王' } },
  { id: 'rainbow', name: '彩虹超星', price: 0, cond: { type: 'endless', n: 15, text: '无尽冲刺到达第 15 关' } },
];

export function skinUnlockable(s: SkinDef): boolean {
  const c = s.cond;
  if (!c) return true;
  const d = store.data;
  if (c.type === 'stars') return store.totalStars() >= c.n;
  if (c.type === 'boss') return !!d.levels['5-4']?.clear;
  if (c.type === 'streak') return d.challenge.streak >= c.n || store.getStat('bestStreak') >= c.n;
  return d.endless.bestStage >= c.n;
}

interface MissionDef {
  id: string;
  text: string;
  stat: string;
  n: number[];
  reward: number[];
}

const MISSIONS: MissionDef[] = [
  { id: 'stomps', text: '踩扁 {n} 个敌人', stat: 'stomps', n: [15, 25, 40], reward: [100, 150, 220] },
  { id: 'coins', text: '收集 {n} 枚金币', stat: 'coins', n: [80, 150, 250], reward: [100, 150, 220] },
  { id: 'dashes', text: '冲刺 {n} 次', stat: 'dashes', n: [30, 60], reward: [100, 160] },
  { id: 'pounds', text: '地面重击 {n} 次', stat: 'pounds', n: [5, 12], reward: [100, 160] },
  { id: 'walljumps', text: '蹬墙跳 {n} 次', stat: 'walljumps', n: [8, 20], reward: [100, 160] },
  { id: 'clears', text: '通关 {n} 个冒险关卡', stat: 'clears', n: [1, 2, 3], reward: [120, 180, 250] },
  { id: 'starcoins', text: '获得 {n} 颗星币', stat: 'starcoins', n: [2, 4], reward: [150, 220] },
  { id: 'endless', text: '无尽冲刺累计通过 {n} 关', stat: 'endlessStages', n: [2, 4, 6], reward: [120, 180, 260] },
  { id: 'daily', text: '完成今日每日挑战', stat: 'dailyClears', n: [1], reward: [200] },
  { id: 'dashkills', text: '用冲刺撞飞 {n} 个敌人', stat: 'dashkills', n: [5, 12], reward: [120, 180] },
  { id: 'powerups', text: '吃到 {n} 个变身道具', stat: 'powerups', n: [3, 6], reward: [100, 160] },
  { id: 'bricks', text: '打碎 {n} 块砖', stat: 'bricks', n: [15, 30], reward: [100, 150] },
];

export function refreshDaily() {
  const d = store.data;
  const t = todayKey();
  if (d.lastDate !== t) {
    d.daysPlayed++;
    d.lastDate = t;
  }
  if (d.daily.date === t && d.daily.missions.length) return;
  const rng = new Rng(hashString('m' + t));
  const pool = rng.shuffle([...MISSIONS]);
  const ms: MissionState[] = [];
  for (const m of pool) {
    if (ms.length >= 3) break;
    if (ms.some((x) => x.stat === m.stat)) continue;
    const lv = rng.int(0, m.n.length - 1);
    ms.push({ id: m.id, text: m.text.replace('{n}', String(m.n[lv])), stat: m.stat, target: m.n[lv], base: store.getStat(m.stat), reward: m.reward[lv], claimed: false });
  }
  d.daily = { date: t, missions: ms, bonusClaimed: false };
  store.save();
}

export function missionProgress(m: MissionState) {
  return Math.min(m.target, Math.max(0, store.getStat(m.stat) - m.base));
}

export const SIGN_REWARDS = [100, 150, 200, 250, 300, 400, 800];

export function canSign() {
  return store.data.sign.last !== todayKey();
}

export function doSign(): number {
  const s = store.data.sign;
  if (!canSign()) return 0;
  const r = SIGN_REWARDS[s.day % 7];
  s.day++;
  s.last = todayKey();
  store.data.coins += r;
  store.save();
  return r;
}

export interface AchDef {
  id: string;
  name: string;
  desc: string;
  reward: number;
  prog: () => [number, number];
}

const stat = (k: string, n: number) => (): [number, number] => [Math.min(n, store.getStat(k)), n];
const lvl = (id: string) => (): [number, number] => [store.data.levels[id]?.clear ? 1 : 0, 1];

export const ACHS: AchDef[] = [
  { id: 'c11', name: '初出茅庐', desc: '通关 1-1', reward: 100, prog: lvl('1-1') },
  { id: 'w1', name: '平原英雄', desc: '击败栗子大王，通关世界 1', reward: 300, prog: lvl('1-4') },
  { id: 'w2', name: '洞窟探险家', desc: '击败锤子兄弟王，通关世界 2', reward: 400, prog: lvl('2-4') },
  { id: 'w3', name: '云端行者', desc: '击败拉奇大王，通关世界 3', reward: 500, prog: lvl('3-4') },
  { id: 'w4', name: '雪山征服者', desc: '击败冰霜龟王，通关世界 4', reward: 600, prog: lvl('4-4') },
  { id: 'w5', name: '终极英雄', desc: '击败酷霸王，拯救王国', reward: 1500, prog: lvl('5-4') },
  { id: 'st100', name: '踩踏达人', desc: '累计踩扁 100 个敌人', reward: 200, prog: stat('stomps', 100) },
  { id: 'st1000', name: '踩踏之王', desc: '累计踩扁 1000 个敌人', reward: 800, prog: stat('stomps', 1000) },
  { id: 'd500', name: '冲刺大师', desc: '累计冲刺 500 次', reward: 300, prog: stat('dashes', 500) },
  { id: 'wj200', name: '飞檐走壁', desc: '累计蹬墙跳 200 次', reward: 300, prog: stat('walljumps', 200) },
  { id: 'gp100', name: '震天撼地', desc: '累计地面重击 100 次', reward: 300, prog: stat('pounds', 100) },
  { id: 'cb5', name: '连踩高手', desc: '一次达成 5 连踩', reward: 200, prog: stat('maxCombo', 5) },
  { id: 'cb8', name: '连踩传说', desc: '一次达成 8 连踩', reward: 500, prog: stat('maxCombo', 8) },
  { id: 'co1k', name: '小有积蓄', desc: '累计收集 1000 枚金币', reward: 200, prog: stat('coins', 1000) },
  { id: 'co10k', name: '金币富翁', desc: '累计收集 10000 枚金币', reward: 1000, prog: stat('coins', 10000) },
  { id: 'sc30', name: '星光收集者', desc: '收集 30 颗星币', reward: 400, prog: () => [Math.min(30, store.totalStars()), 30] },
  { id: 'sc60', name: '满天繁星', desc: '收集全部 60 颗星币', reward: 2000, prog: () => [Math.min(60, store.totalStars()), 60] },
  { id: 'nohit', name: '毫发无伤', desc: '无伤通关任意冒险关卡', reward: 200, prog: stat('nohit', 1) },
  { id: 'md10', name: '速通选手', desc: '10 个关卡达成目标时间', reward: 500, prog: () => [Math.min(10, Object.values(store.data.levels).filter((l) => l.medal).length), 10] },
  { id: 'e5', name: '无尽探险者', desc: '无尽冲刺到达第 5 关', reward: 300, prog: () => [Math.min(5, store.data.endless.bestStage), 5] },
  { id: 'e15', name: '无尽传说', desc: '无尽冲刺到达第 15 关', reward: 1000, prog: () => [Math.min(15, store.data.endless.bestStage), 15] },
  { id: 'sk3', name: '每日打卡', desc: '每日挑战连续 3 天', reward: 300, prog: () => [Math.min(3, Math.max(store.data.challenge.streak, store.getStat('bestStreak'))), 3] },
  { id: 'sk7', name: '坚持不懈', desc: '每日挑战连续 7 天', reward: 800, prog: () => [Math.min(7, Math.max(store.data.challenge.streak, store.getStat('bestStreak'))), 7] },
  { id: 'flag', name: '登峰造极', desc: '抓住终点旗杆的最顶端', reward: 200, prog: stat('flagTop', 1) },
  { id: 'fz20', name: '冰封万物', desc: '冻住 20 个敌人', reward: 300, prog: stat('freezes', 20) },
  { id: 'dk50', name: '横冲直撞', desc: '用冲刺撞飞 50 个敌人', reward: 300, prog: stat('dashkills', 50) },
];

export function checkAchievements(): AchDef[] {
  const out: AchDef[] = [];
  for (const a of ACHS) {
    if (store.data.ach[a.id]) continue;
    const [c, n] = a.prog();
    if (c >= n) {
      store.data.ach[a.id] = 1;
      out.push(a);
    }
  }
  if (out.length) store.save();
  return out;
}

export function achClaimableCount(): number {
  return ACHS.filter((a) => store.data.ach[a.id] === 1).length;
}

export function missionClaimableCount(): number {
  let n = 0;
  for (const m of store.data.daily.missions) if (!m.claimed && missionProgress(m) >= m.target) n++;
  if (canSign()) n++;
  return n;
}

export function updateStreakOnDaily(): number {
  const c = store.data.challenge;
  const t = todayKey();
  if (c.lastDone === t) return c.streak;
  c.streak = c.lastDone && dayDiff(c.lastDone, t) === 1 ? c.streak + 1 : 1;
  c.lastDone = t;
  if (c.streak > store.getStat('bestStreak')) store.data.stats.bestStreak = c.streak;
  return c.streak;
}

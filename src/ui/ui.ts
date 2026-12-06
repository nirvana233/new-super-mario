import { GAME_SUBTITLE, GAME_TITLE, GAME_VERSION } from '../config.ts';
import { audio, sfx } from '../engine/audio.ts';
import { store, todayKey } from '../engine/storage.ts';
import { heroPreview, spriteDataURL } from '../gfx/atlas.ts';
import { WORLDS } from '../content/levels.ts';
import { fmtTime } from '../game/hud.ts';
import { BUFF_DEFS, type BuffDef, type Buffs } from '../game/buffs.ts';
import { isUnlocked, levelById, type ResultInfo } from '../game/sessions.ts';
import { ACHS, SIGN_REWARDS, SKINS, achClaimableCount, canSign, doSign, missionClaimableCount, missionProgress, skinUnlockable } from './meta.ts';

export interface AppApi {
  startCampaign(id: string): void;
  startEndless(): void;
  startDaily(): void;
  pause(): void;
  showTips(): void;
  resume(): void;
  restart(): void;
  quit(): void;
  setSkin(id: string): void;
  applySettings(): void;
  isTouch(): boolean;
  releaseInput(): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const backBtn = (act: string) => `<button class="btn back" data-a="${act}" aria-label="返回" title="返回"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
const THEME_CLASS: Record<string, string> = { grass: 't-grass', cave: 't-cave', sky: 't-sky', snow: 't-snow', castle: 't-castle' };

export class UI {
  root: HTMLElement;
  hud: HTMLElement;
  toastEl: HTMLElement;
  app: AppApi;
  cur = '';
  img: Record<string, string> = {};
  backAct = '';
  private hintQ: { text: string; onShow?: () => void }[] = [];
  private hintBusy = false;
  private hintGen = 0;
  private hintHold = false;
  private cardCb: ((d: BuffDef) => void) | null = null;
  private cardList: BuffDef[] = [];
  private worldSel = 0;
  private resetArmed = false;

  constructor(app: AppApi) {
    this.app = app;
    this.root = document.getElementById('ui')!;
    this.hud = document.getElementById('hud')!;
    this.toastEl = document.getElementById('toast')!;
    this.root.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
      if (!t || t.classList.contains('disabled')) return;
      this.act(t.dataset.a!, t.dataset.v ?? '');
    });
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.set) this.setting(t.dataset.set, t.type === 'checkbox' ? (t.checked ? 1 : 0) : parseFloat(t.value));
    });
    this.hud.innerHTML = `<div class="hudbtn infobtn" data-hud="tips">?</div><div class="hudbtn pausebtn" data-hud="pause"><i></i><i></i></div>`;
    this.hud.querySelectorAll<HTMLElement>('[data-hud]').forEach((b) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.act(b.dataset.hud!, '');
    }));
    window.addEventListener('keydown', (e) => this.key(e));
  }

  buildImages() {
    const names = ['coin', 'starcoin', 'icon_star', 'mushroom', 'flower_fire', 'star', 'goomba', 'crystal', 'heart', 'bullet', 'koopa1', 'propshroom', 'flower_ice', 'boo1', 'hammerbro1', 'lakitu', 'bowser1', 'shell_ice'];
    for (const n of names) this.img[n] = spriteDataURL(n, 3);
    for (const d of BUFF_DEFS) if (!this.img[d.icon]) this.img[d.icon] = spriteDataURL(d.icon, 3);
    for (const s of SKINS) this.img['skin_' + s.id] = heroPreview(s.id, 3);
  }

  refreshSkinImg(id: string) {
    this.img['skin_' + id] = heroPreview(id, 3);
  }

  private icon(name: string, cls = 'ic') {
    return `<img class="${cls}" src="${this.img[name] ?? ''}" alt="">`;
  }

  private set(html: string, name: string, back = '') {
    this.cur = name;
    this.backAct = back;
    this.root.innerHTML = html;
    this.root.style.display = html ? 'block' : 'none';
    const f = this.root.querySelector('.btn:not(.disabled)') as HTMLElement | null;
    if (f && !this.app.isTouch()) f.focus({ preventScroll: true });
  }

  hide() {
    this.set('', '');
  }

  setHud(on: boolean) {
    this.hud.style.display = on ? 'block' : 'none';
  }

  layoutHud(x: number, y: number, w: number) {
    this.hud.querySelectorAll<HTMLElement>('.hudbtn').forEach((b, i, all) => {
      b.style.left = `${x + w - 46 * (all.length - i)}px`;
      b.style.top = `${y + 6}px`;
    });
  }

  private topbar() {
    return `<div class="topbar"><span class="chip">${this.icon('coin', 'ic s')}<b>${store.data.coins}</b></span><span class="chip">${this.icon('starcoin', 'ic s')}<b>${store.totalStars()}</b><small>/60</small></span></div>`;
  }

  menu() {
    audio.playMusic('title');
    const d = store.data;
    const badge = missionClaimableCount();
    const achBadge = achClaimableCount();
    const c = d.challenge;
    const dailyDone = c.date === todayKey() && c.best !== null;
    this.set(`<div class="screen menu">
      ${this.topbar()}
      <div class="logo"><div class="l1">新版超级马里奥</div><div class="l2">${GAME_SUBTITLE}</div><div class="l3">${GAME_TITLE.toUpperCase()}</div></div>
      <div class="mainbtns">
        <button class="btn big red" data-a="worlds">${this.icon('mushroom')}冒险模式<small>5 大世界 · 20 关 · 5 位 Boss</small></button>
        <button class="btn big blue" data-a="endless">${this.icon('crystal')}无尽冲刺<small>肉鸽能力卡 · 最高 ${d.endless.bestStage ? '第 ' + d.endless.bestStage + ' 关' : '未挑战'}</small></button>
        <button class="btn big green" data-a="daily">${this.icon('star')}每日挑战<small>${dailyDone ? '今日最佳 ' + fmtTime(c.best!) : '今日新关卡 · 奖励 300+ 金币'}${c.streak ? ' · 连续 ' + c.streak + ' 天' : ''}</small></button>
      </div>
      <div class="subbtns">
        <button class="btn sm yellow" data-a="shop">衣橱</button>
        <button class="btn sm yellow" data-a="missions">任务${badge ? `<i class="dot">${badge}</i>` : ''}</button>
        <button class="btn sm yellow" data-a="ach">成就${achBadge ? `<i class="dot">${achBadge}</i>` : ''}</button>
        <button class="btn sm yellow" data-a="settings">设置</button>
      </div>
      <div class="ver">v${GAME_VERSION}</div>
    </div>`, 'menu');
  }

  welcome() {
    this.set(`<div class="screen dim"><div class="panel pop welcome">
      <h2>欢迎来到 ${esc(GAME_TITLE)}</h2>
      <div class="hero-row">${this.icon('skin_classic', 'ic xl')}${this.icon('goomba', 'ic l')}${this.icon('crystal', 'ic l')}${this.icon('bowser1', 'ic l')}</div>
      <ul class="feat"><li><b>冲刺</b>：方向键 + 冲刺，地面空中都能冲，撞碎砖块、撞飞敌人</li><li><b>蹬墙跳</b>：贴墙按跳，飞檐走壁</li><li><b>地面重击</b>：空中 ↓ + 冲刺，震碎一切</li><li><b>无尽冲刺</b>：每关挑选能力卡，打造你的最强流派</li></ul>
      <button class="btn big red" data-a="first">开始冒险！</button>
    </div></div>`, 'welcome', 'menu');
  }

  worlds(sel = -1) {
    if (sel >= 0) this.worldSel = sel;
    else {
      let last = 0;
      WORLDS.forEach((w, i) => {
        if (w.levels.some((id) => isUnlocked(id))) last = i;
      });
      this.worldSel = last;
    }
    const w = WORLDS[this.worldSel];
    const tabs = WORLDS.map((x, i) => {
      const open = isUnlocked(x.levels[0]);
      return `<button class="tab ${i === this.worldSel ? 'on' : ''} ${open ? '' : 'locked'}" data-a="wsel" data-v="${i}">${i + 1}</button>`;
    }).join('');
    const lv = w.levels.map((id) => {
      const def = levelById(id);
      const rec = store.data.levels[id];
      const open = isUnlocked(id);
      const stars = [0, 1, 2].map((i) => `<i class="st ${rec?.stars[i] ? 'on' : ''}"></i>`).join('');
      const boss = !!def?.boss;
      return `<button class="lv ${open ? '' : 'locked'} ${rec?.clear ? 'clear' : ''} ${boss ? 'boss' : ''}" data-a="${open ? 'play' : 'locked'}" data-v="${id}">
        <span class="num">${id}</span><span class="nm">${esc(def?.name ?? '')}</span>
        <span class="stars">${stars}</span>
        <span class="meta">${rec?.best != null ? fmtTime(rec.best) : open ? (boss ? 'BOSS' : '新关卡') : '未解锁'}${rec?.medal ? ' <em class="medal">速通</em>' : ''}</span>
      </button>`;
    }).join('');
    const got = w.levels.reduce((n, id) => n + (store.data.levels[id]?.stars.filter(Boolean).length ?? 0), 0);
    this.set(`<div class="screen dim ${THEME_CLASS[w.theme]}">
      ${this.topbar()}
      <div class="panel wide">
        <div class="ph">${backBtn('menu')}<h2>世界 ${w.id} · ${esc(w.name)}</h2><span class="cnt">${this.icon('starcoin', 'ic s')}${got}/${w.levels.length * 3}</span></div>
        <div class="tabs">${tabs}</div>
        <div class="lvgrid">${lv}</div>
      </div></div>`, 'worlds', 'menu');
  }

  pause() {
    this.set(`<div class="screen dim"><div class="panel pop narrow">
      <h2>暂停</h2>
      <button class="btn red" data-a="resume">继续游戏</button>
      <button class="btn blue" data-a="restart">重新开始</button>
      <button class="btn yellow" data-a="settings2">设置</button>
      <button class="btn gray" data-a="quit">退出到主菜单</button>
    </div></div>`, 'pause', 'resume');
  }

  tips(heading: string, title: string, sections: { title?: string; items: string[] }[]) {
    const body = sections.map((sec) => {
      const tag = sec.title ? 'ul' : 'ol';
      return `${sec.title ? `<h4>${esc(sec.title)}</h4>` : ''}<${tag} class="feat">${sec.items.map((t) => `<li>${esc(t)}</li>`).join('')}</${tag}>`;
    }).join('');
    this.set(`<div class="screen dim"><div class="panel pop narrow tips">
      <h2>${esc(heading)}</h2><h3>${esc(title)}</h3>
      <div class="scroll">${body}</div>
      <button class="btn red" data-a="resume">继续游戏</button>
    </div></div>`, 'tips', 'resume');
  }

  result(r: ResultInfo) {
    let body = '';
    let btns = '';
    if (r.kind === 'campaign') {
      const stars = (r.stars ?? []).map((s, i) => `<span class="bigstar ${s ? 'on' : ''} ${r.newStars?.[i] ? 'new' : ''}">${this.icon('starcoin', 'ic l')}${r.newStars?.[i] ? '<b>NEW</b>' : ''}</span>`).join('');
      body = `<div class="stars3">${stars}</div>
        <div class="rows">
          <div><span>用时</span><b>${fmtTime(r.time)}${r.newBest ? ' <em class="new">新纪录</em>' : ''}</b></div>
          <div><span>目标时间</span><b>${fmtTime(r.par ?? 0)} ${r.medal ? '<em class="medal">速通达成</em>' : ''}</b></div>
          <div><span>金币</span><b>+${r.coins}</b></div>
          <div><span>得分</span><b>${r.score}</b></div>
          <div><span>失误</span><b>${r.deaths} 次${r.noHit ? ' <em class="medal">无伤</em>' : ''}</b></div>
        </div>`;
      btns = `${r.next ? `<button class="btn big red" data-a="play" data-v="${r.next}">下一关</button>` : `<button class="btn big red" data-a="ending">观看结局</button>`}
        <div class="row2"><button class="btn blue" data-a="play" data-v="${r.levelId}">再玩一次</button><button class="btn gray" data-a="worlds">选择关卡</button></div>`;
    } else if (r.kind === 'endless') {
      body = `<div class="rows big">
          <div><span>到达关卡</span><b>第 ${r.stage} 关</b></div>
          <div><span>总得分</span><b>${r.score}${r.newBest ? ' <em class="new">新纪录</em>' : ''}</b></div>
          <div><span>历史最高</span><b>${r.best}</b></div>
          <div><span>获得金币</span><b>+${r.coins}</b></div>
        </div>`;
      btns = `<button class="btn big red" data-a="endless">再来一局</button><div class="row2"><button class="btn green" data-a="share" data-v="endless|${r.stage}|${r.score}">分享战绩</button><button class="btn gray" data-a="menu">主菜单</button></div>`;
    } else {
      body = r.fail
        ? `<p class="sub">生命耗尽，再试一次吧！每日挑战可无限重试。</p><div class="rows"><div><span>今日最佳</span><b>${r.best != null ? fmtTime(r.best) : '—'}</b></div></div>`
        : `<div class="rows big">
          <div><span>用时</span><b>${fmtTime(r.time)}${r.newBest ? ' <em class="new">新纪录</em>' : ''}</b></div>
          <div><span>今日最佳</span><b>${fmtTime(r.best ?? r.time)}</b></div>
          <div><span>连续挑战</span><b>${r.streak ?? 0} 天</b></div>
          <div><span>奖励</span><b>+${(r.reward ?? 0) + r.coins} 金币</b></div>
        </div>`;
      btns = `<button class="btn big red" data-a="daily">再次挑战</button><div class="row2">${r.fail ? '' : `<button class="btn green" data-a="share" data-v="daily|${r.time.toFixed(2)}|${r.streak ?? 0}">分享战绩</button>`}<button class="btn gray" data-a="menu">主菜单</button></div>`;
    }
    const title = r.fail ? (r.kind === 'endless' ? '冒险结束' : '挑战失败') : r.kind === 'campaign' ? '关卡完成！' : '挑战成功！';
    this.set(`<div class="screen dim"><div class="panel pop result">
      <div class="rt ${r.fail ? 'fail' : ''}">${title}</div><h3>${esc(r.title)}</h3>${body}<div class="btns">${btns}</div>
    </div></div>`, 'result', 'menu');
  }

  cards(list: BuffDef[], buffs: Buffs, cb: (d: BuffDef) => void) {
    this.cardCb = cb;
    this.cardList = list;
    const owned = Object.entries(buffs.taken).map(([id, n]) => {
      const d = BUFF_DEFS.find((b) => b.id === id);
      return d ? `<span class="own">${this.icon(d.icon, 'ic s')}${n > 1 ? '×' + n : ''}</span>` : '';
    }).join('');
    const cards = list.map((d, i) => `<button class="card r${d.rarity}" data-a="card" data-v="${i}">
      <span class="rar">${['', '普通', '稀有', '传说'][d.rarity]}</span>${this.icon(d.icon, 'ic xl')}<b>${esc(d.name)}</b><small>${esc(d.desc)}</small></button>`).join('');
    this.set(`<div class="screen dim"><div class="cardwrap pop">
      <h2>选择一张能力卡</h2><div class="cards">${cards}</div>
      ${owned ? `<div class="owned">已拥有：${owned}</div>` : ''}
    </div></div>`, 'cards');
  }

  shop() {
    const d = store.data;
    const items = SKINS.map((s) => {
      const owned = d.skins.includes(s.id);
      const eq = d.skin === s.id;
      let btn: string;
      if (eq) btn = `<button class="btn xs gray disabled">已装备</button>`;
      else if (owned) btn = `<button class="btn xs green" data-a="equip" data-v="${s.id}">装备</button>`;
      else if (s.cond) btn = skinUnlockable(s) ? `<button class="btn xs yellow" data-a="unlock" data-v="${s.id}">领取</button>` : `<button class="btn xs gray disabled">${esc(s.cond.text)}</button>`;
      else btn = `<button class="btn xs ${d.coins >= s.price ? 'yellow' : 'gray disabled'}" data-a="buy" data-v="${s.id}">${this.icon('coin', 'ic s')}${s.price}</button>`;
      return `<div class="skin ${eq ? 'eq' : ''}"><img class="ic pv" src="${this.img['skin_' + s.id]}" alt=""><b>${esc(s.name)}</b>${btn}</div>`;
    }).join('');
    this.set(`<div class="screen dim">${this.topbar()}<div class="panel wide">
      <div class="ph">${backBtn('menu')}<h2>衣橱</h2><span></span></div>
      <div class="skins scroll">${items}</div></div></div>`, 'shop', 'menu');
  }

  missions() {
    const d = store.data;
    const day = d.sign.day % 7;
    const signed = !canSign();
    const sign = SIGN_REWARDS.map((r, i) => {
      const done = i < day;
      const today = i === day && !signed;
      return `<div class="sday ${done ? 'done' : ''} ${today ? 'today' : ''} ${i === 6 ? 'big' : ''}">第${i + 1}天${this.icon('coin', 'ic s')}<b>${r}</b>${done ? '<i>✓</i>' : ''}</div>`;
    }).join('');
    const ms = d.daily.missions.map((m, i) => {
      const p = missionProgress(m);
      const ok = p >= m.target;
      return `<div class="mis"><div class="mt"><b>${esc(m.text)}</b><span>${p}/${m.target}</span></div><div class="bar"><i style="width:${(p / m.target) * 100}%"></i></div>
        ${m.claimed ? '<button class="btn xs gray disabled">已领取</button>' : `<button class="btn xs ${ok ? 'yellow' : 'gray disabled'}" data-a="claimM" data-v="${i}">${this.icon('coin', 'ic s')}${m.reward}</button>`}</div>`;
    }).join('');
    const allDone = d.daily.missions.length > 0 && d.daily.missions.every((m) => m.claimed);
    this.set(`<div class="screen dim">${this.topbar()}<div class="panel wide">
      <div class="ph">${backBtn('menu')}<h2>每日任务</h2><span></span></div>
      <div class="scroll">
        <h4>七日签到</h4><div class="signrow">${sign}</div>
        <button class="btn ${signed ? 'gray disabled' : 'red'}" data-a="sign">${signed ? '今日已签到，明天再来' : '签到领取 ' + SIGN_REWARDS[day] + ' 金币'}</button>
        <h4>今日任务 <small>每天 0 点刷新</small></h4>${ms}
        <div class="mis bonus"><div class="mt"><b>完成全部任务</b><span>额外奖励</span></div>
        ${d.daily.bonusClaimed ? '<button class="btn xs gray disabled">已领取</button>' : `<button class="btn xs ${allDone ? 'yellow' : 'gray disabled'}" data-a="claimB">${this.icon('coin', 'ic s')}300</button>`}</div>
      </div></div></div>`, 'missions', 'menu');
  }

  ach() {
    const list = ACHS.map((a) => {
      const [c, n] = a.prog();
      const st = store.data.ach[a.id] ?? 0;
      return `<div class="mis ${st === 2 ? 'got' : ''}"><div class="mt"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div><div class="bar"><i style="width:${(c / n) * 100}%"></i></div>
        ${st === 2 ? '<button class="btn xs gray disabled">已领取</button>' : st === 1 ? `<button class="btn xs yellow" data-a="claimA" data-v="${a.id}">${this.icon('coin', 'ic s')}${a.reward}</button>` : `<button class="btn xs gray disabled">${c}/${n}</button>`}</div>`;
    }).join('');
    const done = ACHS.filter((a) => (store.data.ach[a.id] ?? 0) > 0).length;
    this.set(`<div class="screen dim">${this.topbar()}<div class="panel wide">
      <div class="ph">${backBtn('menu')}<h2>成就 ${done}/${ACHS.length}</h2><span></span></div>
      <div class="scroll">${list}</div></div></div>`, 'ach', 'menu');
  }

  settings(fromPause = false) {
    const s = store.data.settings;
    const sl = (k: string, label: string, v: number, min: number, max: number, step: number) => `<label class="set"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${k}"></label>`;
    const tg = (k: string, label: string, v: boolean) => `<label class="set tg"><span>${label}</span><input type="checkbox" ${v ? 'checked' : ''} data-set="${k}"><i></i></label>`;
    this.set(`<div class="screen dim"><div class="panel pop narrow settings">
      <div class="ph">${backBtn(fromPause ? 'pausemenu' : 'menu')}<h2>设置</h2><span></span></div>
      <div class="scroll">
      ${sl('music', '音乐音量', s.music, 0, 1, 0.05)}${sl('sfx', '音效音量', s.sfx, 0, 1, 0.05)}
      ${sl('ctrlScale', '按键大小', s.ctrlScale, 0.7, 1.4, 0.05)}${sl('ctrlAlpha', '按键透明度', s.ctrlAlpha, 0.2, 1, 0.05)}
      ${tg('shake', '屏幕震动', s.shake)}${tg('vibrate', '手机振动', s.vibrate)}${tg('showFps', '显示帧率', s.showFps)}
      <button class="btn blue" data-a="help" data-v="${fromPause ? 1 : 0}">操作说明</button>
      ${fromPause ? '' : `<button class="btn gray" data-a="reset">${this.resetArmed ? '再点一次确认清空存档' : '重置存档'}</button>`}
      </div></div></div>`, 'settings', fromPause ? 'pausemenu' : 'menu');
  }

  help(fromPause = false) {
    this.set(`<div class="screen dim"><div class="panel pop narrow help">
      <div class="ph">${backBtn(fromPause ? 'settings2' : 'settings')}<h2>操作说明</h2><span></span></div>
      <div class="scroll">
      <table><tr><th></th><th>手机</th><th>键盘</th><th>手柄</th></tr>
      <tr><td>移动</td><td>左侧摇杆</td><td>← → / A D</td><td>摇杆 / 十字键</td></tr>
      <tr><td>跳跃</td><td>【跳】</td><td>空格 / Z / K</td><td>A</td></tr>
      <tr><td>冲刺</td><td>【冲】</td><td>X / J / M / Shift</td><td>B / X / RB</td></tr>
      <tr><td>技能</td><td>【技】</td><td>C / L</td><td>Y / LB</td></tr>
      <tr><td>暂停</td><td>右上角</td><td>Esc / P</td><td>Start</td></tr></table>
      <ul class="feat">
        <li>按住跳跃跳得更高；持续奔跑会加速，助跑能跳得更远。</li>
        <li><b>冲刺</b>可配合方向键朝上、下斜、左右等方向冲刺（空中正下方为地面重击），空中仅一次，落地或碰到水晶恢复；冲刺能撞碎砖块与裂纹砖、撞飞普通敌人。冲刺中按跳＝冲刺跳，飞得更远！</li>
        <li><b>蹬墙跳</b>：空中贴墙会慢慢滑落，此时按跳向反方向弹出。</li>
        <li><b>地面重击</b>：空中按 ↓ + 冲刺，可砸碎脚下的砖块、触发开关并震晕周围敌人。</li>
        <li>站在可进入的水管上按 ↓ 进入；站在单向平台上按 ↓ + 跳 可落下。</li>
        <li>火焰花/冰冻花：按技能键发射；螺旋桨：按技能键旋转升空，按住跳或技能缓慢滑翔。</li>
      </ul></div></div></div>`, 'help', fromPause ? 'settings2' : 'settings');
  }

  ending() {
    audio.playMusic('ending');
    this.set(`<div class="screen dim t-castle"><div class="panel pop ending">
      <div class="rt">恭喜通关！</div>
      <p>酷霸王被击败了，蘑菇王国重获和平！<br>但冒险还没有结束——</p>
      <ul class="feat"><li>收集 45 颗星币解锁「黄金传说」皮肤，集齐 60 颗达成「满天繁星」</li><li>挑战无尽冲刺，冲击更高关卡与分数</li><li>每天回来挑战新的每日关卡</li></ul>
      <p class="sub">总星币 ${store.totalStars()} / 60</p>
      <button class="btn big red" data-a="menu">返回主菜单</button></div></div>`, 'ending', 'menu');
  }

  toast(text: string, ms = 1800) {
    const el = document.createElement('div');
    el.className = 'toastmsg';
    el.textContent = text;
    this.toastEl.appendChild(el);
    setTimeout(() => el.classList.add('out'), ms);
    setTimeout(() => el.remove(), ms + 400);
  }

  hint(text: string, onShow?: () => void) {
    this.hintQ.push({ text, onShow });
    if (!this.hintBusy) this.nextHint();
  }

  holdHints(on: boolean) {
    this.hintHold = on;
    this.toastEl.classList.toggle('hold', on);
    if (!on && !this.hintBusy) this.nextHint();
  }

  clearHints() {
    this.hintGen++;
    this.hintQ = [];
    this.hintHold = false;
    this.toastEl.classList.remove('hold');
    this.toastEl.querySelectorAll('.hint').forEach((e) => e.remove());
    this.hintBusy = false;
  }

  private nextHint() {
    const h = this.hintHold ? undefined : this.hintQ.shift();
    if (!h) {
      this.hintBusy = false;
      return;
    }
    this.hintBusy = true;
    h.onShow?.();
    const gen = this.hintGen;
    const el = document.createElement('div');
    el.className = 'hint';
    el.textContent = h.text;
    this.toastEl.appendChild(el);
    setTimeout(() => el.classList.add('out'), 3600);
    setTimeout(() => {
      el.remove();
      if (gen === this.hintGen) this.nextHint();
    }, 4000);
  }

  banner(text: string, sub = '') {
    const el = document.createElement('div');
    el.className = 'banner';
    el.innerHTML = `${sub ? `<small>${esc(sub)}</small>` : ''}<b>${esc(text)}</b>`;
    this.toastEl.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2000);
    setTimeout(() => el.remove(), 2500);
  }

  titleCard(a: string, b: string) {
    this.toastEl.querySelectorAll('.titlecard').forEach((e) => e.remove());
    const el = document.createElement('div');
    el.className = 'titlecard';
    el.innerHTML = `<b>${esc(a)}</b><span>${esc(b)}</span>`;
    this.toastEl.appendChild(el);
    setTimeout(() => el.classList.add('out'), 1700);
    setTimeout(() => el.remove(), 2200);
  }

  achToast(names: string[]) {
    for (const n of names) this.toast(`成就达成：${n}`, 2600);
  }

  private setting(k: string, v: number) {
    const s = store.data.settings as unknown as Record<string, number | boolean>;
    s[k] = typeof s[k] === 'boolean' ? v === 1 : v;
    store.save();
    this.app.applySettings();
  }

  private async share(v: string) {
    const [kind, a, b] = v.split('|');
    const text = kind === 'endless' ? `我在《${GAME_TITLE}》无尽冲刺中冲到了第 ${a} 关，得分 ${b}！你能超过我吗？` : `我用 ${a} 秒通关了《${GAME_TITLE}》今日挑战（连续 ${b} 天）！同一关卡，来比比谁更快？`;
    const url = location.href.split('#')[0];
    try {
      if (navigator.share) {
        await navigator.share({ title: GAME_TITLE, text, url });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      this.toast('分享文案已复制，快去发给好友吧！');
    } catch {
      this.toast(text, 4000);
    }
  }

  act(a: string, v: string) {
    sfx(a === 'menu' || a === 'quit' ? 'back' : 'confirm');
    const d = store.data;
    switch (a) {
      case 'menu': return this.menu();
      case 'worlds': return this.worlds();
      case 'wsel': return this.worlds(parseInt(v, 10));
      case 'play': return this.app.startCampaign(v);
      case 'first':
        d.seenIntro = true;
        store.save();
        return this.app.startCampaign('1-1');
      case 'locked': return this.toast('先通关上一关解锁');
      case 'endless': return this.app.startEndless();
      case 'daily': return this.app.startDaily();
      case 'pause': return this.app.pause();
      case 'pausemenu': return this.pause();
      case 'tips': return this.app.showTips();
      case 'resume': return this.app.resume();
      case 'restart': return this.app.restart();
      case 'quit': return this.app.quit();
      case 'settings': return this.settings(false);
      case 'settings2': return this.settings(true);
      case 'help': return this.help(v === '1');
      case 'shop': return this.shop();
      case 'missions': return this.missions();
      case 'ach': return this.ach();
      case 'ending': return this.ending();
      case 'share': return void this.share(v);
      case 'card': {
        const c = this.cardList[parseInt(v, 10)];
        const cb = this.cardCb;
        this.cardCb = null;
        if (c && cb) {
          sfx('card');
          this.hide();
          cb(c);
        }
        return;
      }
      case 'buy': {
        const s = SKINS.find((x) => x.id === v);
        if (!s || d.coins < s.price) return;
        d.coins -= s.price;
        d.skins.push(s.id);
        store.save(true);
        sfx('powerup');
        this.app.setSkin(s.id);
        return this.shop();
      }
      case 'unlock':
        if (!d.skins.includes(v)) d.skins.push(v);
        store.save(true);
        sfx('powerup');
        this.app.setSkin(v);
        return this.shop();
      case 'equip':
        this.app.setSkin(v);
        return this.shop();
      case 'sign': {
        const r = doSign();
        if (r) {
          sfx('heart');
          this.toast(`签到成功 +${r} 金币`);
        }
        return this.missions();
      }
      case 'claimM': {
        const m = d.daily.missions[parseInt(v, 10)];
        if (m && !m.claimed && missionProgress(m) >= m.target) {
          m.claimed = true;
          d.coins += m.reward;
          store.save(true);
          sfx('coin');
          this.toast(`+${m.reward} 金币`);
        }
        return this.missions();
      }
      case 'claimB':
        if (!d.daily.bonusClaimed && d.daily.missions.every((m) => m.claimed)) {
          d.daily.bonusClaimed = true;
          d.coins += 300;
          store.save(true);
          sfx('heart');
          this.toast('+300 金币');
        }
        return this.missions();
      case 'claimA': {
        const ac = ACHS.find((x) => x.id === v);
        if (ac && d.ach[v] === 1) {
          d.ach[v] = 2;
          d.coins += ac.reward;
          store.save(true);
          sfx('heart');
          this.toast(`+${ac.reward} 金币`);
        }
        return this.ach();
      }
      case 'reset':
        if (!this.resetArmed) {
          this.resetArmed = true;
          return this.settings(false);
        }
        this.resetArmed = false;
        store.reset();
        location.reload();
        return;
    }
  }

  private key(e: KeyboardEvent) {
    if (this.root.style.display === 'none' || !this.cur) return;
    const btns = Array.from(this.root.querySelectorAll('.btn:not(.disabled), .lv:not(.locked), .tab, .card')) as HTMLElement[];
    if (!btns.length) return;
    const i = btns.indexOf(document.activeElement as HTMLElement);
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight' || e.code === 'KeyS' || e.code === 'KeyD') {
      e.preventDefault();
      btns[(i + 1) % btns.length].focus();
      sfx('select');
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft' || e.code === 'KeyW' || e.code === 'KeyA') {
      e.preventDefault();
      btns[(i - 1 + btns.length) % btns.length].focus();
      sfx('select');
    } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyZ' || e.code === 'KeyK') {
      e.preventDefault();
      (i >= 0 ? btns[i] : btns[0]).click();
    } else if (e.code === 'Escape' && this.backAct) {
      e.preventDefault();
      this.app.releaseInput();
      this.act(this.backAct, '');
    }
  }
}

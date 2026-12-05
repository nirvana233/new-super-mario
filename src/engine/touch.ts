import type { Btn, Input } from './input.ts';
import type { Layout } from './screen.ts';

interface VBtn {
  btn: Btn;
  el: HTMLDivElement;
  cx: number;
  cy: number;
  r: number;
  on: boolean;
  hidden: boolean;
}

export class TouchControls {
  root: HTMLElement;
  input: Input;
  base: HTMLDivElement;
  knob: HTMLDivElement;
  btns: VBtn[] = [];
  stickId: number | null = null;
  ox = 0;
  oy = 0;
  restX = 0;
  restY = 0;
  stickR = 60;
  splitX = 0;
  ptrBtn = new Map<number, VBtn | null>();
  visible = false;
  skill = false;
  scaleSetting = 1;
  alphaSetting = 0.55;
  layoutRef: Layout | null = null;

  constructor(root: HTMLElement, input: Input) {
    this.root = root;
    this.input = input;
    this.base = document.createElement('div');
    this.base.className = 'stick-base';
    this.knob = document.createElement('div');
    this.knob.className = 'stick-knob';
    this.base.appendChild(this.knob);
    root.appendChild(this.base);
    const mk = (btn: Btn, label: string, cls: string) => {
      const el = document.createElement('div');
      el.className = 'tbtn ' + cls;
      el.innerHTML = `<span>${label}</span>`;
      root.appendChild(el);
      const v: VBtn = { btn, el, cx: 0, cy: 0, r: 30, on: false, hidden: false };
      this.btns.push(v);
      return v;
    };
    mk('jump', '跳', 'tb-jump');
    mk('dash', '冲', 'tb-dash');
    mk('skill', '技', 'tb-skill');
    root.addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    window.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.show(false);
  }

  show(v: boolean) {
    this.visible = v;
    this.root.style.display = v ? 'block' : 'none';
    if (!v) this.releaseAll();
  }

  setSkill(v: boolean) {
    if (this.skill === v) return;
    this.skill = v;
    this.applyVisibility();
  }

  private applyVisibility() {
    for (const b of this.btns) {
      b.hidden = b.btn === 'skill' && !this.skill;
      b.el.style.display = b.hidden ? 'none' : 'flex';
    }
  }

  releaseAll() {
    for (const b of this.btns) this.setBtn(b, false);
    this.ptrBtn.clear();
    this.stickId = null;
    this.setStick(0, 0);
    this.placeBase(this.restX, this.restY);
    this.base.classList.remove('active');
  }

  layout(l: Layout) {
    this.layoutRef = l;
    const s = this.scaleSetting;
    let u: number;
    let jx: number;
    let jy: number;
    if (!l.portrait || !l.panel) {
      u = Math.max(46, Math.min(84, Math.min(l.cssW, l.cssH) * 0.13)) * s;
      const right = l.cssW - l.safe.right;
      const bottom = l.cssH - Math.max(l.safe.bottom, 6);
      jx = right - u * 1.05;
      jy = bottom - u * 1.05;
      this.restX = l.safe.left + u * 1.75;
      this.restY = bottom - u * 1.45;
      this.splitX = l.cssW * 0.45;
      this.root.classList.remove('portrait');
    } else {
      const p = l.panel;
      u = Math.max(50, Math.min(96, Math.min(p.w * 0.16, p.h * 0.25))) * s;
      jx = p.w - u * 1.15;
      jy = p.y + p.h * 0.5;
      this.restX = u * 1.9;
      this.restY = p.y + p.h * 0.5;
      this.splitX = l.cssW * 0.5;
      this.root.classList.add('portrait');
    }
    const place = (b: VBtn, cx: number, cy: number, r: number) => {
      b.cx = cx;
      b.cy = cy;
      b.r = r;
      Object.assign(b.el.style, { left: `${cx - r}px`, top: `${cy - r}px`, width: `${r * 2}px`, height: `${r * 2}px`, fontSize: `${r * 0.62}px` });
    };
    const [jump, dash, skill] = this.btns;
    place(jump, jx, jy, u * 0.72);
    place(dash, jx - u * 1.62, jy + u * 0.3, u * 0.58);
    place(skill, jx - u * 0.42, jy - u * 1.5, u * 0.5);
    this.stickR = u * 0.95;
    Object.assign(this.base.style, { width: `${this.stickR * 2}px`, height: `${this.stickR * 2}px` });
    const kr = u * 0.42;
    Object.assign(this.knob.style, { width: `${kr * 2}px`, height: `${kr * 2}px`, left: `${this.stickR - kr}px`, top: `${this.stickR - kr}px` });
    this.root.style.setProperty('--ctrl-alpha', String(this.alphaSetting));
    if (this.stickId === null) this.placeBase(this.restX, this.restY);
    this.applyVisibility();
  }

  private placeBase(x: number, y: number) {
    this.ox = x;
    this.oy = y;
    this.base.style.left = `${x - this.stickR}px`;
    this.base.style.top = `${y - this.stickR}px`;
  }

  private setStick(dx: number, dy: number) {
    const r = this.stickR;
    const len = Math.hypot(dx, dy);
    const k = len > r ? r / len : 1;
    const kx = dx * k;
    const ky = dy * k;
    this.knob.style.transform = `translate(${kx}px, ${ky}px)`;
    const nx = kx / r;
    const ny = ky / r;
    this.input.setTouch('left', nx < -0.3);
    this.input.setTouch('right', nx > 0.3);
    this.input.setTouch('up', ny < -0.55);
    this.input.setTouch('down', ny > 0.55 && Math.abs(nx) < 0.75);
  }

  private hit(x: number, y: number): VBtn | null {
    let best: VBtn | null = null;
    let bd = 1.4;
    for (const b of this.btns) {
      if (b.hidden) continue;
      const d = Math.hypot(x - b.cx, y - b.cy) / b.r;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  private setBtn(b: VBtn, on: boolean) {
    if (b.on === on) return;
    b.on = on;
    b.el.classList.toggle('on', on);
    this.input.setTouch(b.btn, on);
  }

  private refreshBtns() {
    const want = new Set<VBtn>();
    for (const v of this.ptrBtn.values()) if (v) want.add(v);
    for (const b of this.btns) this.setBtn(b, want.has(b));
  }

  private down(e: PointerEvent) {
    if (!this.visible) return;
    e.preventDefault();
    this.input.onActivity?.();
    const x = e.clientX;
    const y = e.clientY;
    const b = this.hit(x, y);
    if (b && (x >= this.splitX || Math.hypot(x - b.cx, y - b.cy) < b.r)) {
      this.ptrBtn.set(e.pointerId, b);
      this.refreshBtns();
      return;
    }
    if (x < this.splitX && this.stickId === null) {
      this.stickId = e.pointerId;
      const l = this.layoutRef;
      let bx = x;
      let by = y;
      if (l && l.portrait && l.panel) by = Math.max(l.panel.y + this.stickR, by);
      bx = Math.max(this.stickR * 0.6, bx);
      this.placeBase(bx, by);
      this.base.classList.add('active');
      this.setStick(x - bx, y - by);
      return;
    }
    if (x >= this.splitX) {
      this.ptrBtn.set(e.pointerId, this.hit(x, y));
      this.refreshBtns();
    }
  }

  private move(e: PointerEvent) {
    if (!this.visible) return;
    if (e.pointerId === this.stickId) {
      e.preventDefault();
      let dx = e.clientX - this.ox;
      let dy = e.clientY - this.oy;
      const len = Math.hypot(dx, dy);
      const max = this.stickR * 1.25;
      if (len > max) {
        const k = (len - max) / len;
        this.placeBase(this.ox + dx * k, this.oy + dy * k);
        dx = e.clientX - this.ox;
        dy = e.clientY - this.oy;
      }
      this.setStick(dx, dy);
    } else if (this.ptrBtn.has(e.pointerId)) {
      e.preventDefault();
      this.ptrBtn.set(e.pointerId, this.hit(e.clientX, e.clientY));
      this.refreshBtns();
    }
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.setStick(0, 0);
      this.base.classList.remove('active');
      this.placeBase(this.restX, this.restY);
    } else if (this.ptrBtn.has(e.pointerId)) {
      this.ptrBtn.delete(e.pointerId);
      this.refreshBtns();
    }
  }
}

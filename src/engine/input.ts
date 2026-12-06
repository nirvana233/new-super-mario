export type Btn = 'left' | 'right' | 'up' | 'down' | 'jump' | 'dash' | 'skill' | 'pause';
export const BTNS: Btn[] = ['left', 'right', 'up', 'down', 'jump', 'dash', 'skill', 'pause'];
export type InputMode = 'keyboard' | 'touch' | 'gamepad';

type Src = Record<Btn, boolean>;
const blank = (): Src => ({ left: false, right: false, up: false, down: false, jump: false, dash: false, skill: false, pause: false });

const KEYMAP: Record<string, Btn> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', KeyZ: 'jump', KeyK: 'jump',
  KeyX: 'dash', KeyJ: 'dash', KeyM: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyC: 'skill', KeyL: 'skill',
  Escape: 'pause', KeyP: 'pause',
};

export class Input {
  kb = blank();
  touch = blank();
  pad = blank();
  virt = blank();
  cur = blank();
  prev = blank();
  latch = new Set<Btn>();
  pressedNow = new Set<Btn>();
  mode: InputMode = 'ontouchstart' in window || navigator.maxTouchPoints > 0 ? 'touch' : 'keyboard';
  enabled = true;
  onActivity: (() => void) | null = null;
  onModeChange: ((m: InputMode) => void) | null = null;
  private padPrev = blank();

  constructor() {
    window.addEventListener('keydown', (e) => {
      const b = KEYMAP[e.code];
      this.onActivity?.();
      if (!b) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (b !== 'pause') e.preventDefault();
      this.setMode('keyboard');
      if (!e.repeat && !this.kb[b]) this.latch.add(b);
      this.kb[b] = true;
    });
    window.addEventListener('keyup', (e) => {
      const b = KEYMAP[e.code];
      if (b) this.kb[b] = false;
    });
    window.addEventListener('blur', () => this.releaseAll());
  }

  setMode(m: InputMode) {
    if (this.mode !== m) {
      this.mode = m;
      this.onModeChange?.(m);
    }
  }

  setTouch(b: Btn, v: boolean) {
    if (v && !this.touch[b]) this.latch.add(b);
    this.touch[b] = v;
    if (v) this.setMode('touch');
  }

  releaseAll() {
    for (const b of BTNS) {
      this.kb[b] = false;
      this.touch[b] = false;
      this.pad[b] = false;
      this.virt[b] = false;
    }
    this.latch.clear();
  }

  private pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    const s = this.pad;
    if (!gp) {
      for (const b of BTNS) s[b] = false;
      return;
    }
    const bt = (i: number) => !!gp!.buttons[i]?.pressed;
    const ax = gp.axes[0] ?? 0;
    const ay = gp.axes[1] ?? 0;
    s.left = bt(14) || ax < -0.4;
    s.right = bt(15) || ax > 0.4;
    s.up = bt(12) || ay < -0.5;
    s.down = bt(13) || ay > 0.5;
    s.jump = bt(0);
    s.dash = bt(1) || bt(2) || bt(5) || bt(7);
    s.skill = bt(3) || bt(4) || bt(6);
    s.pause = bt(9);
    for (const b of BTNS) {
      if (s[b] && !this.padPrev[b]) {
        this.latch.add(b);
        this.setMode('gamepad');
        this.onActivity?.();
      }
      this.padPrev[b] = s[b];
    }
  }

  update() {
    this.pollPad();
    this.pressedNow.clear();
    for (const b of BTNS) {
      this.prev[b] = this.cur[b];
      const v = this.enabled && (this.kb[b] || this.touch[b] || this.pad[b] || this.virt[b]);
      this.cur[b] = v;
      if (this.enabled && ((v && !this.prev[b]) || this.latch.has(b))) this.pressedNow.add(b);
    }
    this.latch.clear();
  }

  down(b: Btn) {
    return this.cur[b];
  }
  pressed(b: Btn) {
    return this.pressedNow.has(b);
  }
  released(b: Btn) {
    return !this.cur[b] && this.prev[b];
  }
  axisX() {
    return (this.cur.right ? 1 : 0) - (this.cur.left ? 1 : 0);
  }
  axisY() {
    return (this.cur.down ? 1 : 0) - (this.cur.up ? 1 : 0);
  }
  consume(b: Btn) {
    this.pressedNow.delete(b);
  }
}

export function keyLabel(mode: InputMode, what: 'JUMP' | 'DASH' | 'SKILL' | 'DOWN' | 'MOVE' | 'UP'): string {
  if (mode === 'touch') return { JUMP: '【跳】', DASH: '【冲】', SKILL: '【技】', DOWN: '摇杆↓', MOVE: '左侧摇杆', UP: '摇杆↑' }[what];
  if (mode === 'gamepad') return { JUMP: 'Ⓐ', DASH: 'Ⓑ', SKILL: 'Ⓨ', DOWN: '↓', MOVE: '十字键', UP: '↑' }[what];
  return { JUMP: '[空格]', DASH: '[X]', SKILL: '[C]', DOWN: '[↓]', MOVE: '[←→]', UP: '[↑]' }[what];
}

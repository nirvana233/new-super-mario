import { makeCanvas, type Cnv } from './atlas.ts';

const GLYPHS: Record<string, number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  ' ': [0, 0, 0, 0, 0, 0, 0], ':': [0, 12, 12, 0, 12, 12, 0], '.': [0, 0, 0, 0, 0, 12, 12], '-': [0, 0, 0, 31, 0, 0, 0],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '/': [1, 2, 2, 4, 8, 8, 16], '+': [0, 4, 4, 31, 4, 4, 0],
  x: [0, 17, 10, 4, 10, 17, 0], "'": [4, 4, 8, 0, 0, 0, 0], '%': [24, 25, 2, 4, 8, 19, 3], ',': [0, 0, 0, 0, 12, 4, 8],
  '#': [10, 31, 10, 10, 31, 10, 0], '<': [2, 4, 8, 16, 8, 4, 2], '>': [8, 4, 2, 1, 2, 4, 8], '=': [0, 0, 31, 0, 31, 0, 0],
  '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
};

const cache = new Map<string, Cnv>();

function sheet(color: string): Cnv {
  let c = cache.get(color);
  if (c) return c;
  const keys = Object.keys(GLYPHS);
  const [cv, g] = makeCanvas(keys.length * 6, 8);
  g.fillStyle = color;
  keys.forEach((k, i) => {
    GLYPHS[k].forEach((bits, y) => {
      for (let x = 0; x < 5; x++) if (bits & (1 << (4 - x))) g.fillRect(i * 6 + x, y, 1, 1);
    });
  });
  cache.set(color, cv);
  c = cv;
  return c;
}

const INDEX: Record<string, number> = {};
Object.keys(GLYPHS).forEach((k, i) => (INDEX[k] = i));

export function textWidth(s: string, scale = 1) {
  return s.length * 6 * scale - scale;
}

export function drawText(g: CanvasRenderingContext2D, s: string, x: number, y: number, opts: { color?: string; shadow?: string | null; scale?: number; align?: 'left' | 'center' | 'right' } = {}) {
  const scale = opts.scale ?? 1;
  const color = opts.color ?? '#ffffff';
  const shadow = opts.shadow === undefined ? '#000000' : opts.shadow;
  const str = s.toUpperCase();
  let sx = Math.round(x);
  const w = textWidth(str, scale);
  if (opts.align === 'center') sx = Math.round(x - w / 2);
  else if (opts.align === 'right') sx = Math.round(x - w);
  const sy = Math.round(y);
  const pass = (col: string, ox: number, oy: number) => {
    const sh = sheet(col);
    for (let i = 0; i < str.length; i++) {
      const idx = s[i] === '×' ? INDEX.x : INDEX[str[i]] ?? INDEX['?'];
      g.drawImage(sh, idx * 6, 0, 5, 7, sx + i * 6 * scale + ox, sy + oy, 5 * scale, 7 * scale);
    }
  };
  if (shadow) pass(shadow, scale, scale);
  pass(color, 0, 0);
}

import type { Theme } from '../content/types.ts';
import { makeCanvas, THEME, type Cnv } from './atlas.ts';

interface Layer {
  c: Cnv;
  f: number;
  y: number;
  fy: number;
}

type G = CanvasRenderingContext2D;

function disc(g: G, cx: number, cy: number, r: number, color: string) {
  g.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    const w = Math.round(Math.sqrt(r * r - y * y));
    g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1);
  }
}

function cloud(g: G, x: number, y: number, s: number, main: string, shade: string) {
  disc(g, x + 10 * s, y + 10 * s, 8 * s, shade);
  disc(g, x + 22 * s, y + 7 * s, 10 * s, shade);
  disc(g, x + 34 * s, y + 10 * s, 8 * s, shade);
  disc(g, x + 10 * s, y + 9 * s, 8 * s, main);
  disc(g, x + 22 * s, y + 6 * s, 10 * s, main);
  disc(g, x + 34 * s, y + 9 * s, 8 * s, main);
  g.fillStyle = main;
  g.fillRect(x + 4 * s, y + 9 * s, 36 * s, 7 * s);
  g.fillStyle = shade;
  g.fillRect(x + 4 * s, y + 16 * s, 36 * s, 1);
}

function hill(g: G, cx: number, base: number, r: number, main: string, dark: string, light: string) {
  disc(g, cx, base, r + 1, dark);
  disc(g, cx, base, r, main);
  g.fillStyle = light;
  for (let i = 0; i < 3; i++) g.fillRect(cx - r / 3 + i * 7, base - r * 0.6 + (i % 2) * 6, 3, 2);
}

function mountain(g: G, cx: number, base: number, h: number, main: string, snow: string | null, dark: string) {
  for (let y = 0; y < h; y++) {
    const w = Math.round((y / h) * h * 0.9);
    g.fillStyle = main;
    g.fillRect(cx - w, base - h + y, w * 2, 1);
    g.fillStyle = dark;
    g.fillRect(cx, base - h + y, w, 1);
    if (snow && y < h * 0.28) {
      g.fillStyle = snow;
      g.fillRect(cx - w, base - h + y, w * 2, 1);
    }
  }
}

function pine(g: G, x: number, base: number, h: number, c: string) {
  g.fillStyle = c;
  for (let y = 0; y < h; y++) {
    const w = Math.round(((y % (h / 3)) / (h / 3)) * 6 + y * 0.12) + 1;
    g.fillRect(x - w, base - h + y, w * 2, 1);
  }
  g.fillRect(x - 1, base - 3, 2, 3);
}

const cache = new Map<Theme, Layer[]>();

export function bgLayers(theme: Theme): Layer[] {
  const hit = cache.get(theme);
  if (hit) return hit;
  const layers: Layer[] = [];
  const W = 512;
  const mk = (h: number, draw: (g: G) => void, f: number, y: number, fy = 0.15) => {
    const [c, g] = makeCanvas(W, h);
    draw(g);
    layers.push({ c, f, y, fy });
  };
  if (theme === 'grass') {
    mk(90, (g) => {
      cloud(g, 20, 14, 1, '#ffffff', '#c8e0ff');
      cloud(g, 190, 40, 1.4, '#ffffff', '#c8e0ff');
      cloud(g, 360, 8, 1, '#ffffff', '#c8e0ff');
    }, 0.12, 10);
    mk(80, (g) => {
      hill(g, 70, 80, 46, '#4ab83c', '#1e6a1a', '#8ae070');
      hill(g, 150, 80, 28, '#4ab83c', '#1e6a1a', '#8ae070');
      hill(g, 330, 80, 56, '#4ab83c', '#1e6a1a', '#8ae070');
      hill(g, 440, 80, 22, '#4ab83c', '#1e6a1a', '#8ae070');
    }, 0.35, 140);
    mk(40, (g) => {
      for (const x of [30, 120, 260, 400, 470]) {
        disc(g, x, 32, 10, '#2c8a24');
        disc(g, x + 12, 30, 12, '#2c8a24');
        disc(g, x + 24, 32, 10, '#2c8a24');
        disc(g, x, 31, 9, '#5ccf3c');
        disc(g, x + 12, 29, 11, '#5ccf3c');
        disc(g, x + 24, 31, 9, '#5ccf3c');
      }
    }, 0.6, 180);
  } else if (theme === 'cave') {
    mk(80, (g) => {
      g.fillStyle = '#10163a';
      for (let x = 0; x < W; x += 24) {
        const h = 20 + ((x * 37) % 50);
        for (let y = 0; y < h; y++) {
          const w = Math.max(1, Math.round((1 - y / h) * 10));
          g.fillRect(x + 12 - w, y, w * 2, 1);
        }
      }
      g.fillStyle = '#5ce0ff';
      for (let i = 0; i < 18; i++) g.fillRect((i * 97) % W, 30 + ((i * 53) % 40), 1, 1);
    }, 0.25, 0, 0.1);
    mk(120, (g) => {
      g.fillStyle = '#0c1230';
      for (let x = 0; x < W; x += 64) {
        const h = 50 + ((x * 13) % 60);
        g.fillRect(x + 10, 120 - h, 22, h);
        disc(g, x + 21, 120 - h, 11, '#0c1230');
      }
      g.fillStyle = '#3a8aff';
      for (let i = 0; i < 10; i++) {
        const x = (i * 131) % W;
        const y = 70 + ((i * 29) % 40);
        g.fillRect(x, y, 2, 4);
        g.fillRect(x - 1, y + 1, 4, 2);
      }
    }, 0.45, 120, 0.2);
  } else if (theme === 'sky') {
    mk(120, (g) => {
      cloud(g, 0, 70, 2.2, '#f4fbff', '#d0e8ff');
      cloud(g, 180, 90, 1.8, '#f4fbff', '#d0e8ff');
      cloud(g, 330, 60, 2.6, '#f4fbff', '#d0e8ff');
    }, 0.1, 110);
    mk(90, (g) => {
      cloud(g, 40, 20, 1, '#ffffff', '#c8e0ff');
      cloud(g, 230, 50, 1.2, '#ffffff', '#c8e0ff');
      cloud(g, 400, 10, 0.9, '#ffffff', '#c8e0ff');
      g.fillStyle = '#7ab0e0';
      g.fillRect(300, 74, 40, 6);
      disc(g, 320, 80, 12, '#7ab0e0');
    }, 0.3, 20);
  } else if (theme === 'snow') {
    mk(140, (g) => {
      mountain(g, 90, 140, 120, '#9ab8dc', '#ffffff', '#86a6cc');
      mountain(g, 300, 140, 90, '#9ab8dc', '#ffffff', '#86a6cc');
      mountain(g, 440, 140, 110, '#9ab8dc', '#ffffff', '#86a6cc');
    }, 0.15, 90);
    mk(60, (g) => {
      for (let i = 0; i < 16; i++) pine(g, 16 + i * 32 + ((i * 7) % 11), 60, 30 + ((i * 13) % 22), '#3e6a8c');
    }, 0.45, 170);
  } else {
    mk(150, (g) => {
      g.fillStyle = '#24080c';
      for (let x = 0; x < W; x += 128) {
        g.fillRect(x + 20, 20, 30, 130);
        g.fillRect(x + 14, 14, 42, 10);
        g.fillStyle = '#ff8a2c';
        g.fillRect(x + 80, 50, 10, 16);
        disc(g, x + 85, 50, 5, '#ff8a2c');
        g.fillStyle = '#ffd23c';
        g.fillRect(x + 83, 54, 4, 10);
        g.fillStyle = '#24080c';
      }
      g.fillStyle = '#3a1418';
      for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 16, 6);
    }, 0.3, 30, 0.1);
  }
  cache.set(theme, layers);
  return layers;
}

export function drawBackground(g: G, theme: Theme, camX: number, camY: number, vw: number, vh: number, time: number) {
  const th = THEME[theme];
  const grad = g.createLinearGradient(0, 0, 0, vh);
  grad.addColorStop(0, th.sky[0]);
  grad.addColorStop(1, th.sky[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, vw, vh);
  const layers = bgLayers(theme);
  for (const L of layers) {
    const w = L.c.width;
    let ox = -((camX * L.f) % w);
    if (ox > 0) ox -= w;
    const y = Math.round(L.y - camY * L.fy);
    for (let x = Math.round(ox); x < vw; x += w) g.drawImage(L.c, x, y);
  }
  if (theme === 'castle') {
    const a = 0.12 + Math.sin(time * 2) * 0.04;
    g.fillStyle = `rgba(255,90,20,${a})`;
    g.fillRect(0, vh - 50, vw, 50);
  }
}

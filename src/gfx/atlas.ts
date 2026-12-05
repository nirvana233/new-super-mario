import { HERO_FRAMES, PAL, SPRITES } from './sprites.ts';
import type { Theme } from '../content/types.ts';

export type Cnv = HTMLCanvasElement;

export function makeCanvas(w: number, h: number): [Cnv, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

export function paint(rows: string[], pal: Record<string, string>): Cnv {
  const h = rows.length;
  const w = rows[0].length;
  const [c, g] = makeCanvas(w, h);
  for (let y = 0; y < h; y++) {
    const r = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = r[x];
      if (ch === '.' || ch === ' ') continue;
      const col = pal[ch];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

export function flipCanvas(src: Cnv): Cnv {
  const [c, g] = makeCanvas(src.width, src.height);
  g.translate(src.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return c;
}

export function tint(src: Cnv, color: string, alpha = 1): Cnv {
  const [c, g] = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

class Atlas {
  map = new Map<string, Cnv>();
  flipped = new Map<string, Cnv>();
  set(name: string, c: Cnv) {
    this.map.set(name, c);
    this.flipped.delete(name);
  }
  has(name: string) {
    return this.map.has(name);
  }
  get(name: string): Cnv {
    const c = this.map.get(name);
    if (c) return c;
    const [m, g] = makeCanvas(16, 16);
    g.fillStyle = '#ff00ff';
    g.fillRect(0, 0, 16, 16);
    this.map.set(name, m);
    return m;
  }
  getF(name: string, flip: boolean): Cnv {
    if (!flip) return this.get(name);
    let f = this.flipped.get(name);
    if (!f) {
      f = flipCanvas(this.get(name));
      this.flipped.set(name, f);
    }
    return f;
  }
}

export const atlas = new Atlas();

export const SKIN_PALS: Record<string, Record<string, string>> = {
  classic: {},
  green: { R: '#2fb33a', r: '#17722a', O: '#2c4ee0', o: '#1a2e98' },
  fireWhite: { R: '#ffffff', r: '#c0c8d8', O: '#e4261c', o: '#a01810' },
  gold: { R: '#ffd21c', r: '#c4920c', O: '#b8780c', o: '#7c4c04', H: '#7a4a10' },
  shadow: { R: '#3a3a4c', r: '#1e1e2a', O: '#6a2a90', o: '#3e1060', S: '#d8c8e8', s: '#a898c0', H: '#101018' },
  pink: { R: '#ff78c0', r: '#c04890', O: '#ffffff', o: '#d8d0ec' },
  iceBlue: { R: '#62d0ff', r: '#2a8ad0', O: '#ffffff', o: '#c0d8f0' },
  ninja: { R: '#202028', r: '#0c0c12', O: '#c82020', o: '#801010', H: '#000000' },
  gb: { R: '#306230', r: '#0f380f', O: '#0f380f', o: '#0f380f', S: '#9bbc0f', s: '#8bac0f', H: '#0f380f', Y: '#8bac0f', K: '#0f380f', W: '#9bbc0f' },
  purple: { R: '#9a48e0', r: '#5e2098', O: '#ffd21c', o: '#c4920c' },
  rainbow: {},
};

const POWER_PALS: Record<string, Record<string, string>> = {
  fire: { R: '#ffffff', r: '#c8c8d8', O: '#e4261c', o: '#a01810' },
  ice: { R: '#8ee0ff', r: '#3a9ad8', O: '#2a5ad8', o: '#16308a' },
};
const STAR_PALS: Record<string, string>[] = [
  { R: '#ffd418', r: '#c89410', O: '#e4261c', o: '#a01810' },
  { R: '#40e040', r: '#20a020', O: '#ffffff', o: '#c8c8d8' },
  { R: '#ff7a10', r: '#c04800', O: '#3878f8', o: '#1848b0' },
  { R: '#ffffff', r: '#c8c8d8', O: '#a040ff', o: '#6020a0' },
];

export function buildHero(skin: string) {
  const base = { ...PAL, ...(SKIN_PALS[skin] ?? {}) };
  const pals: [string, Record<string, string>][] = [
    ['n', base],
    ['f', { ...base, ...POWER_PALS.fire }],
    ['i', { ...base, ...POWER_PALS.ice }],
    ...STAR_PALS.map((p, i) => [`st${i}`, { ...base, ...p }] as [string, Record<string, string>]),
  ];
  if (skin === 'rainbow') {
    for (let i = 0; i < 4; i++) pals.push([`rb${i}`, { ...base, ...STAR_PALS[i] }]);
  }
  for (const [pk, pal] of pals) for (const [fk, rows] of Object.entries(HERO_FRAMES)) atlas.set(`hero_${pk}_${fk}`, paint(rows, pal));
}

export function heroPreview(skin: string, scale = 4): string {
  const pal = { ...PAL, ...(SKIN_PALS[skin] ?? (skin === 'rainbow' ? STAR_PALS[0] : {})), ...(skin === 'rainbow' ? STAR_PALS[0] : {}) };
  const src = paint(HERO_FRAMES.b_idle, pal);
  const [c, g] = makeCanvas(16 * scale, 32 * scale);
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, 16 * scale, 32 * scale);
  return c.toDataURL();
}

export function spriteDataURL(name: string, scale = 4): string {
  const src = atlas.get(name);
  const [c, g] = makeCanvas(src.width * scale, src.height * scale);
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL();
}

export function buildSprites() {
  for (const [k, rows] of Object.entries(SPRITES)) atlas.set(k, paint(rows, PAL));
  const sw = (name: string, out: string, over: Record<string, string>) => atlas.set(out, paint(SPRITES[name], { ...PAL, ...over }));
  sw('flower', 'flower_fire', { F: '#ff5a10', Y: '#ffd418' });
  sw('flower', 'flower_fire2', { F: '#ffd418', Y: '#ff5a10' });
  sw('flower', 'flower_ice', { F: '#3a9ad8', Y: '#b4f0ff' });
  sw('flower', 'flower_ice2', { F: '#b4f0ff', Y: '#3a9ad8' });
  sw('star', 'star1', { Y: '#ff9a1c' });
  sw('star', 'star2', { Y: '#fff0a0' });
  sw('coin', 'coin1', { Y: '#f0b818', W: '#ffe890' });
  sw('coin', 'coin2', { Y: '#d89808', W: '#ffd418', y: '#a06c00' });
  sw('goomba', 'goomba_cave', { N: '#3c6cc8', n: '#1c3c88', T: '#a8c8f0' });
  sw('goomba_flat', 'goomba_flat_cave', { N: '#3c6cc8', n: '#1c3c88', T: '#a8c8f0' });
  sw('goomba', 'goomba_snow', { N: '#8a6cc8', n: '#503890', T: '#e0d8ff' });
  sw('goomba_flat', 'goomba_flat_snow', { N: '#8a6cc8', n: '#503890', T: '#e0d8ff' });
  sw('goomba', 'goomba_castle', { N: '#7a7a84', n: '#3a3a44', T: '#d0d0d8' });
  sw('goomba_flat', 'goomba_flat_castle', { N: '#7a7a84', n: '#3a3a44', T: '#d0d0d8' });
  for (const k of ['koopa1', 'koopa2', 'shell']) {
    sw(k, k + '_ice', { Q: '#62c8ff', q: '#1a68b0' });
    sw(k, k + '_green', { Q: '#3cc040', q: '#1c7020' });
  }
  sw('crystal', 'crystal_used', { L: '#506080', l: '#384460', b: '#242c40', W: '#7080a0' });
  atlas.set('ice_block', iceBlock());
  atlas.set('crown_big', paint(SPRITES.crown, PAL));
}

function iceBlock(): Cnv {
  const [c, g] = makeCanvas(16, 16);
  g.fillStyle = 'rgba(150,220,255,0.75)';
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 16, 1);
  g.fillRect(0, 0, 1, 16);
  g.fillRect(3, 3, 4, 1);
  g.fillRect(3, 3, 1, 4);
  g.fillStyle = '#3a8ad0';
  g.fillRect(0, 15, 16, 1);
  g.fillRect(15, 0, 1, 16);
  return c;
}

export interface ThemeColors {
  sky: [string, string];
  main: string;
  dark: string;
  light: string;
  top: string;
  topDark: string;
  brick: string;
  brickDark: string;
  brickLight: string;
  hard: string;
  hardDark: string;
  hardLight: string;
  pipe: string;
  pipeDark: string;
  pipeLight: string;
}

export const THEME: Record<Theme, ThemeColors> = {
  grass: { sky: ['#5c94fc', '#9cc4ff'], main: '#c8611c', dark: '#7a3208', light: '#f39a4c', top: '#5ccf3c', topDark: '#2b8a1e', brick: '#c8611c', brickDark: '#3a1404', brickLight: '#f8b070', hard: '#b0601e', hardDark: '#5a2a08', hardLight: '#f0a860', pipe: '#30b830', pipeDark: '#145c14', pipeLight: '#98f07a' },
  cave: { sky: ['#06061a', '#141838'], main: '#2e5aa8', dark: '#13285c', light: '#6c98e6', top: '#86b0f4', topDark: '#3a64b8', brick: '#2e5aa8', brickDark: '#0a1638', brickLight: '#86b0f4', hard: '#3c68b8', hardDark: '#142a60', hardLight: '#8ab4f8', pipe: '#30b8a0', pipeDark: '#0e5a4c', pipeLight: '#90f0d8' },
  sky: { sky: ['#62bdff', '#d4f0ff'], main: '#eef4ff', dark: '#9cb0dc', light: '#ffffff', top: '#ffffff', topDark: '#c4d4f4', brick: '#d8a040', brickDark: '#6a3c08', brickLight: '#ffe0a0', hard: '#c8d4ee', hardDark: '#7a8cb8', hardLight: '#ffffff', pipe: '#30b830', pipeDark: '#145c14', pipeLight: '#98f07a' },
  snow: { sky: ['#8cc8f0', '#e4f4ff'], main: '#6e94c4', dark: '#3c5a8c', light: '#a8c8ec', top: '#ffffff', topDark: '#b8d8f4', brick: '#5a86c0', brickDark: '#1c3460', brickLight: '#b8d8ff', hard: '#7c9cc8', hardDark: '#3a5280', hardLight: '#d0e4ff', pipe: '#30a8b8', pipeDark: '#0e4c5a', pipeLight: '#98e8f0' },
  castle: { sky: ['#140608', '#3a1014'], main: '#6e6e7a', dark: '#2e2e38', light: '#a4a4b4', top: '#b4b4c4', topDark: '#5a5a68', brick: '#6e6e7a', brickDark: '#1c1c24', brickLight: '#b0b0c0', hard: '#808090', hardDark: '#34343e', hardLight: '#c4c4d4', pipe: '#808898', pipeDark: '#3a3e48', pipeLight: '#d0d8e8' },
};

type G = CanvasRenderingContext2D;
const px = (g: G, x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

function tile(draw: (g: G) => void, w = 16, h = 16): Cnv {
  const [c, g] = makeCanvas(w, h);
  draw(g);
  return c;
}

const QMARK = ['.KKKK.', 'KK..KK', '....KK', '...KK.', '..KK..', '..KK..', '......', '..KK..'];

function groundFill(g: G, t: ThemeColors, theme: Theme) {
  px(g, 0, 0, 16, 16, t.main);
  if (theme === 'castle' || theme === 'cave') {
    px(g, 0, 7, 16, 1, t.dark);
    px(g, 0, 15, 16, 1, t.dark);
    px(g, 5, 0, 1, 7, t.dark);
    px(g, 12, 8, 1, 7, t.dark);
    px(g, 0, 0, 5, 1, t.light);
    px(g, 6, 0, 10, 1, t.light);
    px(g, 0, 8, 12, 1, t.light);
    px(g, 13, 8, 3, 1, t.light);
    return;
  }
  const dots: [number, number, string][] = [
    [3, 4, t.dark], [10, 2, t.dark], [6, 11, t.dark], [13, 9, t.dark], [1, 13, t.dark],
    [2, 9, t.light], [11, 13, t.light], [8, 6, t.light], [14, 3, t.light],
  ];
  for (const [x, y, c] of dots) px(g, x, y, 2, 1, c);
}

function groundTop(g: G, t: ThemeColors, theme: Theme) {
  groundFill(g, t, theme);
  if (theme === 'grass') {
    px(g, 0, 0, 16, 4, t.top);
    px(g, 0, 0, 16, 1, '#a8f080');
    const drip = [5, 4, 5, 6, 5, 4, 4, 5, 6, 5, 4, 5, 5, 6, 5, 4];
    drip.forEach((d, x) => {
      px(g, x, 4, 1, d - 4, t.top);
      px(g, x, d, 1, 1, t.topDark);
    });
  } else if (theme === 'snow') {
    px(g, 0, 0, 16, 4, t.top);
    const drip = [5, 5, 4, 6, 6, 5, 4, 4, 5, 7, 6, 5, 4, 5, 6, 5];
    drip.forEach((d, x) => {
      px(g, x, 4, 1, d - 4, t.top);
      px(g, x, d, 1, 1, t.topDark);
    });
  } else if (theme === 'sky') {
    px(g, 0, 0, 16, 16, t.main);
    px(g, 0, 12, 16, 4, t.dark);
    px(g, 2, 10, 5, 2, t.dark);
    px(g, 10, 11, 4, 1, t.dark);
    px(g, 0, 0, 16, 2, t.light);
    px(g, 3, 4, 3, 1, t.light);
  } else {
    px(g, 0, 0, 16, 2, t.top);
    px(g, 0, 2, 16, 1, t.light);
  }
}

function brick(g: G, t: ThemeColors) {
  px(g, 0, 0, 16, 16, t.brick);
  px(g, 0, 0, 16, 1, t.brickLight);
  px(g, 0, 7, 16, 1, t.brickDark);
  px(g, 0, 8, 16, 1, t.brickLight);
  px(g, 0, 15, 16, 1, t.brickDark);
  px(g, 7, 0, 1, 7, t.brickDark);
  px(g, 8, 1, 1, 6, t.brickLight);
  px(g, 3, 8, 1, 7, t.brickDark);
  px(g, 4, 9, 1, 6, t.brickLight);
  px(g, 11, 8, 1, 7, t.brickDark);
  px(g, 12, 9, 1, 6, t.brickLight);
  px(g, 15, 0, 1, 7, t.brickDark);
  px(g, 0, 1, 1, 6, t.brickLight);
}

function hardBlock(g: G, main: string, dark: string, light: string) {
  px(g, 0, 0, 16, 16, main);
  px(g, 0, 0, 16, 2, light);
  px(g, 0, 0, 2, 16, light);
  px(g, 0, 14, 16, 2, dark);
  px(g, 14, 0, 2, 16, dark);
  px(g, 14, 0, 2, 1, light);
  px(g, 0, 14, 1, 2, light);
  px(g, 4, 4, 8, 8, main);
  px(g, 4, 4, 8, 1, dark);
  px(g, 4, 4, 1, 8, dark);
  px(g, 4, 11, 8, 1, light);
  px(g, 11, 4, 1, 8, light);
}

function qblock(g: G, shade: number, used = false) {
  const fills = ['#ffc418', '#f0a810', '#d88c08'];
  const fill = used ? '#9a6a3a' : fills[shade];
  px(g, 0, 0, 16, 16, used ? '#4a2a10' : '#7a3a04');
  px(g, 1, 1, 14, 14, fill);
  px(g, 1, 1, 14, 1, used ? '#c08a5a' : '#ffe890');
  px(g, 1, 1, 1, 14, used ? '#c08a5a' : '#ffe890');
  const dot = used ? '#4a2a10' : '#7a3a04';
  px(g, 3, 3, 1, 1, dot);
  px(g, 12, 3, 1, 1, dot);
  px(g, 3, 12, 1, 1, dot);
  px(g, 12, 12, 1, 1, dot);
  if (used) return;
  QMARK.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== 'K') continue;
      px(g, 5 + x + 1, 4 + y + 1, 1, 1, '#7a3a04');
      px(g, 5 + x, 4 + y, 1, 1, '#ffffff');
    }
  });
}

function pipePiece(g: G, t: ThemeColors, part: 'tl' | 'tr' | 'bl' | 'br') {
  const L = t.pipeLight;
  const M = t.pipe;
  const D = t.pipeDark;
  if (part === 'tl' || part === 'tr') {
    px(g, 0, 0, 16, 16, M);
    px(g, 0, 0, 16, 1, '#000000');
    px(g, 0, 15, 16, 1, '#000000');
    if (part === 'tl') {
      px(g, 0, 0, 1, 16, '#000000');
      px(g, 2, 2, 2, 12, L);
      px(g, 6, 2, 1, 12, L);
    } else {
      px(g, 15, 0, 1, 16, '#000000');
      px(g, 8, 2, 6, 12, D);
      px(g, 4, 2, 1, 12, D);
    }
  } else {
    if (part === 'bl') {
      px(g, 2, 0, 14, 16, M);
      px(g, 2, 0, 1, 16, '#000000');
      px(g, 4, 0, 2, 16, L);
      px(g, 8, 0, 1, 16, L);
    } else {
      px(g, 0, 0, 14, 16, M);
      px(g, 13, 0, 1, 16, '#000000');
      px(g, 6, 0, 6, 16, D);
      px(g, 2, 0, 1, 16, D);
    }
  }
}

function semi(g: G, theme: Theme) {
  if (theme === 'sky') {
    px(g, 0, 1, 16, 6, '#ffffff');
    px(g, 2, 0, 5, 1, '#ffffff');
    px(g, 9, 0, 5, 1, '#ffffff');
    px(g, 0, 7, 16, 2, '#c4d4f4');
    px(g, 1, 9, 14, 1, '#c4d4f4');
    return;
  }
  const C: Record<string, [string, string, string]> = {
    grass: ['#e8a040', '#9a5410', '#ffd890'],
    cave: ['#b07838', '#5a3410', '#e0b070'],
    snow: ['#a07850', '#5a3c20', '#ffffff'],
    castle: ['#9090a0', '#3a3a46', '#d0d0dc'],
  };
  const [m, d, l] = C[theme];
  px(g, 0, 0, 16, 6, m);
  px(g, 0, 0, 16, 1, l);
  if (theme === 'snow') px(g, 0, 0, 16, 2, l);
  px(g, 0, 5, 16, 1, d);
  px(g, 4, 1, 1, 4, d);
  px(g, 12, 1, 1, 4, d);
}

function spikes(g: G) {
  px(g, 0, 12, 16, 4, '#606070');
  px(g, 0, 12, 16, 1, '#a8a8b8');
  for (let i = 0; i < 4; i++) {
    const x0 = i * 4;
    for (let y = 0; y < 10; y++) {
      const half = Math.floor((y + 1) / 5 * 2);
      const w = Math.min(4, 1 + half);
      const off = Math.floor((4 - w) / 2);
      px(g, x0 + off, 2 + y, w, 1, y < 2 ? '#ffffff' : '#c8c8d8');
      px(g, x0 + off + w - 1, 2 + y, 1, 1, '#707080');
    }
  }
}

function lava(g: G, frame: number, surface: boolean) {
  px(g, 0, 0, 16, 16, '#e83c08');
  const blobs: [number, number][] = frame ? [[3, 9], [11, 5], [7, 13]] : [[5, 7], [12, 11], [1, 13]];
  for (const [x, y] of blobs) px(g, x, y, 3, 2, '#ff8a1c');
  if (surface) {
    px(g, 0, 0, 16, 4, 'rgba(0,0,0,0)');
    g.clearRect(0, 0, 16, 4);
    for (let x = 0; x < 16; x++) {
      const h = 2 + Math.round(Math.sin((x + frame * 4) * 0.8) * 1.2);
      px(g, x, h, 1, 2, '#ffd23c');
      px(g, x, h + 2, 1, 2, '#ff8a1c');
    }
  }
}

function iceTile(g: G) {
  px(g, 0, 0, 16, 16, '#9edcff');
  px(g, 0, 0, 16, 1, '#ffffff');
  px(g, 0, 15, 16, 1, '#4a9ad8');
  px(g, 15, 0, 1, 16, '#4a9ad8');
  px(g, 0, 0, 1, 16, '#e0f6ff');
  for (let i = 0; i < 6; i++) px(g, 3 + i, 9 - i, 1, 1, '#ffffff');
  for (let i = 0; i < 3; i++) px(g, 9 + i, 12 - i, 1, 1, '#ffffff');
}

function switchBlock(g: G, on: boolean) {
  const m = on ? '#e83030' : '#3060e8';
  const d = on ? '#801010' : '#102a80';
  px(g, 0, 0, 16, 16, d);
  px(g, 1, 1, 14, 14, m);
  px(g, 1, 1, 14, 1, '#ffffff');
  px(g, 7, 3, 2, 7, '#ffffff');
  px(g, 7, 11, 2, 2, '#ffffff');
}

function colorBlock(g: G, color: 'red' | 'blue', solid: boolean) {
  const m = color === 'red' ? '#e83030' : '#3060e8';
  const l = color === 'red' ? '#ff9090' : '#90b0ff';
  const d = color === 'red' ? '#801010' : '#102a80';
  if (solid) {
    px(g, 0, 0, 16, 16, d);
    px(g, 1, 1, 14, 14, m);
    px(g, 1, 1, 14, 2, l);
    px(g, 4, 6, 8, 4, l);
  } else {
    for (let i = 0; i < 16; i += 2) {
      px(g, i, 0, 1, 1, m);
      px(g, i, 15, 1, 1, m);
      px(g, 0, i, 1, 1, m);
      px(g, 15, i, 1, 1, m);
    }
  }
}

function dashBlock(g: G, t: ThemeColors) {
  hardBlock(g, t.hard, t.hardDark, t.hardLight);
  px(g, 2, 2, 12, 12, t.hard);
  const crack = [[3, 3], [4, 4], [5, 4], [6, 5], [7, 6], [7, 7], [8, 8], [9, 8], [10, 9], [11, 10], [12, 12], [5, 9], [4, 10], [3, 12], [10, 4], [11, 3]];
  for (const [x, y] of crack) px(g, x, y, 1, 1, '#1a1a1a');
  px(g, 9, 5, 3, 1, '#ffffff');
  px(g, 10, 4, 1, 3, '#ffffff');
}

function donut(g: G, shake: boolean) {
  const o = shake ? 1 : 0;
  px(g, o, 0, 16, 16, '#5a3010');
  px(g, 1 + o, 1, 14, 14, '#e8a860');
  px(g, 1 + o, 1, 14, 2, '#ffd8a0');
  px(g, 5 + o, 5, 6, 6, '#5a3010');
  px(g, 6 + o, 6, 4, 4, '#a06030');
}

function spring(frame: number): Cnv {
  const h = [16, 12, 9][frame];
  return tile((g) => {
    const y0 = 16 - h;
    px(g, 1, y0, 14, 3, '#e83030');
    px(g, 1, y0, 14, 1, '#ffffff');
    const coils = Math.max(1, Math.floor((h - 6) / 3));
    for (let i = 0; i < coils; i++) px(g, 3, y0 + 3 + i * 3, 10, 2, i % 2 ? '#c8c8d8' : '#8890a0');
    px(g, 1, 13, 14, 3, '#3a3a48');
    px(g, 1, 13, 14, 1, '#8890a0');
  });
}

function platformTile(theme: Theme): Cnv {
  const cols: Record<Theme, [string, string, string]> = {
    grass: ['#f0a030', '#8a4c08', '#ffe090'],
    cave: ['#c08040', '#5a3410', '#f0c080'],
    sky: ['#ffd23c', '#b08000', '#fff4b0'],
    snow: ['#8cd0ff', '#2a6aa8', '#ffffff'],
    castle: ['#a0a0b0', '#40404c', '#e0e0ec'],
  };
  const [m, d, l] = cols[theme];
  return tile((g) => {
    px(g, 0, 0, 48, 8, d);
    px(g, 1, 1, 46, 6, m);
    px(g, 1, 1, 46, 1, l);
    for (let x = 4; x < 48; x += 8) px(g, x, 3, 2, 2, d);
  }, 48, 8);
}

function thwomp(angry: boolean): Cnv {
  return tile((g) => {
    px(g, 1, 0, 22, 32, '#3a3a46');
    px(g, 2, 1, 20, 30, '#9898a8');
    px(g, 2, 1, 20, 2, '#d0d0dc');
    px(g, 2, 1, 2, 30, '#c0c0cc');
    px(g, 20, 1, 2, 30, '#6a6a78');
    for (let y = 4; y < 30; y += 6) {
      px(g, 0, y, 2, 3, '#d0d0dc');
      px(g, 22, y, 2, 3, '#d0d0dc');
    }
    px(g, 5, 7, 5, 2, '#202028');
    px(g, 14, 7, 5, 2, '#202028');
    if (angry) {
      px(g, 5, 6, 2, 1, '#202028');
      px(g, 17, 6, 2, 1, '#202028');
    }
    px(g, 5, 10, 5, 5, '#ffffff');
    px(g, 14, 10, 5, 5, '#ffffff');
    px(g, 7 + (angry ? 1 : 0), 11, 2, 3, '#e02020');
    px(g, 15 - (angry ? 1 : 0), 11, 2, 3, '#e02020');
    px(g, 5, 19, 14, 7, '#202028');
    for (let x = 6; x < 18; x += 3) {
      px(g, x, 19, 2, 3, '#ffffff');
      px(g, x, 23, 2, 3, '#ffffff');
    }
  }, 24, 32);
}

function castleImg(): Cnv {
  return tile((g) => {
    const M = '#c8611c';
    const D = '#3a1404';
    const L = '#f8b070';
    const brickRow = (y: number, x0: number, w: number) => {
      px(g, x0, y, w, 8, M);
      px(g, x0, y + 7, w, 1, D);
      for (let x = x0 + ((y / 8) % 2 ? 4 : 0); x < x0 + w; x += 8) px(g, x, y, 1, 7, D);
      px(g, x0, y, w, 1, L);
    };
    for (let y = 40; y < 96; y += 8) brickRow(y, 0, 96);
    for (let y = 8; y < 40; y += 8) brickRow(y, 24, 48);
    for (let i = 0; i < 6; i++) px(g, i * 16 + 2, 32, 10, 8, M);
    for (let i = 0; i < 3; i++) px(g, 24 + i * 16 + 3, 0, 10, 8, M);
    px(g, 38, 66, 20, 30, '#000000');
    px(g, 40, 62, 16, 4, '#000000');
    px(g, 44, 60, 8, 2, '#000000');
    px(g, 30, 16, 8, 12, '#000000');
    px(g, 58, 16, 8, 12, '#000000');
  }, 96, 96);
}

export function buildTiles(theme: Theme) {
  const t = THEME[theme];
  const p = (k: string) => `t_${theme}_${k}`;
  atlas.set(p('ground'), tile((g) => groundFill(g, t, theme)));
  atlas.set(p('ground_top'), tile((g) => groundTop(g, t, theme)));
  atlas.set(p('brick'), tile((g) => brick(g, t)));
  atlas.set(p('hard'), tile((g) => hardBlock(g, t.hard, t.hardDark, t.hardLight)));
  for (let i = 0; i < 3; i++) atlas.set(p('q' + i), tile((g) => qblock(g, i)));
  atlas.set(p('used'), tile((g) => qblock(g, 0, true)));
  for (const part of ['tl', 'tr', 'bl', 'br'] as const) atlas.set(p('pipe_' + part), tile((g) => pipePiece(g, t, part)));
  atlas.set(p('semi'), tile((g) => semi(g, theme)));
  atlas.set(p('dash'), tile((g) => dashBlock(g, t)));
  atlas.set(p('platform'), platformTile(theme));
}

export function buildCommonTiles() {
  atlas.set('spikes', tile(spikes));
  for (let f = 0; f < 2; f++) {
    atlas.set('lava_top' + f, tile((g) => lava(g, f, true)));
    atlas.set('lava' + f, tile((g) => lava(g, f, false)));
  }
  atlas.set('ice', tile(iceTile));
  atlas.set('switch_on', tile((g) => switchBlock(g, true)));
  atlas.set('switch_off', tile((g) => switchBlock(g, false)));
  atlas.set('red_on', tile((g) => colorBlock(g, 'red', true)));
  atlas.set('red_off', tile((g) => colorBlock(g, 'red', false)));
  atlas.set('blue_on', tile((g) => colorBlock(g, 'blue', true)));
  atlas.set('blue_off', tile((g) => colorBlock(g, 'blue', false)));
  atlas.set('donut', tile((g) => donut(g, false)));
  atlas.set('donut_shake', tile((g) => donut(g, true)));
  for (let i = 0; i < 3; i++) atlas.set('spring' + i, spring(i));
  atlas.set('thwomp', thwomp(false));
  atlas.set('thwomp_angry', thwomp(true));
  atlas.set('castle', castleImg());
}

export function buildAll(skin: string) {
  buildSprites();
  buildCommonTiles();
  for (const th of Object.keys(THEME) as Theme[]) buildTiles(th);
  buildHero(skin);
}

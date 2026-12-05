import type { LevelDef } from '../content/types.ts';
import { CHAR_TILE, T } from './tiles.ts';
import { TILE } from '../config.ts';

export interface Spawn {
  ch: string;
  tx: number;
  ty: number;
  idx: number;
}

export class Level {
  def: LevelDef;
  w: number;
  h: number;
  tiles: Uint8Array;
  spawns: Spawn[] = [];
  start = { tx: 2, ty: 12 };
  goal: { tx: number; ty: number } | null = null;
  checkpoints: { tx: number; ty: number }[] = [];
  pipes = new Map<number, { tx: number; ty: number }[]>();
  hints: { tx: number; text: string }[] = [];
  gateX: number | null = null;
  boss: { tx: number; ty: number } | null = null;
  areas: [number, number][] = [];
  multi = new Map<number, number>();
  starCoinCount = 0;

  constructor(def: LevelDef) {
    this.def = def;
    const rows = def.map;
    this.h = rows.length;
    this.w = Math.max(...rows.map((r) => r.length));
    this.tiles = new Uint8Array(this.w * this.h);
    const wallCols = new Set<number>();
    const hintCols: number[] = [];
    let starIdx = 0;
    for (let ty = 0; ty < this.h; ty++) {
      const row = rows[ty];
      for (let tx = 0; tx < this.w; tx++) {
        const ch = row[tx] ?? '.';
        if (ch === '.' || ch === ' ') continue;
        const t = CHAR_TILE[ch];
        if (t !== undefined) {
          this.tiles[ty * this.w + tx] = t;
          if (t === T.WALL) wallCols.add(tx);
          if (t === T.MULTICOIN) this.multi.set(ty * this.w + tx, 8);
          if (ch === 'e' || ch === 'E' || ch === 'C') this.spawns.push({ ch, tx, ty, idx: 0 });
          continue;
        }
        if (ch === '@') this.start = { tx, ty };
        else if (ch === 'G') this.goal = { tx, ty };
        else if (ch === 'K') this.checkpoints.push({ tx, ty });
        else if (ch === 'A') this.gateX = tx;
        else if (ch === 'Z') this.boss = { tx, ty };
        else if (ch === 'i') hintCols.push(tx);
        else if (ch >= '1' && ch <= '9') {
          const id = ch.charCodeAt(0) - 48;
          const arr = this.pipes.get(id) ?? [];
          arr.push({ tx, ty: ty + 1 });
          this.pipes.set(id, arr);
        } else {
          const sp: Spawn = { ch, tx, ty, idx: 0 };
          if (ch === '*') sp.idx = starIdx++;
          this.spawns.push(sp);
        }
      }
    }
    this.starCoinCount = starIdx;
    hintCols.sort((a, b) => a - b);
    const texts = def.hints ?? [];
    hintCols.forEach((tx, i) => {
      if (texts[i]) this.hints.push({ tx, text: texts[i] });
    });
    let a0 = 0;
    for (let x = 0; x < this.w; x++) {
      if (wallCols.has(x)) {
        if (x > a0) this.areas.push([a0, x - 1]);
        a0 = x + 1;
      }
    }
    if (a0 < this.w) this.areas.push([a0, this.w - 1]);
    if (!this.areas.length) this.areas.push([0, this.w - 1]);
    this.checkpoints.sort((a, b) => a.tx - b.tx);
  }

  get pxW() {
    return this.w * TILE;
  }
  get pxH() {
    return this.h * TILE;
  }

  get(tx: number, ty: number): number {
    if (tx < 0 || tx >= this.w) return T.WALL;
    if (ty < 0 || ty >= this.h) return T.EMPTY;
    return this.tiles[ty * this.w + tx];
  }

  set(tx: number, ty: number, t: number) {
    if (tx < 0 || tx >= this.w || ty < 0 || ty >= this.h) return;
    this.tiles[ty * this.w + tx] = t;
  }

  areaAt(px: number): [number, number] {
    const tx = Math.floor(px / TILE);
    for (const a of this.areas) if (tx >= a[0] && tx <= a[1]) return a;
    return this.areas[0];
  }
}

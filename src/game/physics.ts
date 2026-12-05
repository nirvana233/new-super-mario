import { TILE } from '../config.ts';
import { T } from './tiles.ts';

export interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  onGround: boolean;
}

export interface TileQuery {
  solidAt(tx: number, ty: number): boolean;
  semiAt(tx: number, ty: number): boolean;
  tileAt(tx: number, ty: number): number;
}

export interface MoveOpts {
  semi?: boolean;
  hidden?: boolean;
  corner?: number;
  onHead?: (tx: number, ty: number) => void;
  onSide?: (tx: number, ty: number, dir: number) => void;
}

export interface MoveResult {
  wallL: boolean;
  wallR: boolean;
  ceil: boolean;
  floorTile: number;
  landed: boolean;
}

const res: MoveResult = { wallL: false, wallR: false, ceil: false, floorTile: 0, landed: false };

export function moveBody(q: TileQuery, b: Body, dt: number, o: MoveOpts = {}): MoveResult {
  res.wallL = res.wallR = res.ceil = res.landed = false;
  res.floorTile = 0;
  const wasGround = b.onGround;
  const eps = 0.001;
  let nx = b.x + b.vx * dt;
  const ty0 = Math.floor(b.y / TILE);
  const ty1 = Math.floor((b.y + b.h - eps) / TILE);
  if (b.vx > 0) {
    const tx = Math.floor((nx + b.w - eps) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      if (q.solidAt(tx, ty)) {
        nx = tx * TILE - b.w;
        b.vx = 0;
        res.wallR = true;
        o.onSide?.(tx, ty, 1);
        break;
      }
    }
  } else if (b.vx < 0) {
    const tx = Math.floor(nx / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      if (q.solidAt(tx, ty)) {
        nx = (tx + 1) * TILE;
        b.vx = 0;
        res.wallL = true;
        o.onSide?.(tx, ty, -1);
        break;
      }
    }
  }
  b.x = nx;
  let ny = b.y + b.vy * dt;
  const tx0 = Math.floor(b.x / TILE);
  const tx1 = Math.floor((b.x + b.w - eps) / TILE);
  b.onGround = false;
  if (b.vy >= 0) {
    const prevBottom = b.y + b.h;
    const ty = Math.floor((ny + b.h - eps) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      const solid = q.solidAt(tx, ty);
      if (solid || (o.semi && q.semiAt(tx, ty) && prevBottom <= ty * TILE + 0.5)) {
        ny = ty * TILE - b.h;
        b.vy = 0;
        b.onGround = true;
        res.floorTile = q.tileAt(tx, ty);
        if (res.floorTile !== T.ICE) {
          for (let t2 = tx + 1; t2 <= tx1; t2++) if (q.solidAt(t2, ty) && q.tileAt(t2, ty) !== T.ICE) res.floorTile = q.tileAt(t2, ty);
        }
        break;
      }
    }
  } else {
    const ty = Math.floor(ny / TILE);
    let hits = 0;
    let hitTx = -1;
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = q.tileAt(tx, ty);
      if (q.solidAt(tx, ty) || (o.hidden && (t === T.HIDDEN_COIN || t === T.HIDDEN_POWER))) {
        hits++;
        if (hitTx < 0) hitTx = tx;
      }
    }
    if (hits) {
      let corrected = false;
      if (o.corner && hits === 1 && tx0 !== tx1) {
        const push = hitTx === tx0 ? (tx0 + 1) * TILE - b.x : -(b.x + b.w - tx1 * TILE);
        if (Math.abs(push) <= o.corner && boxFree(q, b.x + push, ny, b.w, b.h)) {
          b.x += push;
          corrected = true;
        }
      }
      if (!corrected) {
        ny = (ty + 1) * TILE;
        b.vy = 0;
        res.ceil = true;
        if (o.onHead) {
          const cx = b.x + b.w / 2;
          const order: number[] = [];
          for (let tx = tx0; tx <= tx1; tx++) order.push(tx);
          order.sort((a, c) => Math.abs((a + 0.5) * TILE - cx) - Math.abs((c + 0.5) * TILE - cx));
          for (const tx of order) {
            const t = q.tileAt(tx, ty);
            if (q.solidAt(tx, ty) || (o.hidden && (t === T.HIDDEN_COIN || t === T.HIDDEN_POWER))) {
              o.onHead(tx, ty);
              break;
            }
          }
        }
      }
    }
  }
  b.y = ny;
  res.landed = b.onGround && !wasGround;
  return res;
}

export function boxFree(q: TileQuery, x: number, y: number, w: number, h: number): boolean {
  const eps = 0.001;
  for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + h - eps) / TILE); ty++)
    for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - eps) / TILE); tx++) if (q.solidAt(tx, ty)) return false;
  return true;
}

export function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

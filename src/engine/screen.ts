import { VIEW_H, VIEW_W_MAX, VIEW_W_MIN } from '../config.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  cssW: number;
  cssH: number;
  portrait: boolean;
  viewW: number;
  viewH: number;
  scale: number;
  game: Rect;
  panel: Rect | null;
  safe: { top: number; right: number; bottom: number; left: number };
}

function readSafe() {
  const el = document.getElementById('safe-probe');
  if (!el) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(el);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

export function computeLayout(): Layout {
  const vv = window.visualViewport;
  const cssW = Math.round(vv ? vv.width : window.innerWidth);
  const cssH = Math.round(vv ? vv.height : window.innerHeight);
  const safe = readSafe();
  const portrait = cssH > cssW * 1.05;
  const viewH = VIEW_H;
  if (!portrait) {
    const aw = cssW - safe.left - safe.right;
    const ah = cssH;
    let scale = ah / viewH;
    let viewW = Math.round(aw / scale);
    if (viewW < VIEW_W_MIN) {
      viewW = VIEW_W_MIN;
      scale = aw / viewW;
    } else if (viewW > VIEW_W_MAX) viewW = VIEW_W_MAX;
    const gw = viewW * scale;
    const gh = viewH * scale;
    return {
      cssW, cssH, portrait, viewW, viewH, scale, safe, panel: null,
      game: { x: safe.left + (aw - gw) / 2, y: (ah - gh) / 2, w: gw, h: gh },
    };
  }
  const aw = cssW;
  const top = safe.top;
  let viewW = VIEW_W_MIN;
  let scale = aw / viewW;
  const maxH = (cssH - top) * 0.56;
  if (viewH * scale > maxH) {
    scale = maxH / viewH;
    viewW = Math.min(VIEW_W_MAX, Math.max(VIEW_W_MIN, Math.round(aw / scale)));
  }
  const gw = viewW * scale;
  const gh = viewH * scale;
  const game = { x: (aw - gw) / 2, y: top, w: gw, h: gh };
  const panel = { x: 0, y: game.y + gh, w: cssW, h: cssH - (game.y + gh) };
  return { cssW, cssH, portrait, viewW, viewH, scale, safe, game, panel };
}

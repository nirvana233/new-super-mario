import { atlas } from '../gfx/atlas.ts';
import { drawText } from '../gfx/font.ts';
import type { World } from './world.ts';

const pad = (n: number, l: number) => String(Math.floor(n)).padStart(l, '0');

export function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function drawHud(g: CanvasRenderingContext2D, w: World) {
  const s = w.session;
  if (s.kind === 'demo') return;
  g.drawImage(atlas.get('icon_coin'), 6, 6);
  drawText(g, '×' + pad(w.coins, 2), 16, 7);
  drawText(g, pad(w.score, 7), 6, 18, { color: '#e8e8f0' });
  let x = 52;
  if (s.kind === 'campaign' && w.level.starCoinCount > 0) {
    for (let i = 0; i < 3; i++) g.drawImage(atlas.get(w.starCoins[i] ? 'icon_star' : 'icon_star_empty'), x + i * 10, 6);
    x += 34;
  }
  if (s.kind === 'endless' || s.kind === 'daily') {
    for (let i = 0; i < s.maxHearts; i++) g.drawImage(atlas.get(i < s.hearts ? 'heart' : 'heart_empty'), x + i * 9, 6);
  }
  const cx = Math.round(w.vw / 2);
  g.drawImage(atlas.get('icon_clock'), cx - 26, 6);
  drawText(g, fmtTime(w.time), cx - 16, 7);
  if (s.label) drawText(g, s.label, cx, 18, { align: 'center', color: '#ffe890' });
  const b = w.boss;
  if (b && w.gateClosed && !b.defeated) {
    const bw = 110;
    const bx = cx - bw / 2;
    const by = 30;
    g.fillStyle = '#000000';
    g.fillRect(bx - 1, by - 1, bw + 2, 7);
    g.fillStyle = '#5a1010';
    g.fillRect(bx, by, bw, 5);
    g.fillStyle = b.inv > 0 && Math.floor(w.realTime * 20) % 2 ? '#ffffff' : '#ff3c3c';
    g.fillRect(bx, by, Math.max(0, Math.round((bw * b.hp) / b.maxHp)), 5);
    g.fillStyle = '#ffb0b0';
    g.fillRect(bx, by, Math.max(0, Math.round((bw * b.hp) / b.maxHp)), 1);
    drawText(g, 'BOSS', bx - 28, by - 1, { color: '#ff8080' });
    const sx = b.cx - w.camX;
    if (sx < 0 || sx > w.vw) {
      const right = sx > w.vw;
      const ax = right ? w.vw - 4 : 4;
      const ay = Math.max(44, Math.min(w.vh - 12, Math.round(b.cy - w.camY)));
      const pulse = Math.floor(w.realTime * 6) % 2 ? 1 : 0;
      g.fillStyle = '#000000';
      g.beginPath();
      g.moveTo(ax + (right ? 1 : -1), ay);
      g.lineTo(ax + (right ? -11 : 11) - (right ? pulse : -pulse), ay - 8);
      g.lineTo(ax + (right ? -11 : 11) - (right ? pulse : -pulse), ay + 8);
      g.fill();
      g.fillStyle = '#ff3c3c';
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(ax + (right ? -9 : 9) - (right ? pulse : -pulse), ay - 6);
      g.lineTo(ax + (right ? -9 : 9) - (right ? pulse : -pulse), ay + 6);
      g.fill();
    }
  }
  const p = w.player;
  if (p.maxDashes > 1 || p.airJumps > 0) {
    let px = 6;
    for (let i = 0; i < p.maxDashes; i++) {
      g.fillStyle = i < p.dashes ? '#7ae8ff' : '#304050';
      g.fillRect(px, 28, 5, 3);
      px += 7;
    }
  }
}

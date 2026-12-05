import { atlas } from './atlas.ts';
import { drawText } from './font.ts';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  g: number;
  kind: 0 | 1 | 2 | 3 | 4 | 5;
  spr?: string;
  text?: string;
  rot?: number;
}

export class Particles {
  list: Particle[] = [];
  max = 400;

  add(p: Partial<Particle> & { x: number; y: number }) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ vx: 0, vy: 0, life: 0.5, max: p.life ?? 0.5, size: 2, color: '#fff', g: 0, kind: 0, ...p });
  }

  dust(x: number, y: number, n = 3, color = '#f0f0f0') {
    for (let i = 0; i < n; i++)
      this.add({ x: x + (Math.random() - 0.5) * 6, y: y - Math.random() * 2, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 25, life: 0.3 + Math.random() * 0.2, size: 2 + Math.random() * 2, color, kind: 1 });
  }

  burst(x: number, y: number, n: number, colors: string[], speed = 120, g = 300, life = 0.6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3, life: life * (0.6 + Math.random() * 0.5), size: 2, color: colors[i % colors.length], g });
    }
  }

  sparkle(x: number, y: number, n = 6, color = '#fff8a0') {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.add({ x, y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, life: 0.4, size: 2, color, kind: 2 });
    }
  }

  debris(x: number, y: number, spr: string) {
    const v = [[-90, -300], [90, -300], [-70, -200], [70, -200]];
    v.forEach(([vx, vy], i) => this.add({ x: x + (i % 2) * 8, y: y + Math.floor(i / 2) * 8, vx, vy, g: 900, life: 1.2, kind: 3, spr, rot: 0 }));
  }

  text(x: number, y: number, text: string, color = '#ffffff') {
    this.add({ x, y, vy: -40, life: 0.8, kind: 4, text, color });
  }

  ring(x: number, y: number, color = '#ffffff', size = 24) {
    this.add({ x, y, life: 0.35, kind: 5, size, color });
  }

  update(dt: number) {
    const L = this.list;
    let j = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 1) {
        p.vx *= 0.9;
        p.vy *= 0.9;
      }
      if (p.kind === 3 && p.rot !== undefined) p.rot += dt * 12;
      if (p.kind === 4 && p.vy < 0) p.vy *= 0.94;
      L[j++] = p;
    }
    L.length = j;
  }

  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    for (const p of this.list) {
      const t = p.life / p.max;
      const x = Math.round(p.x - cx);
      const y = Math.round(p.y - cy);
      if (p.kind === 4) {
        drawText(g, p.text ?? '', x, y, { color: p.color, align: 'center' });
        continue;
      }
      if (p.kind === 3 && p.spr) {
        const src = atlas.get(p.spr);
        g.save();
        g.translate(x + 4, y + 4);
        g.rotate(p.rot ?? 0);
        g.drawImage(src, 0, 0, 8, 8, -4, -4, 8, 8);
        g.restore();
        continue;
      }
      if (p.kind === 5) {
        const r = p.size * (1 - t) + 4;
        g.strokeStyle = p.color;
        g.globalAlpha = t;
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(x, y, r, r * 0.4, 0, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
        continue;
      }
      g.globalAlpha = p.kind === 1 ? t * 0.8 : Math.min(1, t * 2);
      g.fillStyle = p.color;
      const s = p.kind === 1 ? Math.max(1, Math.round(p.size * (0.5 + t * 0.5))) : Math.round(p.size);
      if (p.kind === 2) {
        g.fillRect(x - 1, y, 3, 1);
        g.fillRect(x, y - 1, 1, 3);
      } else g.fillRect(x - (s >> 1), y - (s >> 1), s, s);
    }
    g.globalAlpha = 1;
  }
}

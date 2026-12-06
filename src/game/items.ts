import { TILE } from '../config.ts';
import { sfx } from '../engine/audio.ts';
import { Enemy, Entity } from './entity.ts';
import { overlap } from './physics.ts';
import type { Player, Power } from './player.ts';
import type { World } from './world.ts';

export class CoinPop extends Entity {
  constructor(world: World, x: number, y: number) {
    super(world, x, y, 16, 16);
    this.vy = -330;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    this.vy += 900 * dt;
    this.y += this.vy * dt;
    if (this.t > 0.55) {
      this.dead = true;
      this.world.particles.sparkle(this.cx, this.cy, 5);
    }
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const c = this.world.sprite('coin', false);
    const s = Math.abs(Math.cos(this.t * 14));
    const w = Math.max(2, Math.round(16 * s));
    g.drawImage(c, Math.round(this.x + (16 - w) / 2 - cx), Math.round(this.y - cy), w, 16);
  }
}

export type ItemKind = 'mushroom' | 'fire' | 'ice' | 'prop' | 'star';

export class PowerItem extends Entity {
  kind: ItemKind;
  emerge = 0.6;
  startY: number;
  constructor(world: World, tx: number, ty: number, kind: ItemKind, fromBlock = true) {
    super(world, tx * TILE + 1, ty * TILE + 1, 14, 15);
    this.kind = kind;
    this.startY = this.y;
    this.facing = 1;
    this.behind = fromBlock;
    this.alwaysActive = true;
    if (!fromBlock) this.emerge = 0;
  }
  update(dt: number) {
    this.t += dt;
    if (this.emerge > 0) {
      this.emerge -= dt;
      this.y = this.startY - 16 * (1 - Math.max(0, this.emerge) / 0.6);
      if (this.emerge <= 0) {
        this.behind = false;
        if (this.kind === 'star') this.vy = -250;
      }
      return;
    }
    if (this.kind === 'fire' || this.kind === 'ice') return;
    this.vy = Math.min(400, this.vy + 900 * dt);
    this.vx = this.facing * (this.kind === 'star' ? 85 : 62);
    const r = this.move(dt, { semi: true });
    if (r.wallL) this.facing = 1;
    if (r.wallR) this.facing = -1;
    if (this.kind === 'star' && this.onGround) this.vy = -300;
    if (this.y > this.world.level.pxH + 32) this.dead = true;
  }
  touchPlayer(p: Player) {
    if (this.emerge > 0.25) return;
    this.dead = true;
    if (this.kind === 'star') p.giveStar();
    else {
      const map: Record<string, Power> = { mushroom: 'big', fire: 'fire', ice: 'ice', prop: 'prop' };
      p.givePower(map[this.kind]);
    }
    this.world.addScore(1000, this.cx, this.y);
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    let name: string = this.kind;
    if (this.kind === 'fire') name = Math.floor(this.t * 8) % 2 ? 'flower_fire2' : 'flower_fire';
    else if (this.kind === 'ice') name = Math.floor(this.t * 8) % 2 ? 'flower_ice2' : 'flower_ice';
    else if (this.kind === 'star') name = ['star', 'star1', 'star2'][Math.floor(this.t * 12) % 3];
    else if (this.kind === 'prop') name = 'propshroom';
    this.spr(g, name, cx, cy, false);
  }
}

export class StarCoin extends Entity {
  idx: number;
  constructor(world: World, tx: number, ty: number, idx: number) {
    super(world, tx * TILE, ty * TILE, 16, 16);
    this.idx = idx;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
  }
  touchPlayer(_p: Player) {
    this.dead = true;
    this.world.collectStarCoin(this.idx, this.cx, this.cy);
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const bob = Math.round(Math.sin(this.t * 3) * 2);
    const c = this.world.sprite('starcoin', false);
    const s = Math.abs(Math.cos(this.t * 2.2));
    const w = Math.max(3, Math.round(16 * (0.35 + 0.65 * s)));
    g.drawImage(c, Math.round(this.x + (16 - w) / 2 - cx), Math.round(this.y - cy + bob), w, 16);
  }
}

export class Crystal extends Entity {
  cool = 0;
  constructor(world: World, tx: number, ty: number) {
    super(world, tx * TILE + 2, ty * TILE + 1, 12, 13);
  }
  update(dt: number) {
    this.t += dt;
    if (this.cool > 0) this.cool -= dt;
  }
  touchPlayer(p: Player) {
    if (this.cool > 0 || p.dashes >= p.maxDashes) return;
    p.dashes = p.maxDashes;
    p.airJumpsLeft = p.airJumps;
    this.cool = 2.5;
    sfx('crystal');
    this.world.particles.sparkle(this.cx, this.cy, 8, '#b4f0ff');
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const bob = Math.round(Math.sin(this.t * 4) * 2);
    g.drawImage(this.world.sprite(this.cool > 0 ? 'crystal_used' : 'crystal', false), Math.round(this.x - 2 - cx), Math.round(this.y - 1 - cy + bob));
  }
}

export class Spring extends Entity {
  squash = 0;
  constructor(world: World, tx: number, ty: number) {
    super(world, tx * TILE, ty * TILE, 16, 16);
    this.solidTop = true;
  }
  update(dt: number) {
    if (this.squash > 0) this.squash -= dt;
  }
  onLand(p: Player) {
    this.squash = 0.18;
    p.springLaunch();
    sfx('spring');
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const f = this.squash > 0.12 ? 2 : this.squash > 0 ? 1 : 0;
    g.drawImage(this.world.sprite('spring' + f, false), Math.round(this.x - cx), Math.round(this.y - cy));
  }
}

export class Checkpoint extends Entity {
  on = false;
  idx: number;
  constructor(world: World, tx: number, ty: number, idx: number, on: boolean) {
    super(world, tx * TILE + 4, ty * TILE - 16, 8, 32);
    this.idx = idx;
    this.on = on;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
  }
  touchPlayer(_p: Player) {
    if (this.on) return;
    this.on = true;
    this.world.reachCheckpoint(this.idx);
    sfx('checkpoint');
    this.world.particles.sparkle(this.cx, this.y + 4, 10, '#80ff80');
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const x = Math.round(this.x + 3 - cx);
    const y = Math.round(this.y - cy);
    g.fillStyle = '#404048';
    g.fillRect(x, y, 2, 32);
    g.fillStyle = '#d0d0d8';
    g.fillRect(x, y, 1, 32);
    g.fillStyle = '#ffd418';
    g.fillRect(x - 1, y - 3, 4, 4);
    const wave = Math.round(Math.sin(this.t * 6) * 1);
    g.fillStyle = this.on ? '#30c040' : '#e83030';
    g.beginPath();
    g.moveTo(x + 2, y + 1);
    g.lineTo(x + 15, y + 5 + wave);
    g.lineTo(x + 2, y + 10);
    g.fill();
    if (this.on) {
      g.fillStyle = '#ffffff';
      g.fillRect(x + 5, y + 4, 3, 3);
    }
    g.fillStyle = '#505058';
    g.fillRect(x - 3, y + 30, 8, 2);
  }
}

export class BigStar extends Entity {
  constructor(world: World, x: number, y: number) {
    super(world, x - 12, y - 12, 24, 24);
    this.alwaysActive = true;
    this.vy = 40;
  }
  update(dt: number) {
    this.t += dt;
    if (this.t < 1.2) this.y += this.vy * dt;
    if (Math.random() < 0.3) this.world.particles.add({ x: this.cx + (Math.random() - 0.5) * 24, y: this.cy + (Math.random() - 0.5) * 24, life: 0.5, kind: 2, color: '#fff8a0' });
  }
  touchPlayer(_p: Player) {
    if (this.t < 0.6) return;
    this.dead = true;
    this.world.bossStarCollected();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const c = this.world.sprite(['star', 'star1', 'star2'][Math.floor(this.t * 10) % 3], false);
    const bob = Math.sin(this.t * 3) * 3;
    g.drawImage(c, Math.round(this.x - cx - 4), Math.round(this.y - cy + bob - 4), 32, 32);
  }
}

export class MovingPlatform extends Entity {
  ox: number;
  oy: number;
  ex: number;
  ey: number;
  period: number;
  constructor(world: World, tx: number, ty: number, vertical: boolean) {
    super(world, tx * TILE, ty * TILE + 4, 48, 8);
    this.solidTop = true;
    this.ox = this.x;
    this.oy = this.y;
    this.ex = vertical ? this.x : this.x + 5 * TILE;
    this.ey = vertical ? this.y - 5 * TILE : this.y;
    this.period = 4.2;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    const k = (1 - Math.cos((this.t / this.period) * Math.PI * 2)) / 2;
    const nx = this.ox + (this.ex - this.ox) * k;
    const ny = this.oy + (this.ey - this.oy) * k;
    this.dx = nx - this.x;
    this.dy = ny - this.y;
    this.x = nx;
    this.y = ny;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    g.drawImage(this.world.sprite(`t_${this.world.theme}_platform`, false), Math.round(this.x - cx), Math.round(this.y - cy));
  }
}

export class Donut extends Entity {
  ox: number;
  oy: number;
  stand = 0;
  falling = false;
  respawn = 0;
  constructor(world: World, tx: number, ty: number) {
    super(world, tx * TILE, ty * TILE, 16, 16);
    this.ox = this.x;
    this.oy = this.y;
    this.solidTop = true;
    this.alwaysActive = true;
  }
  onStand(dt: number) {
    if (!this.falling) this.stand += dt;
  }
  update(dt: number) {
    this.t += dt;
    const prevY = this.y;
    if (this.respawn > 0) {
      this.respawn -= dt;
      if (this.respawn <= 0) {
        this.x = this.ox;
        this.y = this.oy;
        this.falling = false;
        this.stand = 0;
        this.vy = 0;
        this.solidTop = true;
      }
      this.dy = 0;
      return;
    }
    if (!this.falling && this.stand > 0.45) {
      this.falling = true;
      this.vy = 30;
    }
    if (this.falling) {
      this.vy = Math.min(300, this.vy + 500 * dt);
      this.y += this.vy * dt;
      if (this.y > this.world.level.pxH + 32) {
        this.respawn = 3;
        this.solidTop = false;
      }
    } else if (this.stand > 0 && !this.world.player.standingOn(this)) this.stand = Math.max(0, this.stand - dt * 0.5);
    this.dy = this.y - prevY;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.respawn > 0) return;
    const shake = this.stand > 0.15 && !this.falling;
    g.drawImage(this.world.sprite(shake && Math.floor(this.t * 30) % 2 ? 'donut_shake' : 'donut', false), Math.round(this.x - cx), Math.round(this.y - cy));
  }
}

export class FrozenBlock extends Entity {
  victim: Enemy;
  life = 6;
  constructor(world: World, e: Enemy) {
    const w = Math.max(16, Math.ceil(e.w / 16) * 16);
    const h = Math.max(16, Math.ceil(e.h / 16) * 16);
    super(world, e.cx - w / 2, e.bottom - h, w, h);
    this.victim = e;
    this.solidTop = true;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    this.life -= dt;
    const prevY = this.y;
    this.vy = Math.min(360, this.vy + 900 * dt);
    this.vx = 0;
    this.move(dt, { semi: true });
    this.dy = this.y - prevY;
    if (this.y > this.world.level.pxH + 32) {
      this.dead = true;
      this.victim.dead = true;
      return;
    }
    if (this.life <= 0) {
      this.dead = true;
      const v = this.victim;
      v.frozen = false;
      v.x = this.cx - v.w / 2;
      v.y = this.bottom - v.h;
      v.vy = 0;
      this.world.particles.burst(this.cx, this.cy, 8, ['#b4f0ff', '#ffffff'], 80, 300, 0.4);
    }
  }
  shatter() {
    if (this.dead) return;
    this.dead = true;
    this.victim.dead = true;
    this.world.particles.burst(this.cx, this.cy, 14, ['#b4f0ff', '#ffffff', '#58b0e8'], 160, 500, 0.6);
    this.world.addScore(this.victim.score, this.cx, this.y);
    this.world.stat('kills');
    sfx('shatter');
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const v = this.victim;
    const ox = this.life < 1.5 ? (Math.floor(this.t * 20) % 2 ? 1 : -1) : 0;
    v.x = this.cx - v.w / 2 + ox;
    v.y = this.bottom - v.h;
    g.globalAlpha = 0.85;
    v.draw(g, cx, cy);
    g.globalAlpha = 1;
    const ib = this.world.sprite('ice_block', false);
    g.drawImage(ib, Math.round(this.x - cx + ox), Math.round(this.y - cy), this.w, this.h);
  }
}

export class Shot extends Entity {
  ice: boolean;
  bounces = 0;
  pierce: boolean;
  constructor(world: World, x: number, y: number, dir: number, ice: boolean, pierce = false) {
    super(world, x, y, 8, 8);
    this.ice = ice;
    this.pierce = pierce;
    this.vx = dir * (ice ? 200 : 240);
    this.vy = ice ? -60 : 120;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    this.vy = Math.min(320, this.vy + (this.ice ? 700 : 900) * dt);
    const vx = this.vx;
    const r = this.move(dt, { semi: true });
    if (r.wallL || r.wallR || r.ceil) return this.pop();
    this.vx = vx;
    if (this.onGround) {
      this.vy = this.ice ? -130 : -150;
      this.bounces++;
      if (this.ice && this.bounces > 2) return this.pop();
    }
    const w = this.world;
    if (this.x < w.camX - 16 || this.x > w.camX + w.vw + 16 || this.y > w.level.pxH) this.dead = true;
    for (const e of w.entities) {
      if (e === this || e.dead) continue;
      if (e instanceof FrozenBlock && overlap(this, e)) {
        if (!this.ice) e.shatter();
        return this.pop();
      }
      if (!(e instanceof Enemy) || e.dying || e.frozen || !e.active) continue;
      if (overlap(this, e)) {
        const hit = e.hit(this.ice ? 'ice' : 'fire');
        if (!hit) return this.pop();
        if (!this.pierce) return this.pop();
      }
    }
    const boss = w.boss;
    if (boss && !boss.defeated && overlap(this, boss)) {
      boss.shotHit(this.ice);
      return this.pop();
    }
  }
  pop() {
    this.dead = true;
    this.world.particles.burst(this.cx, this.cy, 5, this.ice ? ['#b4f0ff', '#ffffff'] : ['#ffd418', '#ff7a10'], 60, 0, 0.25);
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const c = this.world.sprite(this.ice ? 'iceball' : 'fireball', false);
    g.save();
    g.translate(Math.round(this.x + 4 - cx), Math.round(this.y + 4 - cy));
    g.rotate(Math.floor(this.t * 16) * (Math.PI / 2));
    g.drawImage(c, -4, -4);
    g.restore();
  }
}


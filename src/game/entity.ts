import { TILE } from '../config.ts';
import { moveBody, type MoveOpts, type MoveResult } from './physics.ts';
import type { World } from './world.ts';
import type { Player } from './player.ts';

export type HitKind = 'stomp' | 'fire' | 'ice' | 'shell' | 'star' | 'dash' | 'pound' | 'bump' | 'shock' | 'lava';

export class Entity {
  world: World;
  x: number;
  y: number;
  w: number;
  h: number;
  vx = 0;
  vy = 0;
  onGround = false;
  dead = false;
  active = false;
  behind = false;
  solidTop = false;
  enemy = false;
  facing = -1;
  t = 0;
  dx = 0;
  dy = 0;
  alwaysActive = false;

  constructor(world: World, x: number, y: number, w: number, h: number) {
    this.world = world;
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
  }
  get cx() {
    return this.x + this.w / 2;
  }
  get cy() {
    return this.y + this.h / 2;
  }
  get bottom() {
    return this.y + this.h;
  }
  get right() {
    return this.x + this.w;
  }
  update(_dt: number) {}
  draw(_g: CanvasRenderingContext2D, _cx: number, _cy: number) {}
  touchPlayer(_p: Player) {}
  move(dt: number, o: MoveOpts = {}): MoveResult {
    return moveBody(this.world, this, dt, o);
  }
  spr(g: CanvasRenderingContext2D, name: string, cx: number, cy: number, flip = false, ox = 0, oy = 0) {
    const c = this.world.sprite(name, flip);
    g.drawImage(c, Math.round(this.x + (this.w - c.width) / 2 - cx + ox), Math.round(this.y + this.h - c.height - cy + oy));
  }
}

export class Enemy extends Entity {
  enemy = true;
  stompable = true;
  dying = false;
  frozen = false;
  score = 100;
  freezable = true;
  immune: Partial<Record<HitKind, boolean>> = {};
  spiky = false;
  dyingRot = 0;

  hit(kind: HitKind): boolean {
    if (this.immune[kind] || this.dying) return false;
    if (kind === 'ice' && this.freezable) {
      this.world.freeze(this);
      return true;
    }
    this.kill(kind);
    return true;
  }

  stomp(_p: Player) {
    this.kill('stomp');
  }

  kill(kind: HitKind) {
    if (this.dying) return;
    this.dying = true;
    this.vy = -260;
    this.vx = (Math.random() < 0.5 ? -1 : 1) * 50;
    this.world.onEnemyKilled(this, kind);
  }

  touchPlayer(p: Player) {
    p.hurt();
  }

  updateDying(dt: number) {
    this.vy += 900 * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.dyingRot += dt * 8;
    if (this.y > this.world.level.pxH + 48) this.dead = true;
  }

  gravity(dt: number, g = 1100, max = 360) {
    this.vy = Math.min(max, this.vy + g * dt);
  }

  walk(dt: number, speed: number, ledgeTurn: boolean) {
    this.gravity(dt);
    this.vx = this.facing * speed;
    const r = this.move(dt, { semi: true });
    if (r.wallL) this.facing = 1;
    if (r.wallR) this.facing = -1;
    if (ledgeTurn && this.onGround) {
      const fx = this.facing > 0 ? this.x + this.w + 1 : this.x - 1;
      const tx = Math.floor(fx / TILE);
      const ty = Math.floor((this.y + this.h + 2) / TILE);
      if (!this.world.solidAt(tx, ty) && !this.world.semiAt(tx, ty)) this.facing = -this.facing;
    }
  }

  drawDying(g: CanvasRenderingContext2D, name: string, cx: number, cy: number) {
    const c = this.world.sprite(name, this.facing > 0);
    g.save();
    g.translate(Math.round(this.cx - cx), Math.round(this.cy - cy));
    g.scale(1, -1);
    g.drawImage(c, -c.width / 2, -c.height / 2);
    g.restore();
  }
}

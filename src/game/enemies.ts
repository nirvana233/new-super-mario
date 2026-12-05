import { TILE } from '../config.ts';
import { sfx } from '../engine/audio.ts';
import { Enemy, Entity, type HitKind } from './entity.ts';
import { overlap } from './physics.ts';
import type { Player } from './player.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';

export class Goomba extends Enemy {
  flat = 0;
  speed = 32;
  constructor(world: World, x: number, y: number) {
    super(world, x + 1, y + 2, 14, 14);
    this.score = 100;
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    if (this.flat > 0) {
      this.flat -= dt;
      if (this.flat <= 0) this.dead = true;
      return;
    }
    this.walk(dt, this.speed, false);
  }
  stomp(_p: Player) {
    this.flat = 0.5;
    this.dying = false;
    this.world.onEnemyKilled(this, 'stomp');
  }
  touchPlayer(p: Player) {
    if (this.flat > 0) return;
    p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const th = this.world.theme;
    const suffix = th === 'cave' || th === 'snow' || th === 'castle' ? '_' + th : '';
    if (this.dying) return this.drawDying(g, 'goomba' + suffix, cx, cy);
    if (this.flat > 0) return this.spr(g, (suffix ? 'goomba_flat' + suffix : 'goomba_flat'), cx, cy);
    this.spr(g, 'goomba' + suffix, cx, cy, Math.floor(this.t * 6) % 2 === 1);
  }
}

export class Koopa extends Enemy {
  state: 'walk' | 'shell' | 'slide' = 'walk';
  wings: boolean;
  shellTime = 0;
  kickGrace = 0;
  combo = 0;
  variant: '' | '_ice' | '_green';
  constructor(world: World, x: number, y: number, wings = false, variant: '' | '_ice' | '_green' = '') {
    super(world, x + 1, y - 6, 14, 22);
    this.wings = wings;
    this.variant = variant;
    this.score = 200;
  }
  setShell() {
    if (this.state === 'walk') {
      const b = this.bottom;
      this.h = 14;
      this.y = b - 14;
    }
    this.state = 'shell';
    this.vx = 0;
    this.shellTime = 0;
    this.combo = 0;
  }
  kick(dir: number) {
    this.state = 'slide';
    this.facing = dir;
    this.vx = dir * 230;
    this.kickGrace = 0.18;
    this.combo = 0;
    sfx('kick');
    this.world.addScore(400, this.cx, this.y);
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    this.kickGrace = Math.max(0, this.kickGrace - dt);
    if (this.state === 'walk') {
      if (this.wings) {
        this.gravity(dt, 700);
        this.vx = this.facing * 30;
        const r = this.move(dt, { semi: true });
        if (r.wallL) this.facing = 1;
        if (r.wallR) this.facing = -1;
        if (this.onGround) this.vy = -280;
      } else this.walk(dt, 30, true);
      const p = this.world.player;
      if (this.onGround && Math.abs(p.cx - this.cx) > 4 && this.t % 2 < dt) this.facing = p.cx < this.cx ? -1 : 1;
    } else if (this.state === 'shell') {
      this.gravity(dt);
      this.vx = 0;
      this.move(dt, { semi: true });
      this.shellTime += dt;
      if (this.shellTime > 7) {
        this.state = 'walk';
        const b = this.bottom;
        this.h = 22;
        this.y = b - 22;
      }
    } else {
      this.gravity(dt);
      this.vx = this.facing * 230;
      const r = this.move(dt, {
        semi: true,
        onSide: (tx, ty) => this.world.bumpTile(tx, ty, 'shell'),
      });
      if (r.wallL) {
        this.facing = 1;
        sfx('bump');
      }
      if (r.wallR) {
        this.facing = -1;
        sfx('bump');
      }
      for (const e of this.world.entities) {
        if (e === this || !(e instanceof Enemy) || e.dying || e.frozen || !e.active) continue;
        if (overlap(this, e)) {
          if (e instanceof Koopa && e.state === 'slide') {
            this.kill('shell');
            e.kill('shell');
            continue;
          }
          if (e.hit('shell')) {
            this.combo++;
            this.world.addScore([500, 800, 1000, 2000, 4000, 5000, 8000][Math.min(6, this.combo - 1)], e.cx, e.y);
          }
        }
      }
      if (this.y > this.world.level.pxH + 32) this.dead = true;
    }
  }
  stomp(p: Player) {
    if (this.state === 'walk') {
      if (this.wings) {
        this.wings = false;
        this.world.onEnemyKilled(this, 'stomp', true);
        return;
      }
      this.setShell();
      this.world.onEnemyKilled(this, 'stomp', true);
    } else if (this.state === 'slide') {
      this.setShell();
      this.world.onEnemyKilled(this, 'stomp', true);
    } else this.kick(p.cx < this.cx ? 1 : -1);
  }
  touchPlayer(p: Player) {
    if (this.state === 'shell') {
      this.kick(p.cx < this.cx ? 1 : -1);
      return;
    }
    if (this.state === 'slide' && this.kickGrace > 0) return;
    p.hurt();
  }
  hit(kind: HitKind): boolean {
    if ((kind === 'dash' || kind === 'shock' || kind === 'bump') && this.state === 'walk') {
      if (kind === 'dash' || kind === 'bump') {
        this.kill(kind);
        return true;
      }
      this.wings = false;
      this.setShell();
      this.vy = -180;
      sfx('kick');
      return true;
    }
    if (kind === 'dash' && this.state === 'shell') {
      this.kick(this.world.player.cx < this.cx ? 1 : -1);
      return true;
    }
    return super.hit(kind);
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const v = this.variant;
    if (this.dying) return this.drawDying(g, 'shell' + v, cx, cy);
    if (this.state !== 'walk') {
      const shake = this.state === 'shell' && this.shellTime > 5.5 ? (Math.floor(this.t * 20) % 2 ? 1 : -1) : 0;
      return this.spr(g, 'shell' + v, cx, cy, false, shake, 1);
    }
    const f = Math.floor(this.t * 5) % 2 ? 'koopa2' : 'koopa1';
    if (this.wings) {
      const wing = Math.floor(this.t * 8) % 2 ? 'wing1' : 'wing2';
      const c = this.world.sprite(wing, this.facing > 0);
      g.drawImage(c, Math.round(this.x + (this.facing > 0 ? -4 : 10) - cx), Math.round(this.y + 2 - cy));
    }
    this.spr(g, f + v, cx, cy, this.facing > 0);
  }
}

export class Spiny extends Enemy {
  constructor(world: World, x: number, y: number) {
    super(world, x + 1, y + 2, 14, 14);
    this.stompable = false;
    this.spiky = true;
    this.score = 200;
    this.immune = { dash: true, pound: true };
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    this.walk(dt, 26, false);
  }
  stomp(p: Player) {
    p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.dying) return this.drawDying(g, 'spiny1', cx, cy);
    this.spr(g, Math.floor(this.t * 6) % 2 ? 'spiny2' : 'spiny1', cx, cy, this.facing > 0);
  }
}

export class Piranha extends Enemy {
  baseY: number;
  phase = 0;
  timer = 1;
  rise = 0;
  constructor(world: World, x: number, y: number) {
    super(world, x + 8 + 2, y + 16, 12, 24);
    this.baseY = this.y;
    this.behind = true;
    this.stompable = false;
    this.score = 200;
    this.immune = { dash: true, pound: true, stomp: true, shock: true };
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) {
      this.dead = true;
      this.world.particles.burst(this.cx, this.y + 8, 10, ['#e04018', '#ffffff', '#3cc040']);
      return;
    }
    this.timer -= dt;
    const p = this.world.player;
    if (this.timer <= 0) {
      if (this.phase === 0) {
        if (Math.abs(p.cx - this.cx) < 28 && p.bottom > this.baseY - 40) this.timer = 0.4;
        else {
          this.phase = 1;
          this.timer = 0.7;
        }
      } else if (this.phase === 1) {
        this.phase = 2;
        this.timer = 1.4;
      } else if (this.phase === 2) {
        this.phase = 3;
        this.timer = 0.7;
      } else {
        this.phase = 0;
        this.timer = 1.4;
      }
    }
    if (this.phase === 1) this.rise = 1 - this.timer / 0.7;
    else if (this.phase === 2) this.rise = 1;
    else if (this.phase === 3) this.rise = this.timer / 0.7;
    else this.rise = 0;
    this.y = this.baseY - this.rise * 24;
  }
  touchPlayer(p: Player) {
    if (this.rise > 0.2) p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.rise <= 0) return;
    const c = this.world.sprite(Math.floor(this.t * 4) % 2 ? 'piranha2' : 'piranha1', false);
    const visible = Math.ceil(this.rise * 24);
    g.drawImage(c, 0, 0, 16, visible, Math.round(this.x - 2 - cx), Math.round(this.y - cy), 16, visible);
  }
}

export class Bullet extends Enemy {
  constructor(world: World, x: number, y: number, dir: number) {
    super(world, x, y + 1, 16, 14);
    this.facing = dir;
    this.score = 200;
    this.freezable = true;
    this.immune = { fire: true };
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    this.x += this.facing * 88 * dt;
    const w = this.world;
    if (this.x < w.camX - 96 || this.x > w.camX + w.vw + 96) this.dead = true;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.dying) return this.drawDying(g, 'bullet', cx, cy);
    this.spr(g, 'bullet', cx, cy, this.facing > 0);
  }
}

export class Cannon extends Entity {
  timer = 1.5;
  constructor(world: World, tx: number, ty: number) {
    super(world, tx * TILE, ty * TILE, 16, 16);
  }
  update(dt: number) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 3.2;
    const p = this.world.player;
    const d = p.cx - this.cx;
    const w = this.world;
    if (Math.abs(d) < 40 || Math.abs(d) > w.vw * 0.75) return;
    if (this.x < w.camX - 16 || this.x > w.camX + w.vw + 8) return;
    const dir = d < 0 ? -1 : 1;
    const tx = Math.floor((this.x + (dir > 0 ? 16 : -1)) / TILE);
    if (w.solidAt(tx, Math.floor(this.y / TILE))) return;
    w.spawn(new Bullet(w, this.x + dir * 12, this.y, dir));
    w.particles.burst(this.cx + dir * 10, this.cy, 6, ['#a8a8b8', '#606070', '#ffffff'], 60, 0, 0.4);
    sfx('cannon');
  }
}

export class Hammer extends Entity {
  rot = 0;
  constructor(world: World, x: number, y: number, vx: number, vy: number) {
    super(world, x, y, 8, 8);
    this.vx = vx;
    this.vy = vy;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.vy += 700 * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rot += dt * 14 * Math.sign(this.vx || 1);
    if (this.y > this.world.level.pxH + 32) this.dead = true;
    const p = this.world.player;
    if (overlap({ x: this.x + 1, y: this.y + 1, w: 6, h: 6 }, p)) p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    g.save();
    g.translate(Math.round(this.x + 4 - cx), Math.round(this.y + 4 - cy));
    g.rotate(this.rot);
    g.drawImage(this.world.sprite('hammer', false), -4, -4);
    g.restore();
  }
}

export class HammerBro extends Enemy {
  homeX: number;
  jumpT = 2;
  throwT = 1;
  dir = 1;
  constructor(world: World, x: number, y: number) {
    super(world, x + 1, y - 7, 14, 23);
    this.homeX = this.x;
    this.score = 1000;
    this.jumpT = 1.5 + Math.random() * 1.5;
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    const p = this.world.player;
    this.facing = p.cx < this.cx ? -1 : 1;
    if (Math.abs(this.x - this.homeX) > 18) this.dir = this.x > this.homeX ? -1 : 1;
    this.vx = this.dir * 22;
    if (Math.random() < dt * 0.6) this.dir = -this.dir;
    this.gravity(dt, 900);
    this.move(dt, { semi: this.vy > 0 });
    this.jumpT -= dt;
    if (this.jumpT <= 0 && this.onGround) {
      this.jumpT = 2 + Math.random() * 2;
      const ty = Math.floor(this.y / TILE);
      const up = Math.random() < 0.5 && ty > 3;
      this.vy = up ? -400 : -230;
    }
    this.throwT -= dt;
    if (this.throwT <= 0 && Math.abs(p.cx - this.cx) < this.world.vw * 0.7) {
      this.throwT = 0.9 + Math.random() * 0.7;
      const d = Math.max(-1, Math.min(1, (p.cx - this.cx) / 120));
      this.world.spawn(new Hammer(this.world, this.cx - 4, this.y - 4, this.facing * (50 + Math.abs(d) * 60), -280));
      sfx('hammer');
    }
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.dying) return this.drawDying(g, 'hammerbro1', cx, cy);
    const f = this.throwT < 0.25 ? 'hammerbro2' : 'hammerbro1';
    this.spr(g, f, cx, cy, this.facing > 0);
    if (this.throwT > 0.25 && this.throwT < 0.6) {
      const h = this.world.sprite('hammer', this.facing > 0);
      g.drawImage(h, Math.round(this.cx + (this.facing > 0 ? 2 : -10) - cx), Math.round(this.y - 6 - cy));
    }
  }
}

export class Thwomp extends Enemy {
  homeY: number;
  state: 'idle' | 'fall' | 'land' | 'rise' = 'idle';
  timer = 0;
  constructor(world: World, x: number, y: number) {
    super(world, x + 4, y, 24, 32);
    this.homeY = this.y;
    this.stompable = false;
    this.freezable = false;
    this.solidTop = true;
    this.immune = { fire: true, ice: true, shell: true, dash: true, pound: true, bump: true, shock: true, stomp: true, star: true };
  }
  hit(): boolean {
    return false;
  }
  update(dt: number) {
    this.t += dt;
    const p = this.world.player;
    const prevY = this.y;
    if (this.state === 'idle') {
      if (p.right > this.x - 26 && p.x < this.right + 26 && p.y > this.y && p.y - this.y < 220) {
        this.state = 'fall';
        this.vy = 0;
      }
    } else if (this.state === 'fall') {
      this.vy = Math.min(420, this.vy + 1400 * dt);
      const r = this.move(dt, { semi: false });
      if (this.onGround || r.ceil || this.y > this.world.level.pxH) {
        this.state = 'land';
        this.timer = 1.1;
        this.world.shake(3, 0.25);
        sfx('thwomp');
        this.world.particles.dust(this.x + 2, this.bottom, 4, '#d0d0dc');
        this.world.particles.dust(this.right - 2, this.bottom, 4, '#d0d0dc');
        const tyb = Math.floor((this.bottom + 2) / TILE);
        for (let tx = Math.floor(this.x / TILE); tx <= Math.floor((this.right - 1) / TILE); tx++) {
          const t = this.world.tileAt(tx, tyb);
          if (t === T.BRICK || t === T.DASH) this.world.breakTile(tx, tyb);
        }
      }
    } else if (this.state === 'land') {
      this.timer -= dt;
      if (this.timer <= 0) this.state = 'rise';
    } else {
      this.y -= 55 * dt;
      if (this.y <= this.homeY) {
        this.y = this.homeY;
        this.state = 'idle';
      }
    }
    this.dy = this.y - prevY;
  }
  touchPlayer(p: Player) {
    if (p.prevBottom <= this.y + 3 && p.vy >= 0) return;
    p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const shake = this.state === 'idle' && Math.abs(this.world.player.cx - this.cx) < 60 ? (Math.floor(this.t * 24) % 2) : 0;
    g.drawImage(this.world.sprite(this.state === 'idle' ? 'thwomp' : 'thwomp_angry', false), Math.round(this.x - cx + shake), Math.round(this.y - cy));
  }
}

export class Firebar extends Entity {
  ang: number;
  dir: number;
  n = 6;
  constructor(world: World, tx: number, ty: number, ccw: boolean) {
    super(world, tx * TILE, ty * TILE, 16, 16);
    this.dir = ccw ? -1 : 1;
    this.ang = (tx * 0.7) % (Math.PI * 2);
  }
  update(dt: number) {
    this.ang += this.dir * 1.7 * dt;
    const p = this.world.player;
    if (p.dead || p.star > 0) return;
    for (let i = 1; i < this.n; i++) {
      const bx = this.cx + Math.cos(this.ang) * i * 8;
      const by = this.cy + Math.sin(this.ang) * i * 8;
      if (bx > p.x - 2 && bx < p.right + 2 && by > p.y - 2 && by < p.bottom + 2) {
        p.hurt();
        break;
      }
    }
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const s = this.world.sprite('fireball', false);
    for (let i = 0; i < this.n; i++) {
      const bx = this.cx + Math.cos(this.ang) * i * 8;
      const by = this.cy + Math.sin(this.ang) * i * 8;
      g.drawImage(s, Math.round(bx - 4 - cx), Math.round(by - 4 - cy));
    }
  }
}

export class Boo extends Enemy {
  shy = false;
  constructor(world: World, x: number, y: number) {
    super(world, x + 1, y + 1, 14, 14);
    this.stompable = false;
    this.freezable = false;
    this.score = 400;
    this.immune = { fire: true, ice: true, shell: true, dash: true, pound: true, bump: true, shock: true, stomp: true };
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    const p = this.world.player;
    const dx = p.cx - this.cx;
    const dy = p.cy - this.cy;
    const facingMe = (dx < 0 && p.facing > 0) || (dx > 0 && p.facing < 0);
    this.shy = facingMe && !p.dead;
    this.facing = dx < 0 ? -1 : 1;
    if (this.shy || Math.abs(dx) > this.world.vw) {
      this.vx *= 0.9;
      this.vy *= 0.9;
    } else {
      const len = Math.hypot(dx, dy) || 1;
      this.vx += (dx / len) * 60 * dt;
      this.vy += (dy / len) * 60 * dt;
      const sp = Math.hypot(this.vx, this.vy);
      if (sp > 42) {
        this.vx *= 42 / sp;
        this.vy *= 42 / sp;
      }
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt + Math.sin(this.t * 3) * 0.15;
  }
  stomp(p: Player) {
    p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.dying) return this.drawDying(g, 'boo1', cx, cy);
    g.globalAlpha = this.shy ? 0.7 : 0.95;
    this.spr(g, this.shy ? 'boo2' : 'boo1', cx, cy, this.facing > 0);
    g.globalAlpha = 1;
  }
}

export class SpinyEgg extends Enemy {
  constructor(world: World, x: number, y: number, vx: number) {
    super(world, x, y, 8, 8);
    this.vx = vx;
    this.vy = -200;
    this.stompable = false;
    this.alwaysActive = true;
    this.immune = { dash: true, pound: true };
  }
  update(dt: number) {
    this.t += dt;
    if (this.dying) return this.updateDying(dt);
    this.gravity(dt, 800);
    this.move(dt, { semi: true });
    if (this.onGround) {
      this.dead = true;
      const s = new Spiny(this.world, this.x - 4, this.y - 8);
      s.facing = this.world.player.cx < this.cx ? -1 : 1;
      s.active = true;
      this.world.spawn(s);
    }
    if (this.y > this.world.level.pxH + 32) this.dead = true;
  }
  stomp(p: Player) {
    p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    g.drawImage(this.world.sprite('spinyegg', false), Math.round(this.x - cx), Math.round(this.y - cy));
  }
}

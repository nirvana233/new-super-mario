import { TILE } from '../config.ts';
import { sfx } from '../engine/audio.ts';
import type { BossKind } from '../content/types.ts';
import { Entity } from './entity.ts';
import { Goomba, Hammer, Spiny, SpinyEgg } from './enemies.ts';
import { overlap } from './physics.ts';
import type { Player } from './player.ts';
import type { World } from './world.ts';

class Wave extends Entity {
  constructor(world: World, x: number, bottom: number, dir: number) {
    super(world, x - 6, bottom - 10, 12, 10);
    this.vx = dir * 150;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    this.x += this.vx * dt;
    const tx = Math.floor((this.vx > 0 ? this.right : this.x) / TILE);
    if (this.t > 3 || this.world.solidAt(tx, Math.floor((this.bottom - 2) / TILE))) this.dead = true;
    const p = this.world.player;
    if (overlap(this, p)) p.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const x = Math.round(this.x - cx);
    const y = Math.round(this.y - cy);
    const h = 6 + Math.round(Math.sin(this.t * 30) * 2);
    g.fillStyle = '#ffd23c';
    g.fillRect(x + 2, y + 10 - h, 8, h);
    g.fillStyle = '#ff7a10';
    g.fillRect(x, y + 6, 12, 4);
    g.fillStyle = '#ffffff';
    g.fillRect(x + 4, y + 10 - h, 4, 2);
  }
}

class BossFire extends Entity {
  baseY: number;
  constructor(world: World, x: number, y: number, dir: number, speed = 130) {
    super(world, x - 8, y - 6, 16, 12);
    this.vx = dir * speed;
    this.baseY = this.y;
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    this.x += this.vx * dt;
    this.y = this.baseY + Math.sin(this.t * 7) * 3;
    if (this.t > 6) this.dead = true;
    const p = this.world.player;
    if (overlap({ x: this.x + 2, y: this.y + 2, w: 12, h: 8 }, p)) p.hurt();
    if (Math.random() < 0.5) this.world.particles.add({ x: this.cx - Math.sign(this.vx) * 8, y: this.cy, vx: -this.vx * 0.2, vy: (Math.random() - 0.5) * 20, life: 0.3, size: 3, color: Math.random() < 0.5 ? '#ff7a10' : '#ffd23c', kind: 1 });
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const c = this.world.sprite('fireball', false);
    g.drawImage(c, Math.round(this.x - cx), Math.round(this.y - cy - 2), 16, 16);
  }
}

class Icicle extends Entity {
  shakeT = 0.7;
  constructor(world: World, x: number, y: number) {
    super(world, x - 4, y, 8, 14);
    this.alwaysActive = true;
  }
  update(dt: number) {
    this.t += dt;
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      return;
    }
    this.vy = Math.min(400, this.vy + 900 * dt);
    const r = this.move(dt, { semi: true });
    void r;
    if (this.onGround || this.y > this.world.level.pxH) {
      this.dead = true;
      this.world.particles.burst(this.cx, this.bottom, 8, ['#b4f0ff', '#ffffff'], 90, 400, 0.4);
      sfx('shatter');
    }
    if (overlap(this, this.world.player)) this.world.player.hurt();
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const ox = this.shakeT > 0 ? (Math.floor(this.t * 30) % 2 ? 1 : -1) : 0;
    const x = Math.round(this.x - cx) + ox;
    const y = Math.round(this.y - cy);
    g.fillStyle = '#b4f0ff';
    for (let i = 0; i < 14; i++) {
      const w = Math.max(1, Math.round(8 * (1 - i / 14)));
      g.fillRect(x + (8 - w) / 2, y + i, w, 1);
    }
    g.fillStyle = '#ffffff';
    g.fillRect(x + 2, y, 1, 8);
  }
}

export abstract class Boss extends Entity {
  kind: BossKind;
  name: string;
  hp: number;
  maxHp: number;
  defeated = false;
  inv = 0;
  stun = 0;
  dieT = 0;
  dmgAcc = 0;
  flashT = 0;
  state = 'intro';
  st = 0;
  floorY: number;
  arenaL: number;
  arenaR: number;
  phase2 = false;

  constructor(world: World, kind: BossKind, name: string, cx: number, bottom: number, w: number, h: number, hp: number) {
    super(world, cx - w / 2, bottom - h, w, h);
    this.kind = kind;
    this.name = name;
    this.hp = hp;
    this.maxHp = hp;
    this.floorY = bottom;
    this.alwaysActive = true;
    this.facing = -1;
    const L = world.level;
    this.arenaL = ((L.gateX ?? 0) + 1) * TILE;
    let rx = Math.floor(cx / TILE);
    const ty = Math.floor((bottom - 8) / TILE);
    while (rx < L.w - 1 && !world.solidAt(rx, ty)) rx++;
    this.arenaR = rx * TILE;
  }

  set(s: string) {
    this.state = s;
    this.st = 0;
  }

  canStomp(): boolean {
    return this.stun > 0;
  }

  update(dt: number) {
    this.t += dt;
    this.st += dt;
    this.inv = Math.max(0, this.inv - dt);
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.defeated) {
      this.dieT += dt;
      if (Math.random() < 0.35) {
        this.world.particles.burst(this.x + Math.random() * this.w, this.y + Math.random() * this.h, 10, ['#ffd418', '#ff7a10', '#ffffff'], 120, 100, 0.5);
        sfx('firework');
      }
      if (this.dieT > 1.8) {
        this.dead = true;
        this.world.particles.burst(this.cx, this.cy, 40, ['#ffd418', '#ff5050', '#ffffff'], 200, 200, 1);
        this.world.onBossDefeated(this.cx, this.cy);
      }
      return;
    }
    if (this.stun > 0) {
      this.stun -= dt;
      this.vx = 0;
      this.vy = Math.min(400, this.vy + 1200 * dt);
      this.move(dt, { semi: true });
      return;
    }
    this.think(dt);
  }

  abstract think(dt: number): void;
  onHurt() {}

  faceP() {
    this.facing = this.world.player.cx < this.cx ? -1 : 1;
  }

  damage(n: number) {
    if (this.defeated) return;
    this.hp -= n;
    this.inv = 1;
    this.stun = 0;
    sfx('bossHit');
    this.world.hitstop(0.14);
    this.world.shake(3, 0.25);
    this.world.particles.burst(this.cx, this.y + 8, 16, ['#ffffff', '#ffd418'], 160, 300, 0.5);
    if (this.hp <= 0) {
      this.hp = 0;
      this.defeated = true;
      this.dieT = 0;
      sfx('bossDie');
      this.world.hitstop(0.4);
      return;
    }
    if (!this.phase2 && this.hp <= this.maxHp / 2) this.phase2 = true;
    this.onHurt();
  }

  touchPlayer(p: Player) {
    if (this.defeated) return;
    const above = p.vy > 0 && p.prevBottom <= this.y + 12;
    if (above) {
      if (this.canStomp() && this.inv <= 0) {
        this.damage(1);
        p.bounce();
        p.vy = Math.min(p.vy, -430);
        p.noCut = true;
        return;
      }
      p.bounce();
      p.vx = (p.cx < this.cx ? -1 : 1) * 140;
      sfx('bump');
      return;
    }
    if (p.star > 0) {
      if (this.inv <= 0) this.damage(1);
      return;
    }
    p.hurt();
    if (!p.dead) {
      p.vx = (p.cx < this.cx ? -1 : 1) * 170;
      p.vy = -220;
      p.noCut = true;
    }
  }

  shotHit(_ice: boolean) {
    if (this.inv > 0 || this.defeated) return;
    this.dmgAcc += 0.25;
    this.flashT = 0.1;
    sfx('kick');
    if (this.dmgAcc >= 1) {
      this.dmgAcc -= 1;
      this.damage(1);
    }
  }

  shockHit(p: Player, radius: number) {
    if (this.defeated || this.inv > 0) return;
    if (Math.abs(this.cx - p.cx) < radius + this.w / 2 && Math.abs(this.bottom - p.bottom) < 24 && this.onGround) {
      this.stun = Math.max(this.stun, 1.4);
      this.vx = 0;
    }
  }

  gravMove(dt: number, semi = true) {
    this.vy = Math.min(420, this.vy + 1200 * dt);
    const r = this.move(dt, { semi });
    if (this.x < this.arenaL) this.x = this.arenaL;
    if (this.right > this.arenaR) this.x = this.arenaR - this.w;
    return r;
  }

  drawSpr(g: CanvasRenderingContext2D, name: string, scale: number, cx: number, cy: number, flip: boolean, oy = 0) {
    const c = this.world.sprite(name, flip);
    const w = c.width * scale;
    const h = c.height * scale;
    if ((this.inv > 0 && Math.floor(this.inv * 18) % 2) || this.flashT > 0 || (this.defeated && Math.floor(this.dieT * 20) % 2)) g.globalAlpha = 0.45;
    g.drawImage(c, Math.round(this.cx - w / 2 - cx), Math.round(this.bottom - h - cy + oy), w, h);
    g.globalAlpha = 1;
    if (this.stun > 0 && !this.defeated) {
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + (i * Math.PI * 2) / 3;
        g.drawImage(this.world.sprite('icon_star', false), Math.round(this.cx + Math.cos(a) * 14 - 4 - cx), Math.round(this.y - 10 + Math.sin(a) * 4 - cy));
      }
    }
  }
}

class GoombaKing extends Boss {
  jumps = 0;
  constructor(w: World, x: number, y: number) {
    super(w, 'goombaKing', '栗子大王', x, y, 40, 40, 3);
  }
  canStomp() {
    return this.inv <= 0;
  }
  think(dt: number) {
    const w = this.world;
    if (this.state === 'intro') {
      if (this.st < dt * 1.5) sfx('roar');
      this.gravMove(dt);
      if (this.st > 1.3) this.set('walk');
      return;
    }
    if (this.state === 'walk') {
      this.faceP();
      this.vx = this.facing * (40 + (this.maxHp - this.hp) * 18);
      this.gravMove(dt);
      if (this.st > 2) {
        this.set('jump');
        this.vy = -430;
        this.vx = this.facing * 95;
      }
    } else if (this.state === 'jump') {
      const r = this.gravMove(dt);
      if (this.st > 0.1 && (this.onGround || r.landed)) {
        w.shake(4, 0.3);
        sfx('thwomp');
        w.spawn(new Wave(w, this.x, this.bottom, -1));
        w.spawn(new Wave(w, this.right, this.bottom, 1));
        this.jumps++;
        let n = 0;
        for (const e of w.entities) if (e instanceof Goomba && !e.dead) n++;
        if (this.hp <= 2 && this.jumps % 2 === 0 && n < 3) {
          const g = new Goomba(w, this.cx - 8, this.y);
          g.facing = this.facing;
          g.active = true;
          w.spawn(g);
        }
        this.set('rest');
      }
    } else if (this.state === 'rest') {
      this.vx = 0;
      this.gravMove(dt);
      if (this.st > 0.7) this.set('walk');
    }
  }
  onHurt() {
    this.set('rest');
    this.vx = 0;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    this.drawSpr(g, 'goomba', 3, cx, cy, Math.floor(this.t * 5) % 2 === 1, 4);
    const crown = this.world.sprite('crown', false);
    g.drawImage(crown, Math.round(this.cx - 12 - cx), Math.round(this.y - 6 - cy), 26, 12);
  }
}

class HammerKing extends Boss {
  throwT = 1.2;
  jumpT = 2.5;
  slams = 0;
  constructor(w: World, x: number, y: number) {
    super(w, 'hammerKing', '锤子兄弟王', x, y, 26, 44, 4);
  }
  canStomp() {
    return this.inv <= 0;
  }
  think(dt: number) {
    const w = this.world;
    const p = w.player;
    this.faceP();
    if (this.state === 'intro') {
      if (this.st < dt * 1.5) sfx('roar');
      this.gravMove(dt);
      if (this.st > 1.2) this.set('fight');
      return;
    }
    const dist = p.cx - this.cx;
    const want = Math.abs(dist) < 90 ? -Math.sign(dist) : Math.abs(dist) > 150 ? Math.sign(dist) : 0;
    this.vx = want * (this.phase2 ? 60 : 42);
    const r = this.gravMove(dt, this.vy > 0);
    if (r.wallL || r.wallR) this.vx = 0;
    this.throwT -= dt;
    if (this.throwT <= 0) {
      this.throwT = this.phase2 ? 1.1 : 1.5;
      const n = this.phase2 ? 4 : 3;
      for (let i = 0; i < n; i++) w.spawn(new Hammer(w, this.cx - 4, this.y - 2, this.facing * (50 + i * 38), -300 - i * 30));
      sfx('hammer');
    }
    this.jumpT -= dt;
    if (this.jumpT <= 0 && this.onGround) {
      this.jumpT = 2.2 + Math.random();
      this.slams++;
      this.vy = this.slams % 3 === 0 ? -360 : -520;
      this.set(this.slams % 3 === 0 ? 'slam' : 'fight');
    }
    if (this.state === 'slam' && this.st > 0.15 && this.onGround) {
      w.shake(4, 0.3);
      sfx('thwomp');
      w.spawn(new Wave(w, this.x, this.bottom, -1));
      w.spawn(new Wave(w, this.right, this.bottom, 1));
      this.set('fight');
    }
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    this.drawSpr(g, this.throwT < 0.3 ? 'hammerbro2' : 'hammerbro1', 2, cx, cy, this.facing > 0, 2);
    const crown = this.world.sprite('crown', false);
    g.drawImage(crown, Math.round(this.cx - 10 - cx), Math.round(this.y - 10 - cy), 20, 8);
  }
}

class LakituKing extends Boss {
  throwT = 2;
  swoopT = 6;
  hoverY: number;
  constructor(w: World, x: number, y: number) {
    super(w, 'lakituKing', '拉奇大王', x, y, 28, 30, 4);
    this.hoverY = y - 9 * TILE;
    this.y = this.hoverY;
  }
  canStomp() {
    return this.inv <= 0;
  }
  think(dt: number) {
    const w = this.world;
    const p = w.player;
    if (this.state === 'intro') {
      if (this.st < dt * 1.5) sfx('roar');
      if (this.st > 1.2) this.set('fly');
      return;
    }
    const tx = Math.max(this.arenaL + 8, Math.min(this.arenaR - this.w - 8, p.cx - this.w / 2 + Math.sin(this.t * 0.9) * 40));
    this.x += (tx - this.x) * Math.min(1, dt * (this.phase2 ? 1.4 : 0.9));
    this.facing = p.cx < this.cx ? -1 : 1;
    let ty = this.hoverY + Math.sin(this.t * 2) * 6;
    if (this.state === 'swoop') {
      const low = this.floorY - 52;
      if (this.st < 0.9) ty = this.hoverY + (low - this.hoverY) * (this.st / 0.9);
      else if (this.st < 2.4) ty = low;
      else if (this.st < 3.2) ty = low + (this.hoverY - low) * ((this.st - 2.4) / 0.8);
      else this.set('fly');
      this.y = ty;
    } else {
      this.y += (ty - this.y) * Math.min(1, dt * 3);
      this.swoopT -= dt;
      if (this.swoopT <= 0) {
        this.swoopT = this.phase2 ? 5 : 6.5;
        this.set('swoop');
      }
    }
    this.throwT -= dt;
    if (this.throwT <= 0 && this.state !== 'swoop') {
      this.throwT = this.phase2 ? 1.6 : 2.3;
      let n = 0;
      for (const e of w.entities) if ((e instanceof Spiny || e instanceof SpinyEgg) && !e.dead) n++;
      if (n < (this.phase2 ? 4 : 3)) {
        w.spawn(new SpinyEgg(w, this.cx - 4, this.y, (p.cx - this.cx) * 0.6));
        sfx('hammer');
      }
    }
  }
  onHurt() {
    this.set('fly');
    this.swoopT = 3.5;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    this.drawSpr(g, 'lakitu', 2, cx, cy, this.facing > 0, 8);
  }
}

class IceKoopaKing extends Boss {
  bounces = 0;
  icicleT = 1.5;
  constructor(w: World, x: number, y: number) {
    super(w, 'iceKoopaKing', '冰霜龟王', x, y, 26, 40, 4);
  }
  canStomp() {
    return (this.state === 'walk' || this.state === 'dizzy' || this.stun > 0) && this.inv <= 0;
  }
  setShell(on: boolean) {
    const b = this.bottom;
    const cx = this.cx;
    this.w = on ? 30 : 26;
    this.h = on ? 26 : 40;
    this.x = cx - this.w / 2;
    this.y = b - this.h;
  }
  think(dt: number) {
    const w = this.world;
    if (this.state === 'intro') {
      if (this.st < dt * 1.5) sfx('roar');
      this.gravMove(dt);
      if (this.st > 1.2) this.set('walk');
      return;
    }
    this.icicleT -= dt;
    if (this.icicleT <= 0) {
      this.icicleT = this.phase2 ? 1.1 : 1.6;
      const x = this.arenaL + 16 + Math.random() * (this.arenaR - this.arenaL - 32);
      let ty = 0;
      const tx = Math.floor(x / TILE);
      while (ty < w.level.h && !w.solidAt(tx, ty)) ty++;
      if (ty > 0 && ty < w.level.h) {
        let ry = ty;
        while (ry < w.level.h && w.solidAt(tx, ry)) ry++;
        if (ry * TILE < this.floorY - 48) w.spawn(new Icicle(w, x, ry * TILE));
      } else {
        w.spawn(new Icicle(w, x, w.camY + 2));
      }
    }
    if (this.state === 'walk') {
      this.faceP();
      this.vx = this.facing * (this.phase2 ? 55 : 40);
      this.gravMove(dt);
      if (this.st > 2.4) {
        this.set('withdraw');
        this.setShell(true);
      }
    } else if (this.state === 'withdraw') {
      this.vx = 0;
      this.gravMove(dt);
      if (this.st > 0.45) {
        this.faceP();
        this.bounces = 0;
        this.set('spin');
        sfx('kick');
      }
    } else if (this.state === 'spin') {
      this.vx = this.facing * (this.phase2 ? 310 : 260);
      const r = this.gravMove(dt);
      const hitL = r.wallL || this.x <= this.arenaL;
      const hitR = r.wallR || this.right >= this.arenaR;
      if (hitL || hitR) {
        this.facing = hitL ? 1 : -1;
        this.bounces++;
        w.shake(2, 0.15);
        sfx('bump');
        if (this.bounces >= 3) {
          this.set('dizzy');
          this.setShell(false);
        }
      }
    } else if (this.state === 'dizzy') {
      this.vx = 0;
      this.gravMove(dt);
      if (this.st > 1.9) this.set('walk');
    }
  }
  touchPlayer(p: Player) {
    if (this.state === 'spin' || this.state === 'withdraw') {
      if (p.vy > 0 && p.prevBottom <= this.y + 10) {
        p.bounce();
        sfx('bump');
        return;
      }
    }
    super.touchPlayer(p);
  }
  onHurt() {
    this.set('walk');
    this.setShell(false);
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.state === 'spin' || this.state === 'withdraw') {
      const flip = Math.floor(this.t * 16) % 2 === 1;
      return this.drawSpr(g, 'shell_ice', 2, cx, cy, flip, 4);
    }
    this.drawSpr(g, Math.floor(this.t * 4) % 2 ? 'koopa2_ice' : 'koopa1_ice', 2, cx, cy, this.facing > 0, 2);
    if (this.state === 'dizzy') {
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + (i * Math.PI * 2) / 3;
        g.drawImage(this.world.sprite('icon_star', false), Math.round(this.cx + Math.cos(a) * 14 - 4 - cx), Math.round(this.y - 10 + Math.sin(a) * 4 - cy));
      }
    }
  }
}

class Bowser extends Boss {
  fires = 0;
  fireT = 0;
  hammerT = 1;
  next = 0;
  constructor(w: World, x: number, y: number) {
    super(w, 'bowser', '酷霸王', x, y, 44, 54, 6);
  }
  canStomp() {
    return (this.state === 'stunned' || this.stun > 0) && this.inv <= 0;
  }
  think(dt: number) {
    const w = this.world;
    if (this.state === 'intro') {
      if (this.st < dt * 1.5) {
        sfx('roar');
        w.shake(3, 0.6);
      }
      this.gravMove(dt);
      if (this.st > 1.6) this.set('walk');
      return;
    }
    if (this.phase2) {
      this.hammerT -= dt;
      if (this.hammerT <= 0) {
        this.hammerT = 1.3;
        const x = this.arenaL + 16 + Math.random() * (this.arenaR - this.arenaL - 32);
        w.spawn(new Hammer(w, x, w.camY - 8, (Math.random() - 0.5) * 40, 0));
      }
    }
    if (this.state === 'walk') {
      this.faceP();
      this.vx = this.facing * (this.phase2 ? 45 : 30);
      this.gravMove(dt);
      if (this.st > (this.phase2 ? 1.1 : 1.6)) {
        const options = ['breath', 'jump', 'charge'];
        const s = options[this.next++ % 3];
        this.set(s);
        if (s === 'breath') {
          this.fires = this.phase2 ? 5 : 3;
          this.fireT = 0.5;
        } else if (s === 'jump') {
          this.vy = -470;
          this.vx = this.facing * 70;
        }
      }
    } else if (this.state === 'breath') {
      this.vx = 0;
      this.faceP();
      this.gravMove(dt);
      this.fireT -= dt;
      if (this.fireT <= 0 && this.fires > 0) {
        this.fires--;
        this.fireT = 0.45;
        const hy = this.floorY - [12, 30, 52, 20, 40][this.fires % 5];
        w.spawn(new BossFire(w, this.cx + this.facing * 28, hy, this.facing, this.phase2 ? 160 : 130));
        sfx('fireball');
      }
      if (this.fires === 0 && this.fireT <= 0) this.set('walk');
    } else if (this.state === 'jump') {
      const r = this.gravMove(dt);
      if (this.st > 0.15 && (this.onGround || r.landed)) {
        w.shake(5, 0.4);
        sfx('thwomp');
        w.spawn(new Wave(w, this.x, this.bottom, -1));
        w.spawn(new Wave(w, this.right, this.bottom, 1));
        this.set('walk');
      }
    } else if (this.state === 'charge') {
      if (this.st < 0.55) {
        this.vx = 0;
        this.faceP();
        this.gravMove(dt);
        if (Math.random() < 0.4) w.particles.dust(this.cx - this.facing * 20, this.bottom, 1);
      } else {
        this.vx = this.facing * (this.phase2 ? 250 : 210);
        const r = this.gravMove(dt);
        if (r.wallL || r.wallR || this.x <= this.arenaL || this.right >= this.arenaR) {
          w.shake(5, 0.35);
          sfx('thwomp');
          this.set('stunned');
          this.vx = 0;
        } else if (this.st > 3) this.set('walk');
      }
    } else if (this.state === 'stunned') {
      this.vx = 0;
      this.gravMove(dt);
      if (this.st > (this.phase2 ? 1.8 : 2.3)) this.set('walk');
    }
  }
  onHurt() {
    this.set('walk');
    this.st = -0.6;
  }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const shake = this.state === 'charge' && this.st < 0.55 ? (Math.floor(this.t * 30) % 2 ? 1 : -1) : 0;
    this.x += shake;
    this.drawSpr(g, 'bowser1', 2, cx, cy, this.facing < 0, 2);
    this.x -= shake;
    if (this.state === 'stunned') {
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + (i * Math.PI * 2) / 3;
        g.drawImage(this.world.sprite('icon_star', false), Math.round(this.cx + Math.cos(a) * 18 - 4 - cx), Math.round(this.y - 8 + Math.sin(a) * 4 - cy));
      }
    }
    if (this.state === 'breath' && this.fireT < 0.2 && this.fires > 0) {
      g.fillStyle = '#ffd23c';
      g.fillRect(Math.round(this.cx + this.facing * 26 - cx), Math.round(this.y + 18 - cy), 4, 4);
    }
  }
}

export function createBoss(kind: BossKind, w: World, x: number, y: number): Boss {
  switch (kind) {
    case 'goombaKing': return new GoombaKing(w, x, y);
    case 'hammerKing': return new HammerKing(w, x, y);
    case 'lakituKing': return new LakituKing(w, x, y);
    case 'iceKoopaKing': return new IceKoopaKing(w, x, y);
    default: return new Bowser(w, x, y);
  }
}

export const BOSS_NAMES: Record<BossKind, string> = {
  goombaKing: '栗子大王',
  hammerKing: '锤子兄弟王',
  lakituKing: '拉奇大王',
  iceKoopaKing: '冰霜龟王',
  bowser: '酷霸王',
};

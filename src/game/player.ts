import { PHYS, TILE } from '../config.ts';
import { sfx } from '../engine/audio.ts';
import { boxFree, moveBody } from './physics.ts';
import { T } from './tiles.ts';
import type { World } from './world.ts';
import type { Entity } from './entity.ts';
import { Shot, Spring, Donut } from './items.ts';

export type Power = 'small' | 'big' | 'fire' | 'ice' | 'prop';

export class Player {
  world: World;
  x: number;
  y: number;
  w = 12;
  h = 14;
  vx = 0;
  vy = 0;
  onGround = false;
  prevX: number;
  prevY: number;
  facing = 1;
  power: Power = 'small';
  crouch = false;
  coyote = 0;
  jumpBuf = 0;
  jumpHeld = false;
  noCut = false;
  runT = 0;
  airMax = PHYS.walkMax;
  dashT = 0;
  dashCd = 0;
  dashes = 1;
  maxDashes = 1;
  dashDX = 0;
  dashDY = 0;
  trailT = 0;
  airJumps = 0;
  airJumpsLeft = 0;
  pound = 0;
  poundT = 0;
  landLag = 0;
  wallDir = 0;
  wallSlide = false;
  wallLock = 0;
  invuln = 0;
  star = 0;
  shield = 0;
  dead = false;
  deadT = 0;
  propUsed = false;
  propSpin = 0;
  skillCd = 0;
  throwT = 0;
  anim = 0;
  sqx = 1;
  sqy = 1;
  ride: Entity | null = null;
  floorTile = 0;
  combo = 0;
  skidding = false;
  dropT = 0;
  growT = 0;
  trail: { x: number; y: number; f: string; flip: boolean; t: number }[] = [];
  lock: '' | 'pipe' | 'flag' | 'walk' | 'hidden' | 'win' = '';
  lockT = 0;
  pipeDest: { tx: number; ty: number } | null = null;
  pipePhase = 0;
  flagBottom = 0;
  walkTo = 0;
  speedMul = 1;
  jumpMul = 1;
  magnet = 0;
  glide = false;
  stompWave = false;
  pierce = false;
  starMul = 1;
  noHit = true;
  downHeld = 0;

  constructor(world: World, x: number, y: number) {
    this.world = world;
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
  }

  get big() {
    return this.power !== 'small';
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
  get prevBottom() {
    return this.prevY + this.h;
  }
  get dashing() {
    return this.dashT > 0;
  }
  standingOn(e: Entity) {
    return this.ride === e && this.onGround;
  }

  applyHeight() {
    const want = this.big && !this.crouch ? 28 : 14;
    if (want === this.h) return;
    const bottom = this.y + this.h;
    if (want > this.h && !boxFree(this.world, this.x, bottom - want, this.w, want)) {
      this.crouch = this.big;
      return;
    }
    this.h = want;
    this.y = bottom - want;
  }

  update(dt: number) {
    const w = this.world;
    const inp = w.input;
    if (this.ride && !this.ride.dead && this.onGround) {
      const nx = this.x + this.ride.dx;
      if (boxFree(w, nx, this.y, this.w, this.h)) this.x = nx;
      this.y += this.ride.dy;
    }
    this.prevX = this.x;
    this.prevY = this.y;
    if (this.dead) return this.updateDead(dt);
    this.anim += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.skillCd = Math.max(0, this.skillCd - dt);
    this.wallLock = Math.max(0, this.wallLock - dt);
    this.landLag = Math.max(0, this.landLag - dt);
    this.propSpin = Math.max(0, this.propSpin - dt);
    this.throwT = Math.max(0, this.throwT - dt);
    this.growT = Math.max(0, this.growT - dt);
    this.dropT = Math.max(0, this.dropT - dt);
    this.coyote = Math.max(0, this.coyote - dt);
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.star > 0) {
      this.star -= dt;
      if (Math.random() < 0.4) w.particles.add({ x: this.x + Math.random() * this.w, y: this.y + Math.random() * this.h, life: 0.4, kind: 2, color: ['#fff8a0', '#ffffff', '#ffd418'][Math.floor(Math.random() * 3)] });
      if (this.star <= 0) w.onStarEnd();
    }
    this.sqx += (1 - this.sqx) * Math.min(1, dt * 12);
    this.sqy += (1 - this.sqy) * Math.min(1, dt * 12);
    for (const t of this.trail) t.t -= dt;
    while (this.trail.length && this.trail[0].t <= 0) this.trail.shift();
    if (this.lock) return this.updateLocked(dt);

    const ix = inp.axisX();
    const iy = inp.axisY();
    if (inp.pressed('jump')) this.jumpBuf = PHYS.jumpBuffer;
    this.downHeld = iy > 0 ? this.downHeld + dt : 0;

    if (this.onGround && iy > 0 && this.downHeld > 0.06 && w.tryPipe(this)) return;
    if (this.onGround && iy > 0 && this.jumpBuf > 0 && w.semiAt(Math.floor(this.cx / TILE), Math.floor((this.bottom + 1) / TILE)) && !w.solidAt(Math.floor(this.cx / TILE), Math.floor((this.bottom + 1) / TILE))) {
      this.dropT = 0.22;
      this.jumpBuf = 0;
      this.onGround = false;
      this.y += 1;
    }

    const wantCrouch = this.big && this.onGround && iy > 0 && ix === 0 && this.dashT <= 0;
    if (wantCrouch) this.crouch = true;
    else if (this.crouch && boxFree(w, this.x, this.bottom - 28, this.w, 28)) this.crouch = false;
    this.applyHeight();

    if (inp.pressed('dash') && this.dashCd <= 0 && this.pound === 0 && this.landLag <= 0) {
      if (!this.onGround && iy > 0 && ix === 0) this.startPound();
      else if (this.dashes > 0) this.startDash(ix, iy);
    }
    if (inp.pressed('skill')) this.useSkill();

    if (this.pound) this.updatePound(dt);
    else if (this.dashT > 0) this.updateDash(dt);
    else this.updateMove(dt, ix);

    this.collide(dt, ix);
    this.afterMove(dt);
  }

  private updateMove(dt: number, ixIn: number) {
    const inp = this.world.input;
    let ix = ixIn;
    if (this.crouch && this.onGround) ix = 0;
    const onIce = this.onGround && this.floorTile === T.ICE;
    if (this.onGround) {
      if (ix !== 0 && Math.sign(this.vx) === ix && Math.abs(this.vx) >= PHYS.walkMax * this.speedMul * 0.92) this.runT += dt;
      else if (ix === 0 || Math.sign(this.vx) !== ix) this.runT = 0;
    }
    const running = this.runT > PHYS.runDelay;
    let max = (running ? PHYS.runMax : PHYS.walkMax) * this.speedMul;
    if (this.star > 0) max *= 1.15;
    if (!this.onGround) max = Math.max(this.airMax, PHYS.walkMax * this.speedMul);
    this.skidding = false;
    if (this.wallLock > 0) {
      /* keep momentum */
    } else if (ix !== 0) {
      if (this.onGround && this.vx !== 0 && Math.sign(this.vx) !== ix) {
        this.vx += ix * (onIce ? PHYS.iceAccel : PHYS.skidDecel) * dt;
        if (Math.abs(this.vx) > 40) {
          this.skidding = true;
          if (Math.random() < 0.3) this.world.particles.dust(this.cx, this.bottom, 1);
        }
      } else {
        const a = this.onGround ? (onIce ? PHYS.iceAccel : Math.abs(this.vx) < PHYS.walkMax ? PHYS.accel : PHYS.runAccel) : PHYS.airAccel;
        if (Math.abs(this.vx) < max || Math.sign(this.vx) !== ix) {
          this.vx += ix * a * dt;
          if (Math.sign(this.vx) === ix && Math.abs(this.vx) > max) this.vx = ix * max;
        } else if (this.onGround) this.vx -= Math.sign(this.vx) * Math.min(Math.abs(this.vx) - max, PHYS.friction * 0.6 * dt);
      }
      this.facing = ix;
    } else {
      const f = this.onGround ? (onIce ? PHYS.iceFriction : PHYS.friction) : 160;
      const dv = f * dt;
      this.vx = Math.abs(this.vx) <= dv ? 0 : this.vx - Math.sign(this.vx) * dv;
    }
    if (this.onGround) this.airMax = Math.max(PHYS.walkMax * this.speedMul, Math.abs(this.vx));

    if (this.jumpBuf > 0) {
      if (this.onGround || this.coyote > 0) this.doJump();
      else if (this.wallDir !== 0) this.doWallJump();
      else if (this.airJumpsLeft > 0) this.doAirJump();
    }
    let g: number;
    const holding = inp.down('jump') || (this.power === 'prop' && inp.down('skill'));
    if (!inp.down('jump')) this.jumpHeld = false;
    if (this.vy < 0) {
      g = this.noCut || (this.jumpHeld && inp.down('jump')) ? PHYS.gravityUp : PHYS.gravityCut;
      if (Math.abs(this.vy) < 45 && inp.down('jump')) g *= 0.6;
    } else {
      g = PHYS.gravityDown;
      this.noCut = false;
    }
    this.vy += g * dt;
    let maxFall = PHYS.maxFall;
    if (this.wallSlide) maxFall = PHYS.wallSlideMax;
    if (!this.onGround && this.vy > 0 && holding && (this.power === 'prop' || this.glide)) maxFall = this.power === 'prop' ? PHYS.propellerFall : 85;
    if (this.vy > maxFall) this.vy = Math.max(maxFall, this.vy - 2400 * dt);
  }

  doJump() {
    const v = (PHYS.jumpV + Math.abs(this.vx) * PHYS.jumpRunBonus) * this.jumpMul;
    this.vy = -v;
    this.jumpBuf = 0;
    this.coyote = 0;
    this.onGround = false;
    this.jumpHeld = true;
    this.noCut = false;
    this.ride = null;
    this.sqx = 0.8;
    this.sqy = 1.25;
    this.airMax = Math.max(PHYS.walkMax * this.speedMul, Math.abs(this.vx));
    sfx(this.big ? 'bigJump' : 'jump');
    this.world.stat('jumps');
    this.world.particles.dust(this.cx, this.bottom, 2);
  }

  doWallJump() {
    this.vx = -this.wallDir * PHYS.wallJumpVX * this.speedMul;
    this.vy = -PHYS.wallJumpVY * this.jumpMul;
    this.facing = -this.wallDir;
    this.wallLock = PHYS.wallJumpLock;
    this.jumpBuf = 0;
    this.jumpHeld = true;
    this.noCut = false;
    this.airMax = Math.max(this.airMax, PHYS.wallJumpVX * this.speedMul);
    this.world.particles.dust(this.wallDir > 0 ? this.right : this.x, this.cy, 4);
    this.wallDir = 0;
    this.wallSlide = false;
    sfx('wallJump');
    this.world.stat('walljumps');
  }

  doAirJump() {
    this.airJumpsLeft--;
    this.vy = -PHYS.jumpV * 0.92 * this.jumpMul;
    this.jumpBuf = 0;
    this.jumpHeld = true;
    this.noCut = false;
    this.world.particles.ring(this.cx, this.bottom, '#ffffff', 14);
    sfx('jump');
  }

  startDash(ix: number, iy: number) {
    let dx = ix;
    let dy = iy;
    if (this.onGround && dy > 0) dy = 0;
    if (dx === 0 && dy === 0) dx = this.facing;
    const len = Math.hypot(dx, dy);
    this.dashDX = dx / len;
    this.dashDY = dy / len;
    this.dashT = PHYS.dashTime;
    this.dashes--;
    this.crouch = false;
    this.applyHeight();
    if (dx !== 0) this.facing = Math.sign(dx);
    this.vx = this.dashDX * PHYS.dashSpeed;
    this.vy = this.dashDY * PHYS.dashSpeed;
    this.trailT = 0;
    this.world.hitstop(0.03);
    this.world.particles.ring(this.cx, this.cy, '#ffffff', 18);
    sfx('dash');
    this.world.stat('dashes');
  }

  private updateDash(dt: number) {
    this.dashT -= dt;
    this.vx = this.dashDX * PHYS.dashSpeed;
    this.vy = this.dashDY * PHYS.dashSpeed;
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.025;
      this.trail.push({ x: this.x, y: this.y, f: this.frameName(), flip: this.facing < 0, t: 0.22 });
    }
    if (this.jumpBuf > 0 && (this.onGround || this.coyote > 0) && this.dashDY <= 0) {
      this.endDash();
      this.doJump();
      this.vx = (this.dashDX || this.facing) * 225 * this.speedMul;
      this.airMax = Math.abs(this.vx);
      return;
    }
    if (this.jumpBuf > 0 && this.wallDir !== 0) {
      this.endDash();
      this.doWallJump();
      return;
    }
    if (this.dashT <= 0) this.endDash();
  }

  endDash() {
    this.dashT = 0;
    this.dashCd = PHYS.dashCooldown;
    if (this.dashDY < 0) this.vy *= 0.45;
    const end = PHYS.dashEndSpeed * this.speedMul;
    if (Math.abs(this.vx) > end) this.vx = Math.sign(this.vx) * end;
    this.airMax = Math.max(PHYS.walkMax * this.speedMul, Math.abs(this.vx));
  }

  startPound() {
    this.pound = 1;
    this.poundT = PHYS.poundHover;
    this.vx = 0;
    this.vy = 0;
    this.dashT = 0;
    this.sqx = 1.2;
    this.sqy = 0.8;
    sfx('hammer');
  }

  private updatePound(dt: number) {
    this.vx = 0;
    if (this.pound === 1) {
      this.vy = 0;
      this.poundT -= dt;
      if (this.poundT <= 0) this.pound = 2;
    } else this.vy = PHYS.poundSpeed;
  }

  useSkill() {
    const w = this.world;
    if (this.skillCd > 0 || this.lock) return;
    if (this.power === 'fire' || this.power === 'ice') {
      let n = 0;
      for (const e of w.entities) if (e instanceof Shot && !e.dead) n++;
      if (n >= 2) return;
      w.spawn(new Shot(w, this.facing > 0 ? this.right - 2 : this.x - 6, this.y + (this.crouch ? 2 : 8), this.facing, this.power === 'ice', this.pierce));
      sfx(this.power === 'ice' ? 'iceball' : 'fireball');
      this.skillCd = 0.16;
      this.throwT = 0.15;
    } else if (this.power === 'prop' && !this.propUsed) {
      this.propUsed = true;
      this.pound = 0;
      this.dashT = 0;
      this.vy = -PHYS.propellerV * this.jumpMul;
      this.noCut = true;
      this.onGround = false;
      this.propSpin = 0.7;
      sfx('propeller');
      w.particles.ring(this.cx, this.bottom, '#ffffff', 20);
    }
  }

  private collide(dt: number, ix: number) {
    const w = this.world;
    const wasGround = this.onGround;
    const dashing = this.dashT > 0;
    const r = moveBody(w, this, dt, {
      semi: this.dropT <= 0,
      hidden: true,
      corner: dashing ? 7 : 5,
      onHead: (tx, ty) => w.bumpTile(tx, ty, dashing ? 'dash' : 'head'),
      onSide: dashing ? (tx, ty) => w.tileAt(tx, ty) !== T.SWITCH && w.bumpTile(tx, ty, 'dash') : undefined,
    });
    this.floorTile = r.floorTile;
    if (dashing && (r.wallL || r.wallR) && this.dashDY === 0) {
      this.endDash();
      this.vx = 0;
    }
    this.ride = null;
    if (this.vy >= 0 && !this.onGround) {
      for (const e of w.platforms) {
        if (!e.solidTop || e.dead || !e.active) continue;
        if (this.right > e.x + 1 && this.x < e.right - 1 && this.prevBottom <= e.y - e.dy + 2 && this.bottom >= e.y) {
          this.y = e.y - this.h;
          this.vy = 0;
          this.onGround = true;
          this.ride = e;
          if (e instanceof Spring) e.onLand(this);
          else if (e instanceof Donut) e.onStand(dt);
          break;
        }
      }
    }
    if (this.onGround && !wasGround) this.onLand();
    if (this.onGround) {
      this.coyote = PHYS.coyote;
      if (this.dashT <= 0) this.dashes = this.maxDashes;
      this.airJumpsLeft = this.airJumps;
      this.propUsed = false;
      if (this.pound === 0) this.combo = 0;
    }
    this.wallDir = 0;
    this.wallSlide = false;
    if (!this.onGround && this.pound === 0) {
      for (const side of [-1, 1]) {
        const tx = Math.floor((side < 0 ? this.x - 1.5 : this.right + 1.5) / TILE);
        const a = Math.floor((this.y + 3) / TILE);
        const b = Math.floor((this.bottom - 3) / TILE);
        if ((w.solidAt(tx, a) && w.tileAt(tx, a) !== T.SPIKES) || (w.solidAt(tx, b) && w.tileAt(tx, b) !== T.SPIKES)) {
          if (ix === side || this.dashT > 0) {
            this.wallDir = side;
            this.wallSlide = this.vy > 0 && ix === side;
          } else if (!this.wallDir) this.wallDir = side;
        }
      }
      if (this.wallSlide) {
        this.facing = -this.wallDir;
        if (Math.random() < 0.25) w.particles.dust(this.wallDir > 0 ? this.right : this.x, this.y + 4, 1, '#e0e0e0');
      }
    }
  }

  private onLand() {
    const w = this.world;
    if (this.pound === 2) {
      const broke = w.poundImpact(this);
      if (broke) {
        this.onGround = false;
        return;
      }
      this.pound = 0;
      this.landLag = 0.12;
      this.vy = -110;
      this.onGround = false;
      this.sqx = 1.4;
      this.sqy = 0.6;
      return;
    }
    this.sqx = 1.25;
    this.sqy = 0.78;
    w.particles.dust(this.cx, this.bottom, 3);
  }

  private afterMove(_dt: number) {
    const w = this.world;
    const tx0 = Math.floor(this.x / TILE);
    const tx1 = Math.floor((this.right - 0.01) / TILE);
    const ty0 = Math.floor(this.y / TILE);
    const ty1 = Math.floor((this.bottom - 0.01) / TILE);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = w.tileAt(tx, ty);
        if (t === T.COIN) w.collectCoinTile(tx, ty);
      }
    if (this.magnet > 0) {
      const r = Math.ceil(this.magnet / TILE);
      const ctx = Math.floor(this.cx / TILE);
      const cty = Math.floor(this.cy / TILE);
      for (let ty = cty - r; ty <= cty + r; ty++)
        for (let tx = ctx - r; tx <= ctx + r; tx++) if (w.tileAt(tx, ty) === T.COIN && Math.hypot((tx + 0.5) * TILE - this.cx, (ty + 0.5) * TILE - this.cy) < this.magnet) w.collectCoinTile(tx, ty, true);
    }
    let lava = false;
    let spike = false;
    for (let ty = Math.floor((this.y + 4) / TILE); ty <= Math.floor((this.bottom - 3) / TILE); ty++)
      for (let tx = Math.floor((this.x + 2) / TILE); tx <= Math.floor((this.right - 2) / TILE); tx++) if (w.tileAt(tx, ty) === T.LAVA) lava = true;
    for (let ty = Math.floor((this.y - 1) / TILE); ty <= Math.floor((this.bottom + 1) / TILE); ty++)
      for (let tx = Math.floor((this.x - 1) / TILE); tx <= Math.floor((this.right + 0.5) / TILE); tx++) if (w.tileAt(tx, ty) === T.SPIKES) spike = true;
    if (lava) return this.die('lava');
    if (spike && this.star <= 0) {
      if (this.invuln <= 0) {
        this.hurt();
        if (!this.dead) {
          this.vy = -260;
          this.noCut = true;
          this.pound = 0;
        }
      }
    }
    if (this.y > w.level.pxH + 8) this.die('pit');
  }

  bounce() {
    const hold = this.world.input.down('jump');
    this.vy = -(hold ? PHYS.stompBounceHold : PHYS.stompBounce) * this.jumpMul;
    this.noCut = true;
    this.jumpHeld = hold;
    this.dashT = 0;
    this.dashes = this.maxDashes;
    this.airJumpsLeft = this.airJumps;
    this.propUsed = false;
    this.onGround = false;
    this.sqx = 0.85;
    this.sqy = 1.2;
  }

  springLaunch() {
    const hold = this.world.input.down('jump');
    this.vy = -(hold ? PHYS.springVHold : PHYS.springV) * this.jumpMul;
    this.noCut = true;
    this.onGround = false;
    this.pound = 0;
    this.dashT = 0;
    this.dashes = this.maxDashes;
    this.airJumpsLeft = this.airJumps;
    this.propUsed = false;
    this.sqx = 0.7;
    this.sqy = 1.4;
    this.world.stat('springs');
  }

  hurt() {
    const w = this.world;
    if (this.invuln > 0 || this.star > 0 || this.dead || this.lock || this.growT > 0) return;
    if (this.shield > 0) {
      this.shield--;
      this.invuln = 1.2;
      sfx('shatter');
      w.particles.burst(this.cx, this.cy, 14, ['#80e0ff', '#ffffff'], 140, 200, 0.5);
      return;
    }
    this.noHit = false;
    if (this.power === 'small') return this.die('hit');
    this.power = this.power === 'big' ? 'small' : 'big';
    this.crouch = false;
    this.applyHeight();
    this.invuln = PHYS.hurtInvuln;
    sfx('powerdown');
    w.hitstop(0.12);
    w.shake(2, 0.15);
    w.onPowerChange();
  }

  die(reason: 'hit' | 'pit' | 'lava' | 'crush') {
    if (this.dead) return;
    this.noHit = false;
    this.dead = true;
    this.deadT = 0;
    this.vx = 0;
    this.vy = reason === 'pit' ? 0 : -420;
    this.power = 'small';
    this.crouch = false;
    this.h = 14;
    this.star = 0;
    this.world.onPlayerDying(reason);
  }

  private updateDead(dt: number) {
    this.deadT += dt;
    if (this.deadT > 0.5) {
      this.vy += 1100 * dt;
      this.y += this.vy * dt;
    }
    if (this.deadT > 2.4) this.world.onPlayerDead();
  }

  givePower(p: Power) {
    const w = this.world;
    if (p === 'big') {
      if (this.power === 'small') this.power = 'big';
    } else this.power = p;
    this.applyHeight();
    this.growT = 0.5;
    sfx('powerup');
    w.hitstop(0.2);
    w.particles.sparkle(this.cx, this.cy, 10);
    w.stat('powerups');
    w.onPowerChange();
  }

  giveStar() {
    this.star = PHYS.starTime * this.starMul;
    sfx('powerup');
    this.world.onStar();
  }

  enterPipe(dest: { tx: number; ty: number }, pipeTx: number) {
    this.lock = 'pipe';
    this.lockT = 0;
    this.pipePhase = 0;
    this.pipeDest = dest;
    this.vx = 0;
    this.vy = 0;
    this.crouch = false;
    this.applyHeight();
    this.x = pipeTx * TILE + TILE - this.w / 2;
    sfx('pipe');
  }

  grabFlag(poleX: number, bottom: number) {
    this.lock = 'flag';
    this.lockT = 0;
    this.vx = 0;
    this.vy = 0;
    this.dashT = 0;
    this.pound = 0;
    this.x = poleX - this.w + 4;
    this.facing = 1;
    this.flagBottom = bottom;
  }

  private updateLocked(dt: number) {
    const w = this.world;
    this.lockT += dt;
    if (this.lock === 'pipe') {
      if (this.pipePhase === 0) {
        this.y += 42 * dt;
        if (this.lockT > 0.75 && this.pipeDest) {
          this.pipePhase = 1;
          this.lockT = 0;
          this.x = this.pipeDest.tx * TILE + TILE - this.w / 2;
          this.y = this.pipeDest.ty * TILE + 2;
          w.snapCamera();
          sfx('pipe');
        }
      } else {
        this.y -= 42 * dt;
        if (this.bottom <= this.pipeDest!.ty * TILE) {
          this.y = this.pipeDest!.ty * TILE - this.h;
          this.lock = '';
          this.onGround = true;
          this.invuln = Math.max(this.invuln, 0.5);
        }
      }
    } else if (this.lock === 'flag') {
      if (this.bottom < this.flagBottom) this.y = Math.min(this.flagBottom - this.h, this.y + 150 * dt);
      if (this.lockT > 1.2) {
        this.lock = 'walk';
        this.facing = 1;
        this.x += 10;
      }
    } else if (this.lock === 'walk') {
      this.vx = 70;
      this.vy = Math.min(400, this.vy + 1200 * dt);
      moveBody(w, this, dt, { semi: true });
      this.anim += dt;
      if (this.cx >= this.walkTo) {
        this.lock = 'hidden';
        this.lockT = 0;
        w.onReachCastle();
      }
    } else if (this.lock === 'win') {
      this.vx = 0;
      this.vy = Math.min(400, this.vy + 1200 * dt);
      moveBody(w, this, dt, { semi: true });
    }
  }

  frameName(): string {
    const big = this.big;
    const pre = big ? 'b_' : 's_';
    if (this.dead) return 's_death';
    if (this.lock === 'flag') return pre + 'skid';
    if (this.lock === 'walk') return pre + 'walk' + (1 + (Math.floor(this.anim * 10) % 3));
    if (this.lock === 'pipe' || this.lock === 'win') return pre + 'idle';
    if (this.pound) return big ? 'b_crouch' : 's_pound';
    if (this.crouch) return 'b_crouch';
    if (this.dashT > 0 || !this.onGround) return this.wallSlide ? pre + 'skid' : pre + 'jump';
    if (this.skidding) return pre + 'skid';
    const sp = Math.abs(this.vx);
    if (sp > 6) {
      const rate = 6 + sp * 0.09;
      return pre + 'walk' + (1 + (Math.floor(this.anim * rate) % 3));
    }
    return pre + 'idle';
  }

  palKey(): string {
    if (this.star > 0) return 'st' + (Math.floor(this.anim * 16) % 4);
    if (this.growT > 0 && Math.floor(this.growT * 20) % 2) return 'st0';
    if (this.power === 'fire') return 'f';
    if (this.power === 'ice') return 'i';
    if (this.world.skin === 'rainbow') return 'rb' + (Math.floor(this.anim * 6) % 4);
    return 'n';
  }

  draw(g: CanvasRenderingContext2D, cx: number, cy: number) {
    if (this.lock === 'hidden') return;
    const w = this.world;
    for (const t of this.trail) {
      g.globalAlpha = Math.max(0, t.t / 0.22) * 0.45;
      const c = w.sprite(`hero_st${Math.floor(t.t * 30) % 4}_${t.f}`, t.flip);
      g.drawImage(c, Math.round(t.x + this.w / 2 - c.width / 2 - cx), Math.round(t.y + this.h - c.height - cy));
    }
    g.globalAlpha = 1;
    if (this.invuln > 0 && !this.dead && Math.floor(this.invuln * 20) % 2 === 0) return;
    const f = this.frameName();
    const c = w.sprite(`hero_${this.palKey()}_${f}`, this.facing < 0);
    const bx = Math.round(this.x + this.w / 2 - cx);
    const by = Math.round(this.bottom - cy);
    if (this.dead || (this.sqx > 0.98 && this.sqx < 1.02 && this.sqy > 0.98 && this.sqy < 1.02)) g.drawImage(c, bx - c.width / 2, by - c.height);
    else {
      g.save();
      g.translate(bx, by);
      g.scale(this.sqx, this.sqy);
      g.drawImage(c, -c.width / 2, -c.height);
      g.restore();
    }
    if (this.power === 'prop' && !this.dead) {
      const top = by - (this.crouch ? 18 : this.big ? 32 : 16) - 2;
      const spin = this.propSpin > 0 || (!this.onGround && this.vy > 0 && (w.input.down('jump') || w.input.down('skill')));
      const bw = spin ? Math.round(Math.abs(Math.cos(this.anim * 40)) * 7) + 1 : 6;
      g.fillStyle = '#606070';
      g.fillRect(bx - 1, top, 2, 3);
      g.fillStyle = '#ffd418';
      g.fillRect(bx - bw, top - 1, bw * 2, 2);
    }
    if (this.shield > 0 && !this.dead) {
      g.strokeStyle = 'rgba(128,224,255,0.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(bx, by - this.h / 2 - 1, Math.max(this.w, this.h) * 0.75, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

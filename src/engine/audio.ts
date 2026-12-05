import { SONGS } from '../content/songs.ts';
import type { Song, SongId } from '../content/types.ts';

type Ch = 'sq1' | 'sq2' | 'tri' | 'noi';
interface Ev {
  ch: Ch;
  f: number;
  len: number;
  drum?: string;
}
interface Compiled {
  stepDur: number;
  steps: Ev[][];
  total: number;
  loop: boolean;
  duty1: number;
  duty2: number;
  vol: Record<Ch, number>;
}

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_RE = /^([A-G])(#|b)?([0-8])$/;

export function noteFreq(tok: string): number | null {
  const m = NOTE_RE.exec(tok);
  if (!m) return null;
  let s = SEMI[m[1]];
  if (m[2] === '#') s++;
  else if (m[2] === 'b') s--;
  const midi = (parseInt(m[3], 10) + 1) * 12 + s;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function tokens(s: string | undefined): string[] {
  if (!s) return [];
  return s.split(/\s+/).filter((t) => t && t !== '|');
}

function compile(song: Song): Compiled {
  const spb = song.steps ?? 4;
  const chans: Ch[] = ['sq1', 'sq2', 'tri', 'noi'];
  const flat: Record<Ch, string[]> = { sq1: [], sq2: [], tri: [], noi: [] };
  for (const name of song.order) {
    const part = song.parts[name];
    if (!part) continue;
    const toks = chans.map((c) => tokens(part[c]));
    const n = Math.max(...toks.map((t) => t.length));
    chans.forEach((c, ci) => {
      for (let i = 0; i < n; i++) flat[c].push(toks[ci][i] ?? '.');
    });
  }
  const total = flat.sq1.length;
  const steps: Ev[][] = Array.from({ length: total }, () => []);
  for (const c of ['sq1', 'sq2', 'tri'] as Ch[]) {
    const arr = flat[c];
    let i = 0;
    while (i < total) {
      const f = noteFreq(arr[i]);
      if (f) {
        let j = i + 1;
        while (j < total && arr[j] === '-') j++;
        steps[i].push({ ch: c, f, len: j - i });
        i = j;
      } else i++;
    }
  }
  flat.noi.forEach((t, i) => {
    if (t === 'k' || t === 's' || t === 'h' || t === 'o') steps[i].push({ ch: 'noi', f: 0, len: 1, drum: t });
  });
  return {
    stepDur: 60 / song.bpm / spb,
    steps,
    total,
    loop: song.loop !== false,
    duty1: song.duty1 ?? 0.5,
    duty2: song.duty2 ?? 0.25,
    vol: { sq1: song.vol?.sq1 ?? 0.5, sq2: song.vol?.sq2 ?? 0.35, tri: song.vol?.tri ?? 0.6, noi: song.vol?.noi ?? 0.35 },
  };
}

export type SfxName =
  | 'jump' | 'bigJump' | 'wallJump' | 'stomp' | 'coin' | 'bump' | 'break' | 'sprout' | 'powerup' | 'powerdown'
  | 'fireball' | 'iceball' | 'kick' | 'dash' | 'pound' | 'spring' | 'starCoin' | 'checkpoint' | 'hurt' | 'pipe'
  | 'flag' | 'heart' | 'bossHit' | 'bossDie' | 'freeze' | 'thwomp' | 'cannon' | 'select' | 'confirm' | 'back'
  | 'pause' | 'switch' | 'crystal' | 'propeller' | 'hammer' | 'card' | 'shatter' | 'fall' | 'roar' | 'firework' | 'gate';

class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  waves: Record<string, PeriodicWave> = {};
  noiseBuf!: AudioBuffer;
  musicVol = 0.6;
  sfxVol = 0.8;
  private cache = new Map<SongId, Compiled>();
  private song: Compiled | null = null;
  songId: SongId | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private paused = false;
  private onEnd: (() => void) | null = null;
  private lastSfx = new Map<string, number>();
  muted = false;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.applyVolumes();
      for (const d of [0.125, 0.25, 0.5]) this.waves['p' + d] = this.pulse(d);
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, 22050);
      silent.connect(ctx.destination);
      silent.start(0);
    }
    if (this.ctx.state === 'suspended' && !this.muted) this.ctx.resume().catch(() => {});
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (!this.ctx) return;
    if (m) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music;
    this.sfxVol = sfx;
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    this.musicBus.gain.value = this.musicVol * 0.55;
    this.sfxBus.gain.value = this.sfxVol * 0.7;
  }

  private pulse(duty: number): PeriodicWave {
    const n = 40;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return this.ctx!.createPeriodicWave(real, imag);
  }

  private osc(kind: string, f: number, t: number): OscillatorNode {
    const o = this.ctx!.createOscillator();
    if (kind === 'sine' || kind === 'triangle' || kind === 'sawtooth' || kind === 'square') o.type = kind;
    else o.setPeriodicWave(this.waves[kind] ?? this.waves['p0.5']);
    o.frequency.setValueAtTime(f, t);
    return o;
  }

  private tone(kind: string, f0: number, f1: number, dur: number, vol: number, delay = 0, bus?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = this.osc(kind, f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, type: BiquadFilterType, f0: number, f1 = f0, delay = 0, q = 0.8, bus?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(flt).connect(g).connect(bus ?? this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private arp(kind: string, freqs: number[], step: number, vol: number, last = step * 2, delay = 0) {
    freqs.forEach((f, i) => this.tone(kind, f, f, i === freqs.length - 1 ? last : step * 1.1, vol, delay + i * step));
  }

  sfx(name: SfxName) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const last = this.lastSfx.get(name) ?? -1;
    if (now - last < 0.03) return;
    this.lastSfx.set(name, now);
    const N = (n: string) => noteFreq(n) ?? 440;
    switch (name) {
      case 'jump': this.tone('p0.25', 240, 640, 0.16, 0.22); break;
      case 'bigJump': this.tone('p0.25', 180, 520, 0.18, 0.24); break;
      case 'wallJump': this.tone('p0.25', 330, 880, 0.12, 0.22); this.noise(0.06, 0.15, 'highpass', 3000); break;
      case 'stomp': this.tone('p0.5', 520, 140, 0.1, 0.3); this.noise(0.05, 0.2, 'lowpass', 1200); break;
      case 'coin': this.tone('p0.25', N('B5'), N('B5'), 0.07, 0.2); this.tone('p0.25', N('E6'), N('E6'), 0.32, 0.2, 0.07); break;
      case 'bump': this.tone('p0.5', 160, 80, 0.09, 0.3); break;
      case 'break': this.noise(0.28, 0.5, 'lowpass', 2400, 300); this.tone('p0.5', 240, 60, 0.15, 0.2); break;
      case 'sprout': for (let i = 0; i < 6; i++) this.tone('p0.25', 200 + i * 90, 260 + i * 90, 0.05, 0.16, i * 0.045); break;
      case 'powerup': this.arp('p0.25', ['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7'].map(N), 0.045, 0.2, 0.18); break;
      case 'powerdown': this.arp('p0.5', ['A5', 'E5', 'A4', 'E4', 'A3'].map(N), 0.06, 0.2, 0.15); break;
      case 'fireball': this.tone('p0.5', 900, 280, 0.07, 0.2); break;
      case 'iceball': this.tone('triangle', 1800, 900, 0.09, 0.3); this.noise(0.05, 0.12, 'highpass', 6000); break;
      case 'kick': this.tone('p0.5', 760, 200, 0.06, 0.28); break;
      case 'dash': this.noise(0.18, 0.32, 'bandpass', 3500, 700, 0, 1.2); this.tone('p0.125', 380, 1100, 0.09, 0.14); break;
      case 'pound': this.tone('sine', 150, 38, 0.32, 0.7); this.noise(0.3, 0.45, 'lowpass', 900, 120); break;
      case 'spring': this.tone('triangle', 180, 760, 0.22, 0.45); this.tone('p0.25', 360, 1500, 0.18, 0.1, 0.03); break;
      case 'starCoin': this.arp('p0.25', ['E6', 'G6', 'B6', 'E7', 'G7'].map(N), 0.06, 0.18, 0.3); this.arp('triangle', ['E5', 'B5', 'E6'].map(N), 0.08, 0.3, 0.3); break;
      case 'checkpoint': this.arp('p0.25', ['G5', 'C6', 'E6', 'G6', 'C7'].map(N), 0.06, 0.2, 0.3); break;
      case 'hurt': this.tone('p0.5', 700, 160, 0.25, 0.28); this.noise(0.12, 0.2, 'bandpass', 900); break;
      case 'pipe': for (let i = 0; i < 3; i++) this.tone('p0.5', 420, 160, 0.08, 0.25, i * 0.11); break;
      case 'flag': this.tone('p0.25', 300, 1500, 0.7, 0.16); break;
      case 'heart': this.arp('p0.25', ['E6', 'G6', 'E7', 'C7', 'D7', 'G7'].map(N), 0.06, 0.18, 0.2); break;
      case 'bossHit': this.noise(0.3, 0.5, 'lowpass', 1800, 200); this.tone('p0.5', 420, 70, 0.3, 0.32); break;
      case 'bossDie': for (let i = 0; i < 6; i++) this.noise(0.4, 0.5, 'lowpass', 1500, 100, i * 0.16); this.tone('sawtooth', 300, 30, 1.2, 0.25); break;
      case 'freeze': this.tone('triangle', 2400, 700, 0.2, 0.3); this.noise(0.16, 0.2, 'highpass', 5000); break;
      case 'shatter': this.noise(0.22, 0.35, 'highpass', 3000, 1200); this.tone('triangle', 2000, 2600, 0.1, 0.2); break;
      case 'thwomp': this.tone('sine', 110, 35, 0.35, 0.8); this.noise(0.35, 0.5, 'lowpass', 600, 80); break;
      case 'cannon': this.noise(0.22, 0.6, 'lowpass', 1400, 150); this.tone('sine', 120, 40, 0.18, 0.5); break;
      case 'select': this.tone('p0.5', 880, 880, 0.04, 0.15); break;
      case 'confirm': this.tone('p0.25', 660, 660, 0.05, 0.18); this.tone('p0.25', 990, 990, 0.09, 0.18, 0.05); break;
      case 'back': this.tone('p0.25', 660, 660, 0.05, 0.16); this.tone('p0.25', 440, 440, 0.08, 0.16, 0.05); break;
      case 'pause': this.arp('p0.5', ['E6', 'C6', 'E6', 'C6'].map(N), 0.06, 0.15, 0.08); break;
      case 'switch': this.tone('p0.5', 500, 500, 0.05, 0.25); this.tone('p0.5', 750, 750, 0.08, 0.25, 0.06); break;
      case 'crystal': this.tone('triangle', 1200, 2600, 0.14, 0.35); this.tone('p0.125', 2400, 3200, 0.1, 0.08); break;
      case 'propeller': this.noise(0.4, 0.25, 'bandpass', 900, 2600, 0, 3); this.tone('p0.125', 300, 900, 0.3, 0.1); break;
      case 'hammer': this.noise(0.08, 0.15, 'bandpass', 2000, 1200, 0, 2); break;
      case 'card': this.arp('p0.25', ['C6', 'G6', 'C7'].map(N), 0.05, 0.16, 0.2); break;
      case 'fall': this.tone('p0.5', 600, 120, 0.4, 0.15); break;
      case 'roar': this.tone('sawtooth', 160, 60, 0.6, 0.25); this.noise(0.6, 0.3, 'lowpass', 700, 150); break;
      case 'firework': this.noise(0.5, 0.45, 'lowpass', 2600, 200); break;
      case 'gate': this.tone('sine', 90, 50, 0.4, 0.6); this.noise(0.3, 0.3, 'lowpass', 500); break;
    }
  }

  private schedule(ev: Ev, t: number, c: Compiled) {
    const ctx = this.ctx!;
    const dur = ev.len * c.stepDur;
    if (ev.ch === 'noi') {
      const bus = this.musicBus;
      const v = c.vol.noi;
      const g = ctx.createGain();
      g.connect(bus);
      if (ev.drum === 'k') {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
        g.gain.setValueAtTime(v * 1.6, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.18);
      } else {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const flt = ctx.createBiquadFilter();
        let len = 0.05;
        if (ev.drum === 's') {
          flt.type = 'bandpass';
          flt.frequency.value = 1800;
          flt.Q.value = 0.6;
          len = 0.13;
          g.gain.setValueAtTime(v * 1.2, t);
        } else {
          flt.type = 'highpass';
          flt.frequency.value = 7000;
          len = ev.drum === 'o' ? 0.2 : 0.04;
          g.gain.setValueAtTime(v * 0.55, t);
        }
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        src.connect(flt).connect(g);
        src.start(t, Math.random() * 0.8);
        src.stop(t + len + 0.02);
      }
      return;
    }
    const kind = ev.ch === 'tri' ? 'triangle' : 'p' + (ev.ch === 'sq1' ? c.duty1 : c.duty2);
    const o = this.osc(kind, ev.f, t);
    const g = ctx.createGain();
    const v = c.vol[ev.ch] * (ev.ch === 'tri' ? 0.5 : 0.18);
    const end = t + Math.max(0.03, dur - 0.012);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.006);
    if (ev.ch !== 'tri') g.gain.setTargetAtTime(v * 0.62, t + 0.02, 0.09);
    g.gain.setTargetAtTime(0.0001, end - 0.01, 0.012);
    o.connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(end + 0.06);
  }

  private tick = () => {
    const c = this.song;
    const ctx = this.ctx;
    if (!c || !ctx || this.paused) return;
    const ahead = ctx.currentTime + 0.14;
    if (this.nextTime < ctx.currentTime - 0.3) this.nextTime = ctx.currentTime + 0.02;
    while (this.nextTime < ahead) {
      if (this.step >= c.total) {
        if (c.loop) this.step = 0;
        else {
          const cb = this.onEnd;
          const endAt = this.nextTime - ctx.currentTime;
          this.stopMusic();
          if (cb) setTimeout(cb, Math.max(0, endAt * 1000));
          return;
        }
      }
      for (const ev of c.steps[this.step]) this.schedule(ev, this.nextTime, c);
      this.nextTime += c.stepDur;
      this.step++;
    }
  };

  playMusic(id: SongId, opts: { restart?: boolean; onEnd?: () => void } = {}) {
    if (!this.ctx) {
      this.songId = id;
      return;
    }
    if (this.songId === id && this.song && !opts.restart && !this.paused) return;
    const def = SONGS[id];
    this.stopMusic();
    this.songId = id;
    if (!def) return;
    let c = this.cache.get(id);
    if (!c) {
      c = compile(def);
      this.cache.set(id, c);
    }
    if (c.total === 0) return;
    this.song = c;
    this.step = 0;
    this.paused = false;
    this.onEnd = opts.onEnd ?? null;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.timer = window.setInterval(this.tick, 25);
    this.tick();
  }

  stopMusic() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.song = null;
    this.songId = null;
    this.onEnd = null;
  }

  pauseMusic(p: boolean) {
    this.paused = p;
    if (!p && this.ctx) this.nextTime = this.ctx.currentTime + 0.05;
  }

  resumePending() {
    if (this.ctx && this.songId && !this.song) {
      const id = this.songId;
      this.songId = null;
      this.playMusic(id);
    }
  }
}

export const audio = new AudioSys();
export const sfx = (n: SfxName) => audio.sfx(n);

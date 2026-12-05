import type { Song, SongId, SongPart } from './types.ts';

// 原创芯片音乐。记法：旋律写成 "E5:2 G5:4 .:2"（音名:步数，. 为休止），一步 = 16 分音符；
// 和弦写成 "C G Am F"（每个和弦一小节，"G+C" 表示前后各半小节），自动生成三角波低音、副旋律琶音和噪声鼓。

const BAR = 16;
const NN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, B: 11 };

const nm = (m: number): string => NN[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

function seq(src: string): string[] {
  const out: string[] = [];
  for (const t of src.split(/\s+/)) {
    if (!t || t === '|') continue;
    const [n, d] = t.split(':');
    const dur = d ? parseInt(d, 10) : 1;
    out.push(n);
    for (let i = 1; i < dur; i++) out.push(n === '.' ? '.' : '-');
  }
  return out;
}

interface Chord {
  root: number;
  q: number[];
}

function chord(sym: string): Chord {
  const m = /^([A-G](?:#|b)?)(m|dim|sus)?$/.exec(sym);
  if (!m) throw new Error(`bad chord ${sym}`);
  const q = m[2] === 'm' ? [0, 3, 7] : m[2] === 'dim' ? [0, 3, 6] : m[2] === 'sus' ? [0, 5, 7] : [0, 4, 7];
  return { root: PC[m[1]], q };
}

type Pat = [number | null, number][];
type Voice = (c: Chord) => Pat;

function rep(p: Pat, n: number): Pat {
  const out: Pat = [];
  for (let i = 0; i < n; i++) out.push(...p);
  return out;
}

// 低音：根音落在 E2~D#3
const bassRoot = (c: Chord): number => {
  const m = 36 + c.root;
  return m < 40 ? m + 12 : m;
};
const BASS: Record<string, Voice> = {
  pump: (c) => rep([[bassRoot(c), 2], [bassRoot(c) + 12, 2]], 4),
  drive: (c) => rep([[bassRoot(c), 2]], 8),
  walk: (c) => [[bassRoot(c), 4], [bassRoot(c) + 7, 4], [bassRoot(c) + 12, 4], [bassRoot(c) + 7, 4]],
  half: (c) => [[bassRoot(c), 8], [bassRoot(c) + 7, 8]],
  gallop: (c) => rep([[bassRoot(c), 2], [bassRoot(c), 1], [bassRoot(c) + 12, 1]], 4),
  sparse: (c) => [[bassRoot(c), 6], [null, 2], [bassRoot(c) + 7, 4], [null, 4]],
};

// 副旋律：和弦音（基准 C4~B4，可整体移八度）
const tone = (c: Chord, i: number, oct: number): number => 60 + oct * 12 + c.root + (i < 3 ? c.q[i] : 12);
const ARP: Record<string, (c: Chord, oct: number) => Pat> = {
  up8: (c, o) => [[tone(c, 0, o), 2], [tone(c, 1, o), 2], [tone(c, 2, o), 2], [tone(c, 3, o), 2], [tone(c, 2, o), 2], [tone(c, 1, o), 2], [tone(c, 0, o), 2], [tone(c, 1, o), 2]],
  arp16: (c, o) => rep([[tone(c, 0, o), 1], [tone(c, 1, o), 1], [tone(c, 2, o), 1], [tone(c, 3, o), 1]], 4),
  pad: (c, o) => [[tone(c, 1, o), 8], [tone(c, 2, o), 8]],
  stab: (c, o) => rep([[null, 2], [tone(c, 1, o), 2], [null, 2], [tone(c, 2, o), 2]], 2),
  bell: (c, o) => [[tone(c, 3, o), 4], [tone(c, 2, o), 4], [tone(c, 1, o), 4], [tone(c, 2, o), 4]],
};

const DRUM: Record<string, string> = {
  rock: 'k . h . s . h . k . h k s . h .',
  drive: 'k . h k s . h . k . h k s . h h',
  shuffle: 'k . h h s . h . k . h h s . h .',
  light: 'k . . . h . . . s . . . h . . .',
  march: 'k . . k s . . . k . . k s . k .',
  boss: 'k h k h s h k h k h k h s h s s',
  soft: 'k . . . . . . . h . . . . . . .',
  fill: 'k . s . k . s s k s s s s s s s',
  none: '. . . . . . . . . . . . . . . .',
};

function render(p: Pat, steps: number): string[] {
  const out: string[] = [];
  for (const [m, d] of p) {
    for (let i = 0; i < d && out.length < steps; i++) out.push(m === null ? '.' : i === 0 ? nm(m) : '-');
    if (out.length >= steps) break;
  }
  while (out.length < steps) out.push('.');
  return out;
}

function voiceChords(chords: string, fn: (c: Chord) => Pat): string[] {
  const out: string[] = [];
  for (const bar of chords.split(/\s+/).filter(Boolean)) {
    const halves = bar.split('+');
    for (const h of halves) out.push(...render(fn(chord(h)), BAR / halves.length));
  }
  return out;
}

interface PartOpt {
  mel: string; // 旋律
  chords: string; // 和弦进行
  arp?: string; // 副旋律风格
  arpOct?: number;
  bass?: string; // 低音风格
  drums?: string | string[]; // 鼓（每小节一种，数组则依次循环）
  sq2?: string; // 直接给出副旋律（覆盖 arp）
}

function part(o: PartOpt): SongPart {
  const sq1 = seq(o.mel);
  const bars = sq1.length / BAR;
  const sq2 = o.sq2 ? seq(o.sq2) : voiceChords(o.chords, (c) => ARP[o.arp ?? 'up8'](c, o.arpOct ?? 0));
  const tri = voiceChords(o.chords, BASS[o.bass ?? 'pump']);
  const dl = Array.isArray(o.drums) ? o.drums : [o.drums ?? 'rock'];
  const noi: string[] = [];
  for (let b = 0; b < bars; b++) noi.push(...DRUM[dl[b % dl.length]].split(' '));
  if (!Number.isInteger(bars) || sq2.length !== sq1.length || tri.length !== sq1.length) {
    throw new Error(`song part length mismatch: sq1=${sq1.length} sq2=${sq2.length} tri=${tri.length}`);
  }
  return { sq1: sq1.join(' '), sq2: sq2.join(' '), tri: tri.join(' '), noi: noi.join(' ') };
}

function raw(p: { sq1?: string; sq2?: string; tri?: string; noi?: string }): SongPart {
  const out: SongPart = {};
  if (p.sq1) out.sq1 = seq(p.sq1).join(' ');
  if (p.sq2) out.sq2 = seq(p.sq2).join(' ');
  if (p.tri) out.tri = seq(p.tri).join(' ');
  if (p.noi) out.noi = p.noi;
  return out;
}

export const SONGS: Record<SongId, Song> = {
  // 标题：英雄感 C 大调
  title: {
    bpm: 140,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      intro: part({
        mel: 'C5:2 E5:2 G5:2 C6:2 E6:2 G6:2 C7:4 | G5:2 .:2 G5:2 .:2 G5:2 A5:2 B5:4',
        chords: 'C G',
        arp: 'pad',
        bass: 'half',
        drums: ['light', 'fill'],
      }),
      a: part({
        mel:
          'G4:2 C5:2 E5:4 D5:2 C5:2 D5:4 | B4:2 D5:2 G5:6 F5:2 E5:2 D5:2 | C5:2 E5:2 A5:4 G5:2 E5:2 C5:4 | F5:3 E5:1 D5:2 C5:2 A4:4 C5:4 | ' +
          'G4:2 C5:2 E5:4 G5:2 A5:2 G5:4 | F5:2 E5:2 D5:4 B4:2 C5:2 D5:4 | A5:3 G5:1 F5:2 E5:2 D5:2 E5:2 F5:4 | E5:4 D5:4 C5:8',
        chords: 'C G Am F C G F G+C',
        arp: 'up8',
        bass: 'pump',
        drums: 'rock',
      }),
      b: part({
        mel: 'E5:6 D5:2 C5:4 B4:4 | G5:6 E5:2 D5:4 B4:4 | A5:6 G5:2 F5:4 C5:4 | D5:4 G5:4 B5:4 D6:4',
        chords: 'Am Em F G',
        arp: 'pad',
        bass: 'walk',
        drums: 'rock',
      }),
      c: part({
        mel: 'C6:2 .:2 C6:2 .:2 A5:2 C6:2 .:2 F6:2 | D6:2 .:2 D6:2 .:2 B5:2 D6:2 .:2 G6:2 | E6:4 D6:2 C6:2 B5:4 A5:4 | F5:2 A5:2 D6:2 C6:2 B5:4 G5:4',
        chords: 'F G Em+Am Dm+G',
        arp: 'stab',
        bass: 'drive',
        drums: ['drive', 'drive', 'drive', 'fill'],
      }),
    },
    order: ['intro', 'a', 'b', 'c', 'a'],
  },
  // 世界地图：轻快 F 大调
  map: {
    bpm: 120,
    duty1: 0.25,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'F5:2 A5:2 C6:2 A5:2 G5:4 F5:4 | E5:2 G5:2 C6:4 Bb5:2 A5:2 G5:4 | F5:2 A5:2 D6:4 C6:2 A5:2 F5:4 | D5:2 F5:2 Bb5:4 A5:4 G5:4',
        chords: 'F C Dm Bb',
        arp: 'stab',
        bass: 'walk',
        drums: 'shuffle',
      }),
      a2: part({
        mel: 'F5:2 A5:2 C6:2 A5:2 G5:4 F5:4 | E5:2 G5:2 C6:4 D6:2 C6:2 Bb5:4 | A5:3 G5:1 F5:2 D5:2 Bb5:4 A5:4 | G5:4 E5:4 F5:8',
        chords: 'F C Bb C+F',
        arp: 'stab',
        bass: 'walk',
        drums: 'shuffle',
      }),
      b: part({
        mel: 'D6:4 C6:2 Bb5:2 F5:8 | E6:4 D6:2 C6:2 G5:8 | C6:2 A5:2 E5:2 A5:2 C6:4 E6:4 | D6:6 C6:2 A5:8',
        chords: 'Bb C Am Dm',
        arp: 'up8',
        bass: 'half',
        drums: 'shuffle',
      }),
      c: part({
        mel: 'Bb5:2 .:2 Bb5:2 A5:2 G5:4 D5:4 | C6:2 .:2 C6:2 Bb5:2 A5:4 G5:4 | A5:2 C6:2 F6:4 E6:2 D6:2 C6:4 | D6:4 A5:4 C6:4 .:4',
        chords: 'Gm C F C',
        arp: 'stab',
        bass: 'walk',
        drums: ['shuffle', 'shuffle', 'shuffle', 'fill'],
      }),
    },
    order: ['a', 'a2', 'b', 'c'],
  },
  // 草原：弹跳欢快 G 大调
  grass: {
    bpm: 150,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      a: part({
        mel: 'D5:2 G5:2 B5:2 G5:1 A5:1 B5:4 D6:4 | C6:2 B5:2 A5:2 F#5:2 A5:4 .:4 | B5:2 G5:2 E5:2 G5:1 A5:1 B5:2 E6:2 D6:4 | C6:2 B5:2 A5:2 G5:2 E5:4 .:4',
        chords: 'G D Em C',
        arp: 'stab',
        bass: 'pump',
        drums: 'rock',
      }),
      a2: part({
        mel: 'D5:2 G5:2 B5:2 G5:1 A5:1 B5:4 D6:4 | E6:2 D6:2 C6:2 A5:2 F#5:4 D5:4 | E5:2 G5:2 C6:4 B5:2 A5:2 G5:2 E5:2 | F#5:4 A5:4 G5:8',
        chords: 'G D C D+G',
        arp: 'stab',
        bass: 'pump',
        drums: 'rock',
      }),
      b: part({
        mel: 'E6:3 D6:1 C6:2 G5:2 E5:4 G5:4 | F#6:3 E6:1 D6:2 A5:2 F#5:4 A5:4 | D6:2 B5:2 F#5:2 B5:2 D6:4 F#6:4 | G6:4 E6:4 B5:8',
        chords: 'C D Bm Em',
        arp: 'up8',
        bass: 'walk',
        drums: 'rock',
      }),
      c: part({
        mel: 'A5:2 C6:2 E6:2 C6:2 A5:2 C6:2 E6:4 | F#5:2 A5:2 D6:2 A5:2 F#5:2 A5:2 D6:4 | G5:2 B5:2 D6:2 G6:4 F#6:2 E6:2 D6:2 | C6:4 B5:4 A5:4 D5:4',
        chords: 'Am D G D',
        arp: 'arp16',
        arpOct: -1,
        bass: 'drive',
        drums: ['drive', 'drive', 'drive', 'fill'],
      }),
    },
    order: ['a', 'a2', 'b', 'c', 'a', 'a2'],
  },
  // 洞窟：神秘 A 小调
  cave: {
    bpm: 120,
    duty1: 0.25,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'A4:4 .:2 E5:2 D5:4 C5:4 | B4:2 C5:2 A4:8 .:4 | C5:4 .:2 F5:2 E5:4 D5:4 | E5:6 D5:2 B4:4 G#4:4',
        chords: 'Am Am F E',
        arp: 'arp16',
        arpOct: -1,
        bass: 'sparse',
        drums: 'light',
      }),
      a2: part({
        mel: 'A4:4 .:2 E5:2 D5:4 C5:4 | B4:2 C5:2 E5:8 .:4 | F5:4 E5:2 D5:2 A5:4 F5:4 | E5:8 G#5:4 B5:4',
        chords: 'Am Am Dm E',
        arp: 'arp16',
        arpOct: -1,
        bass: 'sparse',
        drums: 'light',
      }),
      b: part({
        mel: 'A5:6 G5:2 F5:4 C5:4 | B5:6 A5:2 G5:4 D5:4 | G5:4 E5:4 B4:4 E5:4 | C6:8 A5:8',
        chords: 'F G Em Am',
        arp: 'pad',
        arpOct: -1,
        bass: 'half',
        drums: 'soft',
      }),
      c: part({
        mel: 'F5:2 .:2 F5:2 E5:2 D5:8 | E5:2 .:2 E5:2 D5:2 B4:8 | C5:2 E5:2 A5:2 E5:2 C5:2 E5:2 A5:4 | G#5:4 B5:4 E6:4 .:4',
        chords: 'Dm E Am E',
        arp: 'arp16',
        arpOct: -1,
        bass: 'walk',
        drums: 'light',
      }),
    },
    order: ['a', 'a2', 'b', 'c'],
  },
  // 云端：空灵琶音 D 大调
  sky: {
    bpm: 132,
    duty1: 0.25,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'F#5:6 E5:2 D5:4 A5:4 | E5:6 C#5:2 A4:4 E5:4 | F#5:4 B5:4 A5:4 F#5:4 | G5:6 F#5:2 E5:4 D5:4',
        chords: 'D A Bm G',
        arp: 'arp16',
        bass: 'half',
        drums: 'light',
      }),
      a2: part({
        mel: 'F#5:6 E5:2 D5:4 A5:4 | E5:4 A5:4 C#6:4 E6:4 | D6:6 B5:2 G5:4 B5:4 | A5:8 .:8',
        chords: 'D A G A',
        arp: 'arp16',
        bass: 'half',
        drums: 'light',
      }),
      b: part({
        mel: 'G5:4 B5:4 E6:6 D6:2 | C#6:4 A5:4 E5:8 | F#5:4 A5:4 C#6:6 B5:2 | B5:12 .:4',
        chords: 'Em A F#m Bm',
        arp: 'arp16',
        bass: 'walk',
        drums: 'soft',
      }),
      c: part({
        mel: 'B5:2 A5:2 G5:2 D5:2 G5:4 B5:4 | C#6:2 B5:2 A5:2 E5:2 A5:4 C#6:4 | D6:8 A5:4 F#5:4 | D5:4 F#5:4 A5:4 D6:4',
        chords: 'G A D D',
        arp: 'up8',
        bass: 'walk',
        drums: 'light',
      }),
    },
    order: ['a', 'a2', 'b', 'c'],
  },
  // 雪山：铃声感 F 大调
  snow: {
    bpm: 110,
    duty1: 0.125,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'C6:4 A5:4 F5:4 A5:4 | D6:4 A5:4 F5:6 .:2 | Bb5:4 D6:4 F6:4 D6:4 | C6:6 Bb5:2 A5:4 G5:4',
        chords: 'F Dm Bb C',
        arp: 'bell',
        arpOct: 1,
        bass: 'half',
        drums: 'light',
      }),
      b: part({
        mel: 'Bb5:4 G5:4 D5:4 G5:4 | C6:4 G5:4 E5:4 G5:4 | A5:6 C6:2 F6:8 | E6:4 D6:4 A5:8',
        chords: 'Gm C F Dm',
        arp: 'bell',
        arpOct: 1,
        bass: 'walk',
        drums: 'light',
      }),
      c: part({
        mel: 'D6:2 F6:2 D6:2 Bb5:2 F5:8 | E6:2 G6:2 E6:2 C6:2 G5:8 | C6:4 E6:4 A6:8 | F6:4 E6:4 D6:8',
        chords: 'Bb C Am Dm',
        arp: 'arp16',
        bass: 'half',
        drums: 'soft',
      }),
      d: part({
        mel: 'G5:4 Bb5:4 D6:4 G6:4 | E6:4 C6:4 G5:4 E5:4 | F6:8 E6:4 C6:4 | F6:12 .:4',
        chords: 'Gm C F F',
        arp: 'bell',
        arpOct: 1,
        bass: 'walk',
        drums: ['light', 'light', 'light', 'soft'],
      }),
    },
    order: ['a', 'b', 'a', 'c', 'd'],
  },
  // 城堡：紧张 D 小调
  castle: {
    bpm: 140,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      a: part({
        mel: 'D5:2 .:1 D5:1 F5:2 D5:2 A5:4 G#5:4 | A5:2 G5:2 F5:2 E5:2 D5:8 | D5:2 .:1 D5:1 F5:2 D5:2 Bb5:4 A5:4 | G5:2 F5:2 E5:2 C#5:2 A4:8',
        chords: 'Dm Dm Bb A',
        arp: 'up8',
        arpOct: -1,
        bass: 'gallop',
        drums: 'march',
      }),
      b: part({
        mel: 'G5:4 Bb5:4 D6:6 C6:2 | C#6:4 E6:4 A5:8 | F5:2 E5:2 D5:2 F5:2 A5:2 D6:2 F6:4 | E6:2 D6:2 C#6:2 A5:2 D6:8',
        chords: 'Gm A Dm Dm',
        arp: 'up8',
        arpOct: -1,
        bass: 'gallop',
        drums: 'march',
      }),
      c: part({
        mel: 'F5:2 .:2 F5:2 G5:2 Bb5:4 D6:4 | G5:2 .:2 G5:2 A5:2 C6:4 E6:4 | C#6:4 E6:4 G6:4 E6:4 | A6:4 G6:2 F6:2 E6:4 C#6:4',
        chords: 'Bb C A A',
        arp: 'arp16',
        arpOct: -1,
        bass: 'drive',
        drums: ['march', 'march', 'drive', 'fill'],
      }),
    },
    order: ['a', 'a', 'b', 'c'],
  },
  // Boss：激烈 E 小调
  boss: {
    bpm: 160,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      a: part({
        mel: 'E5:2 E5:2 G5:2 E5:2 B5:4 A5:2 G5:2 | E5:2 E5:2 G5:2 E5:2 C6:4 B5:2 A5:2 | F#5:2 F#5:2 A5:2 F#5:2 D6:4 C6:2 A5:2 | D#6:4 B5:4 F#5:4 D#5:4',
        chords: 'Em C D B',
        arp: 'arp16',
        arpOct: -1,
        bass: 'gallop',
        drums: 'boss',
      }),
      b: part({
        mel: 'A5:2 C6:2 E6:4 D6:2 C6:2 A5:4 | B5:2 D#6:2 F#6:4 E6:2 D#6:2 B5:4 | G5:2 B5:2 E6:2 B5:2 G6:4 F#6:4 | E6:8 .:4 B5:4',
        chords: 'Am B Em Em',
        arp: 'arp16',
        arpOct: -1,
        bass: 'drive',
        drums: 'boss',
      }),
      c: part({
        mel: 'G5:2 .:2 G5:2 .:2 C6:2 .:2 E6:4 | A5:2 .:2 A5:2 .:2 D6:2 .:2 F#6:4 | F#6:2 D#6:2 B5:2 F#5:2 D#6:2 B5:2 F#5:2 D#5:2 | B4:4 D#5:4 F#5:4 B5:4',
        chords: 'C D B B',
        arp: 'up8',
        arpOct: -1,
        bass: 'gallop',
        drums: ['boss', 'boss', 'boss', 'fill'],
      }),
    },
    order: ['a', 'a', 'b', 'c'],
  },
  // 最终决战：史诗 C 小调
  final: {
    bpm: 168,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      a: part({
        mel: 'C5:4 G5:4 Eb6:6 D6:2 | C6:4 Ab5:4 Eb5:8 | D6:4 Bb5:4 F5:6 G5:2 | B5:4 D6:4 G6:8',
        chords: 'Cm Ab Bb G',
        arp: 'arp16',
        arpOct: -1,
        bass: 'drive',
        drums: 'boss',
      }),
      a2: part({
        mel: 'C5:4 G5:4 Eb6:6 D6:2 | C6:4 Eb6:4 Ab6:8 | G6:4 F6:4 C6:4 Ab5:4 | B5:4 D6:4 G5:8',
        chords: 'Cm Ab Fm G',
        arp: 'arp16',
        arpOct: -1,
        bass: 'drive',
        drums: 'boss',
      }),
      b: part({
        mel: 'Ab5:2 C6:2 F6:2 C6:2 Ab5:2 C6:2 F6:4 | B5:2 D6:2 G6:2 D6:2 B5:2 D6:2 G6:4 | Eb6:4 D6:2 C6:2 G5:4 Eb5:4 | C5:8 .:4 G4:4',
        chords: 'Fm G Cm Cm',
        arp: 'up8',
        arpOct: -1,
        bass: 'gallop',
        drums: 'drive',
      }),
      c: part({
        mel: 'C6:6 Bb5:2 Ab5:4 Eb5:4 | D6:6 C6:2 Bb5:4 F5:4 | G6:6 F6:2 Eb6:4 Bb5:4 | B5:2 C6:2 D6:2 F6:2 G6:8',
        chords: 'Ab Bb Eb G',
        arp: 'pad',
        bass: 'walk',
        drums: ['boss', 'boss', 'boss', 'fill'],
      }),
    },
    order: ['a', 'a2', 'b', 'c', 'a2'],
  },
  // 无敌星：狂热短循环
  star: {
    bpm: 180,
    duty1: 0.25,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'C6:2 C6:2 E6:2 C6:2 G6:2 E6:2 C6:2 E6:2 | F6:2 F6:2 A6:2 F6:2 C6:2 F6:2 A6:4 | E6:2 E6:2 G6:2 E6:2 C6:2 E6:2 G6:4 | D6:2 B5:2 G5:2 B5:2 D6:2 G6:2 F6:2 D6:2',
        chords: 'C F C G',
        arp: 'arp16',
        bass: 'drive',
        drums: 'drive',
      }),
      b: part({
        mel: 'A5:2 C6:2 E6:2 A6:2 G6:2 E6:2 C6:4 | F6:2 E6:2 D6:2 C6:2 A5:4 C6:4 | B5:2 D6:2 G6:2 F6:2 E6:2 D6:2 B5:4 | C6:4 E6:4 G6:4 C7:4',
        chords: 'Am F G C',
        arp: 'arp16',
        bass: 'drive',
        drums: 'drive',
      }),
      c: part({
        mel: 'A6:2 .:2 A6:2 G6:2 F6:4 C6:4 | B6:2 .:2 B6:2 A6:2 G6:4 D6:4 | G#6:2 .:2 G#6:2 F#6:2 E6:4 B5:4 | A6:4 E6:4 C6:4 A5:4',
        chords: 'F G E Am',
        arp: 'up8',
        bass: 'pump',
        drums: ['drive', 'drive', 'drive', 'fill'],
      }),
    },
    order: ['a', 'b', 'a', 'c'],
  },
  // 卡牌选择：平静思考
  card: {
    bpm: 100,
    duty1: 0.25,
    duty2: 0.125,
    parts: {
      a: part({
        mel: 'E5:6 D5:2 C5:4 A4:4 | F5:6 E5:2 C5:8 | G5:6 E5:2 C5:4 E5:4 | D5:12 .:4',
        chords: 'Am F C G',
        arp: 'pad',
        bass: 'half',
        drums: 'soft',
      }),
      b: part({
        mel: 'A5:6 G5:2 F5:4 C5:4 | B5:6 A5:2 G5:4 D5:4 | G5:4 E5:4 B4:8 | C5:4 E5:4 A5:8',
        chords: 'F G Em Am',
        arp: 'up8',
        arpOct: -1,
        bass: 'half',
        drums: 'soft',
      }),
      c: part({
        mel: 'F5:4 A5:4 D6:6 C6:2 | B5:4 G5:4 D5:8 | E5:4 G5:4 C6:8 | G5:8 E5:8',
        chords: 'Dm G C C',
        arp: 'pad',
        bass: 'walk',
        drums: 'soft',
      }),
    },
    order: ['a', 'b', 'a', 'c'],
  },
  // 结局：凯旋抒情
  ending: {
    bpm: 110,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      a: part({
        mel: 'E5:4 G5:4 C6:6 B5:2 | A5:4 E5:4 C6:8 | A5:4 F5:4 C6:4 A5:4 | B5:4 D6:4 G5:8',
        chords: 'C Am F G',
        arp: 'pad',
        bass: 'walk',
        drums: 'soft',
      }),
      a2: part({
        mel: 'E5:4 G5:4 C6:6 D6:2 | E6:4 C6:4 A5:8 | F6:4 E6:4 D6:4 C6:4 | D6:6 B5:2 C6:8',
        chords: 'C Am F G+C',
        arp: 'up8',
        bass: 'walk',
        drums: 'shuffle',
      }),
      b: part({
        mel: 'A5:6 C6:2 F6:8 | G6:6 F6:2 D6:8 | E6:6 D6:2 B5:8 | C6:6 B5:2 A5:8',
        chords: 'F G Em Am',
        arp: 'up8',
        bass: 'pump',
        drums: 'rock',
      }),
      c: part({
        mel: 'F6:4 E6:4 D6:4 A5:4 | B5:4 D6:4 G6:8 | E6:4 G6:4 C7:8 | C7:12 .:4',
        chords: 'Dm G C C',
        arp: 'arp16',
        bass: 'pump',
        drums: ['rock', 'rock', 'rock', 'fill'],
      }),
    },
    order: ['a', 'a2', 'b', 'a2', 'c'],
  },
  // —— 以下为单次播放的短乐句 ——
  clear: {
    bpm: 140,
    loop: false,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      f: raw({
        sq1: 'C5:2 E5:2 G5:2 C6:2 E6:2 G6:2 E6:4 | A5:2 B5:2 D6:2 C7:8 .:2',
        sq2: 'E4:2 G4:2 C5:2 E5:2 G5:2 C6:2 G5:4 | F5:2 G5:2 B5:2 E6:8 .:2',
        tri: 'C3:8 G3:8 | F3:4 G3:4 C3:6 .:2',
        noi: 'k . h . s . h . k . h . s . k k s . s . s s s s o . . . . . . .',
      }),
    },
    order: ['f'],
  },
  bossClear: {
    bpm: 130,
    loop: false,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      f: raw({
        sq1: 'G5:2 G5:2 G5:2 E5:2 C6:4 G5:4 | A5:2 A5:2 A5:2 F5:2 D6:4 A5:4 | B5:2 C6:2 D6:2 E6:2 C7:8',
        sq2: 'E5:2 E5:2 E5:2 C5:2 E5:4 E5:4 | F5:2 F5:2 F5:2 D5:2 F5:4 F5:4 | G5:2 A5:2 B5:2 C6:2 G6:8',
        tri: 'C3:4 G2:4 C3:4 G2:4 | F2:4 C3:4 F2:4 C3:4 | G2:4 G2:4 C3:8',
        noi: 'k . h . s . h . k . h . s . h . k . h . s . h . k . h . s . s s k . s . k . s . o . . . . . . .',
      }),
    },
    order: ['f'],
  },
  death: {
    bpm: 120,
    loop: false,
    duty1: 0.5,
    duty2: 0.25,
    parts: {
      f: raw({
        sq1: 'B5:2 F6:2 .:2 F6:1 F6:1 E6:2 D6:2 C6:4',
        sq2: 'G5:2 D6:2 .:2 D6:1 D6:1 C6:2 B5:2 G5:4',
        tri: 'G3:4 .:4 G2:4 C2:4',
        noi: 'k . . . . . . . s . s . k . . .',
      }),
    },
    order: ['f'],
  },
  gameover: {
    bpm: 90,
    loop: false,
    duty1: 0.25,
    duty2: 0.25,
    parts: {
      f: raw({
        sq1: 'C5:4 G4:4 E4:4 A4:2 B4:2 A4:2 Ab4:2 G4:4',
        sq2: 'E4:4 E4:4 C4:4 F4:2 G4:2 F4:2 Eb4:2 E4:4',
        tri: 'C3:12 F2:8 C2:4',
        noi: '. . . . . . . . . . . . . . . . . . . . . . . .',
      }),
    },
    order: ['f'],
  },
};

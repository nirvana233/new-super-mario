export type Theme = 'grass' | 'cave' | 'sky' | 'snow' | 'castle';
export type PowerKind = 'fire' | 'ice' | 'propeller';
export type BossKind = 'goombaKing' | 'hammerKing' | 'lakituKing' | 'iceKoopaKing' | 'bowser';
export type SongId =
  | 'title' | 'map' | 'grass' | 'cave' | 'sky' | 'snow' | 'castle'
  | 'boss' | 'final' | 'star' | 'card' | 'ending'
  | 'clear' | 'bossClear' | 'death' | 'gameover';

export interface LevelDef {
  id: string;
  name: string;
  theme: Theme;
  map: string[];
  par: number;
  power?: PowerKind;
  music?: SongId;
  boss?: BossKind;
  hints?: string[];
}

export interface WorldDef {
  id: number;
  name: string;
  theme: Theme;
  levels: string[];
}

export interface ChunkDef {
  id: string;
  diff: 1 | 2 | 3 | 4 | 5;
  themes?: Theme[];
  map: string[];
}

export interface SongPart {
  sq1?: string;
  sq2?: string;
  tri?: string;
  noi?: string;
}

export interface Song {
  bpm: number;
  steps?: number;
  loop?: boolean;
  duty1?: number;
  duty2?: number;
  vol?: { sq1?: number; sq2?: number; tri?: number; noi?: number };
  parts: Record<string, SongPart>;
  order: string[];
}

export const LEGEND: Record<string, string> = {
  '.': 'empty',
  ' ': 'empty',
  '#': 'ground (theme look, solid)',
  '=': 'hard block (solid, unbreakable)',
  'B': 'brick (big player head-bump / dash / ground-pound / shell breaks it)',
  '?': 'question block -> 1 coin',
  'M': 'question block -> mushroom if small, otherwise level.power (default fire)',
  'F': 'question block -> fire flower',
  'I': 'question block -> ice flower',
  'P': 'question block -> propeller mushroom',
  'S': 'question block -> super star (invincible 10s)',
  '$': 'brick containing up to 8 coins',
  'H': 'hidden block -> 1 coin (invisible until hit from below)',
  'U': 'hidden block -> power-up like M (invisible until hit from below)',
  'X': 'cracked dash block (solid; only dash / ground-pound / shell breaks it)',
  '[': 'pipe top-left (solid)',
  ']': 'pipe top-right (solid)',
  '(': 'pipe body-left (solid)',
  ')': 'pipe body-right (solid)',
  '-': 'semi-solid one-way platform (stand on top, jump through from below)',
  '^': 'spikes (solid, touching hurts)',
  '~': 'lava (instant death)',
  '%': 'ice block (solid, slippery)',
  '!': 'ON/OFF switch block (hit from below or ground-pound toggles)',
  'R': 'red switch block (solid while ON; ON at level start)',
  'L': 'blue switch block (solid while OFF)',
  'C': 'bullet cannon (solid tile, fires bullets toward player)',
  'o': 'coin',
  '*': 'star coin (exactly 3 per campaign level)',
  'D': 'dash crystal (refills air dash, respawns)',
  'T': 'spring (stand on it / land on it to launch high)',
  '@': 'player start (player stands in this tile, ground must be directly below)',
  'G': 'goal flagpole base (on ground; >=9 empty tiles above; >=10 flat ground tiles to the right; castle drawn automatically)',
  'K': 'checkpoint flag (on ground)',
  'A': 'boss arena gate column (boss levels; when the player passes it the gate closes)',
  'Z': 'boss spawn (boss levels; on ground inside arena)',
  'i': 'hint trigger (invisible; shows level.hints[n] in left-to-right order)',
  '|': 'area separator column (fill the entire column; invisible solid wall the camera never crosses)',
  '1': 'warp pipe id (placed directly above a pipe top-left "["; two pipes with same digit are linked; digits 1-9)',
  'g': 'goomba (walks, falls off ledges)',
  'k': 'koopa (walks, turns at ledges; stomp -> kickable shell)',
  'f': 'para-koopa (hops; stomp -> koopa)',
  's': 'spiny (cannot be stomped)',
  'p': 'piranha plant (directly above a pipe top-left "[")',
  'h': 'hammer bro (hops in place, throws hammers)',
  't': 'thwomp (2x2 area, this is the top-left; drops when player is below)',
  'e': 'firebar clockwise (tile becomes a hard block, 6 fireballs rotate around it)',
  'E': 'firebar counter-clockwise',
  'y': 'boo ghost (approaches when you look away)',
  'm': 'horizontal moving platform (3 tiles wide, left edge here, travels 5 tiles to the right and back)',
  'v': 'vertical moving platform (3 tiles wide, left edge here, travels 5 tiles up and back)',
  '_': 'falling donut block (1 tile, falls shortly after being stood on, respawns)',
};

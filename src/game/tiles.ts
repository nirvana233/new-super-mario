export const T = {
  EMPTY: 0, GROUND: 1, HARD: 2, BRICK: 3, QCOIN: 4, QPOWER: 5, QFIRE: 6, QICE: 7, QPROP: 8, QSTAR: 9,
  MULTICOIN: 10, HIDDEN_COIN: 11, HIDDEN_POWER: 12, DASH: 13, PIPE_TL: 14, PIPE_TR: 15, PIPE_BL: 16, PIPE_BR: 17,
  SEMI: 18, SPIKES: 19, LAVA: 20, ICE: 21, SWITCH: 22, RED: 23, BLUE: 24, CANNON: 25, USED: 26, COIN: 27,
  WALL: 28, GATE: 29,
} as const;

export const CHAR_TILE: Record<string, number> = {
  '#': T.GROUND, '=': T.HARD, B: T.BRICK, '?': T.QCOIN, M: T.QPOWER, F: T.QFIRE, I: T.QICE, P: T.QPROP, S: T.QSTAR,
  $: T.MULTICOIN, H: T.HIDDEN_COIN, U: T.HIDDEN_POWER, X: T.DASH, '[': T.PIPE_TL, ']': T.PIPE_TR, '(': T.PIPE_BL,
  ')': T.PIPE_BR, '-': T.SEMI, '^': T.SPIKES, '~': T.LAVA, '%': T.ICE, '!': T.SWITCH, R: T.RED, L: T.BLUE,
  C: T.CANNON, o: T.COIN, '|': T.WALL, e: T.USED, E: T.USED,
};

const N = 32;
export const SOLID = new Uint8Array(N);
export const BUMPABLE = new Uint8Array(N);
for (const t of [T.GROUND, T.HARD, T.BRICK, T.QCOIN, T.QPOWER, T.QFIRE, T.QICE, T.QPROP, T.QSTAR, T.MULTICOIN, T.DASH,
  T.PIPE_TL, T.PIPE_TR, T.PIPE_BL, T.PIPE_BR, T.SPIKES, T.ICE, T.SWITCH, T.CANNON, T.USED, T.WALL, T.GATE]) SOLID[t] = 1;
for (const t of [T.BRICK, T.QCOIN, T.QPOWER, T.QFIRE, T.QICE, T.QPROP, T.QSTAR, T.MULTICOIN, T.HIDDEN_COIN, T.HIDDEN_POWER, T.SWITCH]) BUMPABLE[t] = 1;

export function isQBlock(t: number) {
  return t === T.QCOIN || t === T.QPOWER || t === T.QFIRE || t === T.QICE || t === T.QPROP || t === T.QSTAR;
}

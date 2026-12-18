// Tile codes for the cellular simulation. Logic only: no rendering here.

export const T = {
  EMPTY: 0,
  DIRT: 1,
  BOULDER: 2,
  DIAMOND: 3,
  WALL: 4, // brick wall: destroyed by explosions
  EXIT: 5,
  FIREFLY: 6,
  BUTTERFLY: 7,
  AMOEBA: 8,
  MAGIC: 9, // enchanted (magic) wall
  EXPLOSION: 10,
  BOULDER_FALL: 11,
  DIAMOND_FALL: 12,
  STEEL: 13, // indestructible wall
} as const;

export type Tile = (typeof T)[keyof typeof T];

export const DIR = { UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 } as const;
export type Dir = (typeof DIR)[keyof typeof DIR];

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export function isBoulder(t: number): boolean {
  return t === T.BOULDER || t === T.BOULDER_FALL;
}
export function isDiamond(t: number): boolean {
  return t === T.DIAMOND || t === T.DIAMOND_FALL;
}
export function isEnemy(t: number): boolean {
  return t === T.FIREFLY || t === T.BUTTERFLY;
}
/** Tiles a falling boulder or diamond cannot pass through. */
export function isSolid(t: number): boolean {
  return (
    t === T.DIRT ||
    t === T.WALL ||
    t === T.STEEL ||
    t === T.EXIT ||
    t === T.MAGIC ||
    t === T.BOULDER ||
    t === T.BOULDER_FALL ||
    t === T.DIAMOND ||
    t === T.DIAMOND_FALL ||
    t === T.AMOEBA ||
    t === T.EXPLOSION ||
    isEnemy(t)
  );
}

export const CHAR_TO_TILE: Record<string, number> = {
  ' ': T.EMPTY,
  '.': T.DIRT,
  O: T.BOULDER,
  '*': T.DIAMOND,
  '#': T.WALL,
  X: T.STEEL,
  E: T.EXIT,
  F: T.FIREFLY,
  B: T.BUTTERFLY,
  A: T.AMOEBA,
  '%': T.MAGIC,
  P: T.EMPTY,
};

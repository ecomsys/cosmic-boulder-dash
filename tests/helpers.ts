import { T, W, H, createSim, stepSim, type GameState, type LevelDef, type Dir } from '../src/game/simulation';
import { CHAR_TO_TILE } from '../src/game/tiles';

/** Build a custom test cave: 38x20 interior of dirt (".") with steel border added by the sim. */
export function makeCave(rows: string[], extra: Partial<LevelDef> = {}): LevelDef {
  const full: string[] = [];
  for (let y = 0; y < H - 2; y++) {
    const r = (rows[y] ?? '').padEnd(W - 2, '.').slice(0, W - 2);
    full.push(r);
  }
  return {
    id: 'T',
    letter: 'T',
    nameRu: 'Тест',
    nameEn: 'Test',
    rows: full,
    required: [1, 1, 1, 1, 1],
    time: [100, 100, 100, 100, 100],
    diamondValue: 10,
    seed: 12345,
    ...extra,
  };
}

/** A 38x20 dirt cave from a list of [x, y, char] placements plus P and E. */
export function caveWith(items: Array<[number, number, string]>, extra: Partial<LevelDef> = {}): LevelDef {
  const g: string[][] = Array.from({ length: H - 2 }, () => Array.from({ length: W - 2 }, () => '.'));
  const put = (x: number, y: number, ch: string): void => {
    if (x >= 0 && x < W - 2 && y >= 0 && y < H - 2) g[y][x] = ch;
  };
  put(1, 1, 'P');
  put(W - 4, H - 4, 'E');
  for (const [x, y, ch] of items) put(x, y, ch);
  return makeCave(g.map((r) => r.join('')), extra);
}

export function place(st: GameState, x: number, y: number, tile: number): void {
  // interior coordinates (0..37, 0..19) -> grid coordinates (+1 border)
  st.grid[(y + 1) * W + (x + 1)] = tile;
}

export function tileAt(st: GameState, x: number, y: number): number {
  return st.grid[(y + 1) * W + (x + 1)];
}

export function setPlayer(st: GameState, x: number, y: number): void {
  st.px = x + 1;
  st.py = y + 1;
}

export function ticks(st: GameState, dir: Dir | null, n: number): void {
  for (let i = 0; i < n; i++) stepSim(st, dir);
}

export { T, W, H, createSim, stepSim, CHAR_TO_TILE };
export type { GameState, LevelDef, Dir };

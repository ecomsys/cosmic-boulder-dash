import { describe, it, expect } from 'vitest';
import {
  T,
  W,
  H as _H,
  createSim,
  stepSim,
  serializeSim,
  deserializeSim,
  drainEvents,
  difficultyInfo,
  AMOEBA_LIMIT,
  EXPL_TTL,
  MAGIC_TICKS,
  TICK_MS,
  DIFFICULTY_TICK_MS,
  tickMsForDifficulty,
  DIR,
  type Dir,
} from '../src/game/simulation';
import { LEVELS } from '../src/data/caves';
import { caveWith, makeCave, place, tileAt, setPlayer } from './helpers';

/** Empty 38x20 cave (all space) with P at (1,1) and E at (34,16). */
function emptyCave(items: Array<[number, number, string]> = [], extra = {}) {
  const base: Array<[number, number, string]> = [[1, 1, 'P'], [34, 16, 'E']];
  const g: string[][] = Array.from({ length: 20 }, () => Array.from({ length: 38 }, () => ' '));
  for (const [x, y, ch] of [...base, ...items]) {
    if (x >= 0 && x < 38 && y >= 0 && y < 20) g[y][x] = ch;
  }
  return makeCave(g.map((r) => r.join('')), extra);
}

describe('fixed-step constants and setup', () => {
  it('uses a 100 ms logic tick independent of rendering', () => {
    expect(TICK_MS).toBe(100);
  });
  it('creates the simulation with the steel border, Rockford, exit and required crystals', () => {
    const st = createSim(LEVELS[0], 1);
    expect(st.grid[0]).toBe(T.STEEL);
    expect(st.grid[W - 1]).toBe(T.STEEL);
    expect(st.grid[(W * 21)]).toBe(T.STEEL); // bottom row first cell
    const lvl = LEVELS[0];
    const prow = lvl.rows.findIndex((r) => r.includes('P'));
    expect(st.px).toBe(lvl.rows[prow].indexOf('P') + 1);
    expect(st.py).toBe(prow + 1);
    expect(st.required).toBe(lvl.required[0]);
    expect(st.ticksLeft).toBe(lvl.time[0] * 10);
    expect(st.status).toBe('playing');
    // every level has one exit tile
    for (const l of LEVELS) {
      const s = createSim(l, 1);
      let exits = 0;
      for (let i = 0; i < W * 22; i++) if (s.grid[i] === T.EXIT) exits++;
      expect(exits, `exit count in ${l.id}`).toBe(1);
    }
  });
});

describe('Rockford movement and digging', () => {
  it('moves in four directions only and digs dirt', () => {
    const st = createSim(emptyCave([[2, 1, '.'], [1, 2, '.'], [1, 0, '.'], [0, 1, '.']]), 1);
    const start = [st.px, st.py];
    stepSim(st, DIR.RIGHT);
    expect([st.px, st.py]).toEqual([start[0] + 1, start[1]]);
    expect(st.grid[st.py * W + st.px]).toBe(T.EMPTY);
    stepSim(st, DIR.LEFT);
    stepSim(st, DIR.DOWN);
    stepSim(st, DIR.UP);
    expect([st.px, st.py]).toEqual(start);
  });

  it('does not move through walls, steel, boulders or diamond', () => {
    const st = createSim(emptyCave([[2, 1, '#'], [0, 1, 'X'], [1, 2, 'O'], [1, 3, 'X'], [1, 0, 'X'], [0, 2, 'X'], [2, 2, 'X']]), 1);
    const [sx, sy] = [st.px, st.py];
    stepSim(st, DIR.RIGHT);
    expect([st.px, st.py]).toEqual([sx, sy]);
    stepSim(st, DIR.LEFT);
    expect([st.px, st.py]).toEqual([sx, sy]);
    stepSim(st, DIR.UP);
    expect([st.px, st.py]).toEqual([sx, sy]);
    stepSim(st, DIR.DOWN);
    expect([st.px, st.py]).toEqual([sx, sy]);
  });

  it('collects a diamond, scores its value, and opens the exit when enough are collected', () => {
    const lvl = emptyCave([[2, 1, '*'], [2, 2, 'X'], [3, 1, '*'], [3, 2, 'X']], { required: [2, 2, 2, 2, 2], diamondValue: 25 });
    const st = createSim(lvl, 1);
    stepSim(st, DIR.RIGHT);
    expect(st.collected).toBe(1);
    expect(st.score).toBe(25);
    expect(st.exitOpen).toBe(false);
    stepSim(st, DIR.RIGHT);
    expect(st.collected).toBe(2);
    expect(st.score).toBe(50);
    expect(st.exitOpen).toBe(true);
  });

  it('cannot enter a closed exit and wins when entering an open exit, adding the time bonus', () => {
    const lvl = emptyCave([[2, 1, '*']], { required: [1, 1, 1, 1, 1], time: [100, 100, 100, 100, 100], diamondValue: 10 });
    const st = createSim(lvl, 3); // difficulty 3 → bonus 3 per remaining second
    place(st, 3, 1, T.EXIT);
    setPlayer(st, 2, 1);
    st.exitOpen = false;
    stepSim(st, DIR.RIGHT);
    expect(st.status).toBe('playing');
    expect(st.px).toBe(3); // interior (2,1) → grid x=3
    st.exitOpen = true;
    const before = st.score;
    const expectedBonus = Math.floor((st.ticksLeft - 1) / 10) * 3;
    stepSim(st, DIR.RIGHT);
    expect(st.status).toBe('won');
    expect(st.score).toBe(before + expectedBonus);
  });

  it('kills Rockford on contact with a firefly or butterfly', () => {
    const st = createSim(emptyCave([[3, 1, 'F']]), 1);
    stepSim(st, DIR.RIGHT);
    expect(st.px).toBe(3); // grid x = interior x + 1 (steel border)
    stepSim(st, DIR.RIGHT);
    expect(st.status).toBe('dead');
    expect(st.deathReason).toBe('firefly');
    const st2 = createSim(emptyCave([[3, 1, 'B']]), 1);
    stepSim(st2, DIR.RIGHT);
    stepSim(st2, DIR.RIGHT);
    expect(st2.status).toBe('dead');
    expect(st2.deathReason).toBe('butterfly');
  });

  it('lets Rockford pass through amoeba (original manual: touching it is harmless)', () => {
    const st = createSim(emptyCave([[2, 1, 'A']], { required: [1, 1, 1, 1, 1] }), 1);
    stepSim(st, DIR.RIGHT);
    expect(st.status).toBe('playing');
    expect(st.px).toBe(3);
    expect(tileAt(st, 2, 1)).toBe(T.AMOEBA);
  });
});

describe('boulder and diamond gravity', () => {
  it('a boulder is held on Rockford\'s head while he stands under it and falls when he leaves', () => {
    const st = createSim(emptyCave([[2, 0, 'O'], [2, 1, '.'], [2, 2, '.']]), 1);
    stepSim(st, DIR.RIGHT); // player moves to (2,1), the dirt under the boulder
    expect(tileAt(st, 2, 0)).toBe(T.BOULDER);
    expect(tileAt(st, 2, 1)).toBe(T.EMPTY);
    stepSim(st, DIR.RIGHT); // player leaves to (3,1): boulder should start falling the same tick
    expect(tileAt(st, 2, 0)).toBe(T.EMPTY);
    expect(tileAt(st, 2, 1)).toBe(T.BOULDER_FALL);
  });

  it('a boulder falls one cell per tick and lands as a stable boulder', () => {
    const st = createSim(emptyCave([[5, 1, 'O']]), 1);
    // support under it: put steel at (5,4)
    place(st, 5, 4, T.STEEL);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    stepSim(st, null);
    expect(tileAt(st, 5, 2)).toBe(T.BOULDER_FALL);
    stepSim(st, null);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER_FALL);
    stepSim(st, null);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER);
    // next tick it may roll off the single steel cell, which is covered by the rolling tests
  });

  it('a falling boulder kills Rockford', () => {
    const st = createSim(emptyCave([[5, 0, 'O']]), 1);
    setPlayer(st, 5, 3);
    stepSim(st, null); // boulder falls to y=1
    stepSim(st, null); // boulder falls to y=2
    expect(st.status).toBe('playing');
    stepSim(st, null); // boulder falls onto Rockford at y=3
    expect(st.status).toBe('dead');
    expect(st.deathReason).toBe('boulder');
  });

  it('a stable boulder rolls left off a rounded support (brick wall) when the side and diagonal are free', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '#'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 4, 1)).toBe(T.BOULDER_FALL);
  });

  it('rolls right when the left side is blocked', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '#'], [4, 1, 'X'], [6, 1, ' '], [6, 2, ' ']]), 1);
    stepSim(st, null);
    expect(tileAt(st, 6, 1)).toBe(T.BOULDER_FALL);
  });

  it('does not roll when the diagonal cell below is blocked', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '#'], [4, 1, ' '], [4, 2, 'X'], [6, 1, ' '], [6, 2, 'X']]), 1);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
  });

  it('stays stable on non-rounded surfaces (dirt, steel, magic wall) even at an edge', () => {
    for (const support of ['X', '%', '.']) {
      const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, support], [4, 2, ' '], [4, 1, ' ']]), 1);
      stepSim(st, null);
      expect(tileAt(st, 5, 1), `support ${support}`).toBe(T.BOULDER);
      expect(tileAt(st, 4, 1), `support ${support}`).toBe(T.EMPTY);
    }
  });

  it('rolls off another stationary boulder and off a diamond', () => {
    const onBoulder = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'O'], [5, 3, 'X'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(onBoulder, null);
    expect(tileAt(onBoulder, 4, 1)).toBe(T.BOULDER_FALL);
    const onDiamond = createSim(emptyCave([[5, 1, 'O'], [5, 2, '*'], [5, 3, 'X'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(onDiamond, null);
    expect(tileAt(onDiamond, 4, 1)).toBe(T.BOULDER_FALL);
  });

  it('a falling boulder that lands on a rounded support rolls off in the same tick', () => {
    const st = createSim(emptyCave([[5, 0, 'O'], [5, 2, '#'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(st, null); // falls to (5,1) as a falling boulder
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER_FALL);
    stepSim(st, null); // hits the brick wall and rolls left at once
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 4, 1)).toBe(T.BOULDER_FALL);
  });

  it('diamonds follow the same rules: they fall, stay on steel and roll off rounded supports', () => {
    const onSteel = createSim(emptyCave([[5, 0, '*'], [4, 2, ' '], [4, 1, ' ']]), 1);
    place(onSteel, 5, 2, T.STEEL);
    stepSim(onSteel, null);
    expect(tileAt(onSteel, 5, 1)).toBe(T.DIAMOND_FALL);
    stepSim(onSteel, null);
    expect(tileAt(onSteel, 5, 1)).toBe(T.DIAMOND); // landed on steel, sides are free but it stays
    stepSim(onSteel, null);
    expect(tileAt(onSteel, 5, 1)).toBe(T.DIAMOND);

    const onWall = createSim(emptyCave([[5, 1, '*'], [5, 2, '#'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(onWall, null);
    expect(tileAt(onWall, 4, 1)).toBe(T.DIAMOND_FALL);

    const onDiamond = createSim(emptyCave([[5, 1, '*'], [5, 2, '*'], [5, 3, 'X'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(onDiamond, null);
    expect(tileAt(onDiamond, 4, 1)).toBe(T.DIAMOND_FALL);
  });

  it('a diamond rolls off a boulder, and a falling diamond rolls off a rounded support in the same tick', () => {
    const onBoulder = createSim(emptyCave([[5, 1, '*'], [5, 2, 'O'], [5, 3, 'X'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(onBoulder, null);
    expect(tileAt(onBoulder, 4, 1)).toBe(T.DIAMOND_FALL);

    const falling = createSim(emptyCave([[5, 0, '*'], [5, 2, '#'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(falling, null);
    expect(tileAt(falling, 5, 1)).toBe(T.DIAMOND_FALL);
    stepSim(falling, null);
    expect(tileAt(falling, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(falling, 4, 1)).toBe(T.DIAMOND_FALL);
  });

  it('two falling boulders do not merge: the upper one stops on the lower one and follows next tick', () => {
    const st = createSim(emptyCave([[5, 0, 'O'], [5, 1, 'O']]), 1);
    place(st, 5, 0, T.BOULDER_FALL);
    place(st, 5, 1, T.BOULDER_FALL);
    stepSim(st, null);
    expect(tileAt(st, 5, 0)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 5, 2)).toBe(T.BOULDER_FALL);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER_FALL);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER_FALL);
  });

  it('a mixed stack of boulders and diamonds falls layer by layer', () => {
    const walls: Array<[number, number, string]> = [];
    for (let y = 1; y <= 4; y++) { walls.push([4, y, 'X'], [6, y, 'X']); }
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '*'], [5, 3, 'O'], [5, 4, 'X'], ...walls]), 1);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 2)).toBe(T.DIAMOND);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER);
    place(st, 5, 4, T.EMPTY);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 2)).toBe(T.DIAMOND);
    expect(tileAt(st, 5, 3)).toBe(T.EMPTY);
    expect(tileAt(st, 5, 4)).toBe(T.BOULDER_FALL);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 3)).toBe(T.DIAMOND_FALL);
    expect(tileAt(st, 5, 5)).toBe(T.BOULDER_FALL);
  });

  it('a stack falls layer by layer (top-down scan), and an upper object loses balance when its support leaves', () => {
    const walls: Array<[number, number, string]> = [];
    for (let y = 1; y <= 4; y++) { walls.push([4, y, 'X'], [6, y, 'X']); }
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'O'], [5, 3, 'O'], [5, 4, 'X'], ...walls]), 1);
    stepSim(st, null); // stable stack
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 2)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER);
    place(st, 5, 4, T.EMPTY);
    stepSim(st, null); // only the bottom boulder starts falling
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 2)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 3)).toBe(T.EMPTY);
    expect(tileAt(st, 5, 4)).toBe(T.BOULDER_FALL);
    stepSim(st, null); // the middle one follows
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER_FALL);
    expect(tileAt(st, 5, 5)).toBe(T.BOULDER_FALL);

    // upper boulder cannot roll (steel sides) and falls when the lower boulder rolls away
    const lose = createSim(emptyCave([
      [5, 1, 'O'], [5, 2, 'O'], [5, 3, '#'],
      [4, 1, 'X'], [6, 1, 'X'], [4, 2, ' '], [4, 3, ' '],
    ]), 1);
    stepSim(lose, null);
    expect(tileAt(lose, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(lose, 4, 2)).toBe(T.BOULDER_FALL);
    expect(tileAt(lose, 5, 2)).toBe(T.EMPTY);
    stepSim(lose, null);
    expect(tileAt(lose, 5, 2)).toBe(T.BOULDER_FALL);
  });
});

describe('enemies, explosions and chain reactions', () => {
  it('butterflies prefer right turns and fireflies prefer left turns', () => {
    const bf = createSim(emptyCave([[10, 5, 'B']]), 1);
    stepSim(bf, null); // tick 1: enemies do not move on odd ticks
    expect(tileAt(bf, 10, 5)).toBe(T.BUTTERFLY);
    stepSim(bf, null); // tick 2: right turn from RIGHT faces DOWN
    expect(tileAt(bf, 10, 6)).toBe(T.BUTTERFLY);
    expect(bf.dirs[(6 + 1) * W + (10 + 1)]).toBe(DIR.DOWN);

    const ff = createSim(emptyCave([[10, 5, 'F']]), 1);
    stepSim(ff, null);
    expect(tileAt(ff, 10, 5)).toBe(T.FIREFLY);
    stepSim(ff, null); // tick 2: left turn from LEFT faces DOWN
    expect(tileAt(ff, 10, 6)).toBe(T.FIREFLY);
    expect(ff.dirs[(6 + 1) * W + (10 + 1)]).toBe(DIR.DOWN);
  });

  it('enemies move only through empty space and never dig or enter dirt', () => {
    const items: Array<[number, number, string]> = [
      [10, 5, 'F'],
      [10, 6, '.'], [9, 5, '.'], [10, 4, '.'], [11, 5, '.'],
    ];
    const st = createSim(emptyCave(items), 1);
    for (let i = 0; i < 12; i++) stepSim(st, null);
    expect(tileAt(st, 10, 5)).toBe(T.FIREFLY);
    expect(tileAt(st, 10, 6)).toBe(T.DIRT);
    expect(tileAt(st, 9, 5)).toBe(T.DIRT);
    expect(tileAt(st, 10, 4)).toBe(T.DIRT);
    expect(tileAt(st, 11, 5)).toBe(T.DIRT);
    expect(st.moves.filter((m) => m.kind === 'firefly')).toEqual([]);

    // With an empty cell to the right the enemy moves there, but the dirt
    // below and beside the empty cell stays intact.
    const cor = createSim(emptyCave([[10, 5, 'B'], [11, 5, ' '], [10, 6, '.'], [11, 6, '.']]), 1);
    stepSim(cor, null);
    stepSim(cor, null);
    expect(tileAt(cor, 11, 5)).toBe(T.BUTTERFLY);
    expect(tileAt(cor, 10, 6)).toBe(T.DIRT);
    expect(tileAt(cor, 11, 6)).toBe(T.DIRT);
  });

  it('enemy turns in place when the preferred turn and forward are blocked', () => {
    // Firefly at (10,5) facing LEFT; down/left are steel, right is empty.
    const ff = createSim(emptyCave([[10, 5, 'F'], [10, 6, 'X'], [9, 5, 'X'], [10, 4, 'X']]), 1);
    stepSim(ff, null); // tick 1
    stepSim(ff, null); // tick 2: turn right from LEFT -> UP, stay
    expect(tileAt(ff, 10, 5)).toBe(T.FIREFLY);
    expect(ff.dirs[(5 + 1) * W + (10 + 1)]).toBe(DIR.UP);
    stepSim(ff, null); // tick 3
    stepSim(ff, null); // tick 4: turn right from UP -> RIGHT, stay
    expect(tileAt(ff, 10, 5)).toBe(T.FIREFLY);
    expect(ff.dirs[(5 + 1) * W + (10 + 1)]).toBe(DIR.RIGHT);
    stepSim(ff, null); // tick 5
    stepSim(ff, null); // tick 6: row 4: preferred UP blocked, forward RIGHT is empty -> move
    expect(tileAt(ff, 11, 5)).toBe(T.FIREFLY);

    // Butterfly mirror: facing RIGHT; down/right/up are steel, left is empty.
    const bf = createSim(emptyCave([[10, 5, 'B'], [10, 6, 'X'], [11, 5, 'X'], [10, 4, 'X']]), 1);
    stepSim(bf, null);
    stepSim(bf, null); // tick 2: right turn from RIGHT -> DOWN blocked, forward RIGHT blocked -> left turn UP, stay
    expect(tileAt(bf, 10, 5)).toBe(T.BUTTERFLY);
    expect(bf.dirs[(5 + 1) * W + (10 + 1)]).toBe(DIR.UP);
    stepSim(bf, null);
    stepSim(bf, null); // tick 4: forward UP blocked -> turn left LEFT, stay
    expect(bf.dirs[(5 + 1) * W + (10 + 1)]).toBe(DIR.LEFT);
    stepSim(bf, null);
    stepSim(bf, null); // tick 6: forward LEFT is empty -> move there
    expect(tileAt(bf, 9, 5)).toBe(T.BUTTERFLY);
  });

  it('boulders, diamonds and other enemies are obstacles, not triggers', () => {
    const st = createSim(emptyCave([
      [10, 5, 'F'],
      [10, 6, 'O'], // preferred turn (down) blocked by boulder
      [9, 5, '*'], // forward blocked by diamond
      [10, 7, 'X'], [9, 6, 'X'],
      [10, 4, 'X'], [11, 5, 'X'],
    ]), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 10, 5)).toBe(T.FIREFLY);
    expect(tileAt(st, 10, 6)).toBe(T.BOULDER);
    expect(tileAt(st, 9, 5)).toBe(T.DIAMOND);
    for (let i = 0; i < 8; i++) stepSim(st, null);
    // the firefly is still alive and has not exploded; the rock and diamond remain
    expect(tileAt(st, 10, 6) === T.BOULDER || tileAt(st, 10, 5) === T.FIREFLY).toBe(true);
    let fireflies = 0;
    for (let i = 0; i < W * 22; i++) if (st.grid[i] === T.FIREFLY) fireflies++;
    expect(fireflies).toBe(1);
  });

  it('a butterfly explosion destroys boulders, brick and the exit, but not steel, and leaves diamonds', () => {
    const items: Array<[number, number, string]> = [
      [10, 5, 'B'], [11, 5, 'A'], // touching amoeba triggers the explosion
      [11, 6, 'O'], [10, 4, '#'], [11, 4, '*'], [9, 4, 'E'],
      [8, 7, 'X'], [9, 7, 'X'], [10, 7, 'X'], [11, 7, 'X'], [12, 7, 'X'],
      [8, 3, 'X'], [9, 3, 'X'], [10, 3, 'X'], [11, 3, 'X'], [12, 3, 'X'],
      // steel sides keep the new diamonds from rolling off each other
      [8, 4, 'X'], [8, 5, 'X'], [8, 6, 'X'],
      [12, 4, 'X'], [12, 5, 'X'], [12, 6, 'X'],
    ];
    const st = createSim(emptyCave(items), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(st.status).toBe('playing');
    expect(tileAt(st, 10, 5)).toBe(T.EXPLOSION);
    expect(tileAt(st, 11, 5)).toBe(T.EXPLOSION);
    expect(tileAt(st, 9, 6)).toBe(T.EXPLOSION);
    for (let i = 0; i < EXPL_TTL + 1; i++) stepSim(st, null);
    // the whole 3x3 area turned into diamonds and stays there
    expect(tileAt(st, 10, 5)).toBe(T.DIAMOND);
    expect(tileAt(st, 11, 5)).toBe(T.DIAMOND);
    expect(tileAt(st, 9, 6)).toBe(T.DIAMOND);
    expect(tileAt(st, 9, 4)).toBe(T.DIAMOND);
    expect(tileAt(st, 10, 4)).toBe(T.DIAMOND);
    expect(tileAt(st, 11, 4)).toBe(T.DIAMOND);
    expect(tileAt(st, 11, 6)).toBe(T.DIAMOND);
    // steel outside the blast stays steel
    expect(tileAt(st, 9, 3)).toBe(T.STEEL);
    expect(tileAt(st, 11, 7)).toBe(T.STEEL);
  });

  it('explosions do not destroy steel, but destroy brick walls', () => {
    const st = createSim(emptyCave([[10, 5, 'B'], [11, 5, 'A'], [11, 6, 'X'], [12, 5, 'X'], [10, 4, '#'], [11, 4, 'X'], [9, 4, 'X'], [10, 3, 'X'], [9, 7, 'X'], [10, 7, 'X'], [11, 7, 'X']]), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 11, 4)).toBe(T.STEEL);
    expect(tileAt(st, 10, 4)).toBe(T.EXPLOSION);
    for (let i = 0; i < EXPL_TTL + 1; i++) stepSim(st, null);
    expect(tileAt(st, 11, 4)).toBe(T.STEEL);
    expect(tileAt(st, 10, 4)).toBe(T.DIAMOND); // brick was destroyed; butterfly product = diamond
  });

  it('a firefly explosion leaves empty cells, not diamonds', () => {
    const st = createSim(emptyCave([
      [10, 5, 'F'], [10, 6, 'A'], [9, 5, 'O'],
      [8, 4, 'X'], [8, 5, 'X'], [8, 6, 'X'], [12, 4, 'X'], [12, 5, 'X'], [12, 6, 'X'],
      [9, 3, 'X'], [10, 3, 'X'], [11, 3, 'X'], [9, 7, 'X'], [10, 7, 'X'], [11, 7, 'X'],
    ]), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 10, 5)).toBe(T.EXPLOSION);
    expect(tileAt(st, 9, 5)).toBe(T.EXPLOSION);
    for (let i = 0; i < EXPL_TTL + 1; i++) stepSim(st, null);
    expect(tileAt(st, 10, 5)).toBe(T.EMPTY);
    expect(tileAt(st, 9, 5)).toBe(T.EMPTY);
    expect(tileAt(st, 10, 4)).toBe(T.EMPTY);
    expect(tileAt(st, 9, 4)).toBe(T.EMPTY);
    expect(tileAt(st, 11, 6)).toBe(T.EMPTY);
    // steel outside the blast stays steel
    expect(tileAt(st, 8, 4)).toBe(T.STEEL);
    expect(tileAt(st, 12, 6)).toBe(T.STEEL);
  });

  it('chain explosion consumes the other enemy with the first explosion\'s product', () => {
    // Butterfly explodes next to an amoeba; a firefly is inside its 3x3 blast.
    // Dirt directly below the firefly is outside the butterfly blast: it must
    // stay dirt, proving the firefly did not trigger a second explosion.
    const st = createSim(emptyCave([
      [10, 5, 'B'], [10, 6, 'A'], [11, 6, 'F'],
      [11, 7, '.'],
      [8, 4, 'X'], [8, 5, 'X'], [8, 6, 'X'],
      [12, 4, 'X'], [12, 5, 'X'], [12, 6, 'X'],
      [9, 7, 'X'], [10, 7, 'X'], [12, 7, 'X'], [11, 8, 'X'],
    ]), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 11, 6)).toBe(T.EXPLOSION);
    for (let i = 0; i < EXPL_TTL + 1; i++) stepSim(st, null);
    // The firefly is consumed by the butterfly blast: its cell becomes a diamond,
    // and the dirt below it (outside the 3x3) is untouched.
    expect(tileAt(st, 11, 6)).toBe(T.DIAMOND);
    expect(tileAt(st, 11, 7)).toBe(T.DIRT);
    let firefly = 0;
    for (let i = 0; i < W * 22; i++) if (st.grid[i] === T.FIREFLY) firefly++;
    expect(firefly).toBe(0);
  });

  it('Rockford touching an enemy dies with the enemy-specific reason', () => {
    const st = createSim(emptyCave([[10, 5, 'B']]), 1);
    setPlayer(st, 10, 6);
    stepSim(st, null);
    stepSim(st, null);
    expect(st.status).toBe('dead');
    expect(st.deathReason).toBe('butterfly');
    expect(tileAt(st, 10, 5)).toBe(T.EXPLOSION);
    const st2 = createSim(emptyCave([[10, 5, 'F']]), 1);
    setPlayer(st2, 10, 6);
    stepSim(st2, null);
    stepSim(st2, null);
    expect(st2.status).toBe('dead');
    expect(st2.deathReason).toBe('firefly');
  });

  it('Rockford dies when caught in an explosion', () => {
    const st = createSim(emptyCave([[10, 5, 'B'], [11, 5, 'A'], [11, 6, 'X'], [12, 5, 'X'], [9, 5, 'X'], [10, 6, 'X'], [9, 6, 'X']]), 1);
    // Player is inside the 3x3 blast of the butterfly (not adjacent to it).
    setPlayer(st, 9, 4);
    stepSim(st, null);
    stepSim(st, null);
    expect(st.status).toBe('dead');
    expect(st.deathReason).toBe('explosion');
  });

  for (const [kind, enemy, product] of [
    ['boulder', 'B', T.DIAMOND],
    ['diamond', 'B', T.DIAMOND],
    ['boulder', 'F', T.EMPTY],
    ['diamond', 'F', T.EMPTY],
  ] as const) {
    it(`falling ${kind} destroys a ${enemy === 'B' ? 'butterfly' : 'firefly'} and turns the 3x3 area into ${product === T.DIAMOND ? 'diamonds' : 'empty cells'}`, () => {
      const falling = kind === 'boulder' ? 'O' : '*';
      const items: Array<[number, number, string]> = [
        [10, 1, falling],
        [10, 4, enemy],
        // dirt blocks the enemy on three sides so it stays under the falling object
        [9, 4, '.'], [11, 4, '.'], [10, 5, '.'],
        // steel frame keeps the 3x3 product in place for the assertion
        [8, 3, 'X'], [8, 4, 'X'], [8, 5, 'X'], [8, 6, 'X'],
        [12, 3, 'X'], [12, 4, 'X'], [12, 5, 'X'], [12, 6, 'X'],
        [9, 6, 'X'], [10, 6, 'X'], [11, 6, 'X'],
      ];
      const st = createSim(emptyCave(items), 1);
      stepSim(st, null); // boulder falls from y=1 to y=2
      stepSim(st, null); // enemy ticks and stays; object falls to y=3
      stepSim(st, null); // gravity hits the enemy
      expect(tileAt(st, 10, 4)).toBe(T.EXPLOSION);
      expect(tileAt(st, 10, 3)).toBe(T.EXPLOSION);
      for (let i = 0; i < EXPL_TTL + 1; i++) stepSim(st, null);
      expect(tileAt(st, 10, 4)).toBe(product);
      expect(tileAt(st, 10, 3)).toBe(product);
      expect(tileAt(st, 9, 4)).toBe(product);
      expect(tileAt(st, 10, 5)).toBe(product);
      expect(tileAt(st, 11, 5)).toBe(product);
      // the falling object was consumed and the enemy is gone
      let enemies = 0;
      let rocks = 0;
      for (let i = 0; i < W * 22; i++) {
        if (st.grid[i] === T.FIREFLY || st.grid[i] === T.BUTTERFLY) enemies++;
        if (st.grid[i] === T.BOULDER || st.grid[i] === T.BOULDER_FALL) rocks++;
      }
      expect(enemies).toBe(0);
      expect(rocks).toBe(0);
    });
  }
});

describe('amoeba', () => {
  it('turns into diamonds when it has no room to grow', () => {
    const items: Array<[number, number, string]> = [];
    for (let y = 5; y <= 7; y++) for (let x = 5; x <= 7; x++) items.push([x, y, 'A']);
    // surround the 3x3 amoeba block with steel
    for (let x = 4; x <= 8; x++) { items.push([x, 4, 'X']); items.push([x, 8, 'X']); }
    for (let y = 4; y <= 8; y++) { items.push([4, y, 'X']); items.push([8, y, 'X']); }
    const st = createSim(emptyCave(items), 1);
    stepSim(st, null);
    stepSim(st, null); // amoeba acts every second tick
    expect(tileAt(st, 5, 5)).toBe(T.DIAMOND);
    expect(tileAt(st, 7, 7)).toBe(T.DIAMOND);
  });

  it('grows into free dirt/air and is deterministic for the same seed', () => {
    const items: Array<[number, number, string]> = [[6, 6, 'A']];
    const a = createSim(emptyCave(items), 1);
    const b = createSim(emptyCave(items), 1);
    for (let i = 0; i < 30; i++) {
      stepSim(a, null);
      stepSim(b, null);
    }
    expect(serializeSim(a)).toEqual(serializeSim(b));
    let count = 0;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 38; x++) if (tileAt(a, x, y) === T.AMOEBA) count++;
    expect(count).toBeGreaterThan(1);
  });

  it('too large an amoeba turns into boulders', () => {
    // construct an amoeba larger than the limit with open space around the border of it
    const g: string[][] = Array.from({ length: 20 }, () => Array.from({ length: 38 }, () => 'A'));
    // player and exit in corners
    for (let y = 0; y < 20; y++) for (let x = 0; x < 38; x++) {
      if (x < 2 || x > 35 || y < 2 || y > 17) {
        if ((x === 1 && y === 1) || (x === 34 && y === 16)) continue;
        g[y][x] = ' ';
      }
    }
    g[1][1] = 'P';
    g[16][34] = 'E';
    let count = 0;
    for (let y = 0; y < 20; y++) for (let x = 0; x < 38; x++) if (g[y][x] === 'A') count++;
    expect(count).toBeGreaterThan(AMOEBA_LIMIT);
    const st = createSim(makeCave(g.map((r) => r.join(''))), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 10, 10)).toBe(T.BOULDER);
  });
});

describe('enchanted (magic) wall', () => {
  it('converts a boulder that falls onto it into a diamond under the wall and expires after MAGIC_TICKS', () => {
    const st = createSim(emptyCave([[5, 0, 'O'], [5, 2, '%']]), 1);
    expect(tileAt(st, 5, 2)).toBe(T.MAGIC);
    stepSim(st, null); // boulder moves to (5,1) falling
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER_FALL);
    stepSim(st, null); // hits the magic wall and turns into a falling diamond below it
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 5, 2)).toBe(T.MAGIC);
    expect(tileAt(st, 5, 3)).toBe(T.DIAMOND_FALL);
    expect(st.magicActive).toBe(true);
    expect(st.magicTtl).toBe(MAGIC_TICKS - 1);
    // The wall stays in place after the pass and converts another falling boulder.
    place(st, 5, 0, T.BOULDER);
    stepSim(st, null); // new boulder falls into (5,1)
    stepSim(st, null); // second conversion in the same wall cell
    expect(tileAt(st, 5, 2)).toBe(T.MAGIC);
    expect(tileAt(st, 5, 3)).toBe(T.DIAMOND_FALL);
    // another magic tile that stays untouched becomes dirt after expiry
    place(st, 6, 2, T.MAGIC);
    for (let i = 0; i < MAGIC_TICKS + 2; i++) stepSim(st, null);
    expect(st.magicActive).toBe(false);
    expect(tileAt(st, 6, 2)).toBe(T.DIRT);
  });

  it('turns a falling diamond into a boulder under the wall', () => {
    const st = createSim(emptyCave([[5, 0, '*'], [6, 0, 'O'], [5, 2, '%']]), 1);
    stepSim(st, null);
    stepSim(st, null);
    expect(tileAt(st, 5, 2)).toBe(T.MAGIC);
    expect(tileAt(st, 5, 3)).toBe(T.BOULDER_FALL);
    expect(st.magicActive).toBe(true);
  });

  it('a resting boulder on a magic wall does not activate or convert it', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '%']]), 1);
    stepSim(st, null);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 5, 2)).toBe(T.MAGIC);
    expect(st.magicActive).toBe(false);
  });

  it('a resting boulder does not crush an enemy below it', () => {
    const resting = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'B'], [5, 3, 'X']]), 1);
    stepSim(resting, null);
    expect(tileAt(resting, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(resting, 5, 2)).toBe(T.BUTTERFLY);
  });
});

describe('timer and statuses', () => {
  it('counts down every tick and ends with timeup', () => {
    const lvl = emptyCave([], { time: [30, 30, 30, 30, 30] });
    const st = createSim(lvl, 1);
    expect(st.ticksLeft).toBe(300);
    stepSim(st, null);
    expect(st.ticksLeft).toBe(299);
    for (let i = 0; i < 400 && st.status === 'playing'; i++) stepSim(st, null);
    expect(st.status).toBe('timeup');
    expect(st.ticksLeft).toBe(0);
    // stepping after the end does nothing
    const snap = serializeSim(st);
    stepSim(st, DIR.RIGHT);
    expect(serializeSim(st)).toEqual(snap);
  });

  it('difficultyInfo exposes the per-difficulty required crystals and balanced time', () => {
    const lvl = LEVELS[2];
    for (let d = 1; d <= 5; d++) {
      const info = difficultyInfo(lvl, d);
      expect(info.required).toBe(lvl.required[d - 1]);
      expect(info.timeSec).toBe(lvl.time[d - 1]);
      expect(info.timeTicks).toBe(lvl.time[d - 1] * 10);
      expect(info.bonusPerSec).toBe(d);
    }
    for (const l of LEVELS) {
      for (let d = 0; d < 5; d++) {
        expect(l.time[d]).toBeGreaterThan(0);
        expect(l.required[d]).toBeGreaterThan(0);
      }
    }
  });

  it('accelerates the scan on higher difficulties like the original and keeps the timer in real seconds', () => {
    expect(DIFFICULTY_TICK_MS).toEqual([100, 93, 90, 87, 86]);
    const lvl = emptyCave([], { time: [30, 30, 30, 30, 30] });
    for (let d = 1; d <= 5; d++) {
      const info = difficultyInfo(lvl, d);
      expect(info.timeTicks).toBe(300);
      expect(info.tickMs).toBe(tickMsForDifficulty(d));
      const st = createSim(lvl, d);
      let ticks = 0;
      while (st.status === 'playing' && ticks < 1000) {
        stepSim(st, null);
        ticks++;
      }
      expect(st.status).toBe('timeup');
      expect(st.ticksLeft).toBe(0);
      const elapsedMs = ticks * tickMsForDifficulty(d);
      expect(elapsedMs).toBeGreaterThanOrEqual(30000);
      expect(elapsedMs).toBeLessThan(30000 + tickMsForDifficulty(d));
    }
  });
});

describe('serialization and determinism', () => {
  it('round-trips a live state and continues identically', () => {
    const st = createSim(LEVELS[3], 2);
    const actions: Array<Dir | null> = [DIR.RIGHT, DIR.RIGHT, DIR.UP, DIR.LEFT, null, DIR.DOWN, DIR.RIGHT, null, null, DIR.UP];
    for (const a of actions) stepSim(st, a);
    const data = JSON.parse(JSON.stringify(serializeSim(st)));
    const restored = deserializeSim(data);
    expect(restored).not.toBeNull();
    expect(serializeSim(restored!)).toEqual(serializeSim(st));
    const seq: Array<Dir | null> = [DIR.RIGHT, null, DIR.DOWN, null, DIR.LEFT, DIR.UP, null, null, DIR.RIGHT, null];
    for (const a of seq) {
      stepSim(st, a);
      stepSim(restored!, a);
    }
    expect(serializeSim(restored!)).toEqual(serializeSim(st));
  });

  it('rejects corrupted serialized data safely', () => {
    expect(deserializeSim(null)).toBeNull();
    expect(deserializeSim({ v: 99 })).toBeNull();
    const good = serializeSim(createSim(LEVELS[0], 1));
    expect(deserializeSim({ ...good, grid: 'not-base64!!' })).toBeNull();
    expect(deserializeSim({ ...good, px: -5 })).toBeNull();
    expect(deserializeSim({ ...good, status: 'weird' })).toBeNull();
  });

  it('same inputs from the same seed give identical results (FPS-independent logic)', () => {
    const run = () => {
      const st = createSim(LEVELS[6], 3);
      const seq: Array<Dir | null> = [DIR.RIGHT, DIR.RIGHT, DIR.UP, null, DIR.LEFT, DIR.UP, DIR.UP, DIR.RIGHT, null, null, DIR.DOWN];
      for (const a of seq) stepSim(st, a);
      return serializeSim(st);
    };
    expect(run()).toEqual(run());
  });
});

describe('pushing boulders (original Boulder Dash rules)', () => {
  it('pushes a single boulder to the right and moves into its old cell', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'X'], [6, 2, 'X']]), 1);
    setPlayer(st, 4, 1);
    stepSim(st, DIR.RIGHT);
    expect(st.px).toBe(6); // grid x of interior (5,1)
    expect(st.py).toBe(2);
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 6, 1)).toBe(T.BOULDER);
    expect(st.moves).toEqual([{ fx: 6, fy: 2, tx: 7, ty: 2, kind: 'boulder' }]);
    const ev = drainEvents(st).some((e) => e.type === 'boulder_push' && e.dir === DIR.RIGHT);
    expect(ev).toBe(true);
  });

  it('pushes a single boulder to the left', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'X'], [4, 2, 'X']]), 1);
    setPlayer(st, 6, 1);
    stepSim(st, DIR.LEFT);
    expect(st.px).toBe(6); // interior (5,1) -> grid x=6
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 4, 1)).toBe(T.BOULDER);
    expect(st.moves).toEqual([{ fx: 6, fy: 2, tx: 5, ty: 2, kind: 'boulder' }]);
  });

  it('cannot push two boulders in a row', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [6, 1, 'O'], [4, 2, 'X'], [5, 2, 'X'], [6, 2, 'X'], [7, 2, 'X'], [8, 2, 'X']]), 1);
    setPlayer(st, 7, 1);
    stepSim(st, DIR.LEFT);
    expect(st.px).toBe(8); // stayed at interior (7,1)
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 6, 1)).toBe(T.BOULDER);
    expect(st.moves).toEqual([]);
    // from the other side too
    setPlayer(st, 4, 1);
    stepSim(st, DIR.RIGHT);
    expect(st.px).toBe(5);
    expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    expect(tileAt(st, 6, 1)).toBe(T.BOULDER);
  });

  it('cannot push a boulder up or down', () => {
    const up = createSim(emptyCave([[5, 1, 'O']]), 1);
    setPlayer(up, 5, 2);
    stepSim(up, DIR.UP);
    expect(up.py).toBe(3);
    expect(tileAt(up, 5, 1)).toBe(T.BOULDER);
    const down = createSim(emptyCave([[5, 1, 'O'], [5, 2, 'X'], [4, 2, 'X'], [6, 2, 'X']]), 1);
    setPlayer(down, 5, 0);
    stepSim(down, DIR.DOWN);
    expect(down.py).toBe(1);
    expect(tileAt(down, 5, 1)).toBe(T.BOULDER);
  });

  it('cannot push a boulder into dirt, a wall, steel, a diamond or another boulder', () => {
    for (const blocker of ['.', '#', 'X', '*', 'O']) {
      const st = createSim(emptyCave([[5, 1, 'O'], [6, 1, blocker], [5, 2, 'X'], [6, 2, 'X']]), 1);
      setPlayer(st, 4, 1);
      stepSim(st, DIR.RIGHT);
      expect(st.px, `blocker ${blocker}`).toBe(5);
      expect(tileAt(st, 5, 1)).toBe(T.BOULDER);
    }
  });

  it('never pushes diamonds (Rockford collects them instead)', () => {
    const st = createSim(emptyCave([[5, 1, '*'], [5, 2, 'X'], [6, 2, 'X']], { required: [1, 1, 1, 1, 1] }), 1);
    setPlayer(st, 4, 1);
    stepSim(st, DIR.RIGHT);
    expect(st.px).toBe(6); // Rockford enters the diamond cell
    expect(st.collected).toBe(1);
    expect(tileAt(st, 5, 1)).toBe(T.EMPTY);
    expect(tileAt(st, 6, 1)).toBe(T.EMPTY); // nothing was pushed beyond it
  });

  it('a pushed boulder moves once per tick, then gravity takes over on the next tick', () => {
    const st = createSim(emptyCave([[5, 3, 'O']]), 1);
    setPlayer(st, 4, 3);
    stepSim(st, DIR.RIGHT);
    expect(tileAt(st, 6, 3)).toBe(T.BOULDER); // not moved twice in the same tick
    expect(tileAt(st, 6, 4)).toBe(T.EMPTY);
    expect(st.moves.length).toBe(1);
    stepSim(st, null);
    expect(tileAt(st, 6, 3)).toBe(T.EMPTY);
    expect(tileAt(st, 6, 4)).toBe(T.BOULDER_FALL);
    expect(st.moves).toEqual([{ fx: 7, fy: 4, tx: 7, ty: 5, kind: 'boulder' }]);
  });
});

describe('dig events and movement records for rendering', () => {
  it('dig events carry the exact destroyed cell and direction in all four directions', () => {
    const cases: Array<[Dir, [number, number], [number, number]]> = [
      [DIR.RIGHT, [2, 1], [3, 2]],
      [DIR.LEFT, [0, 1], [1, 2]],
      [DIR.DOWN, [1, 2], [2, 3]],
      [DIR.UP, [1, 0], [2, 1]],
    ];
    for (const [dir, pos, gridPos] of cases) {
      const items: Array<[number, number, string]> = [[pos[0], pos[1], '.']];
      const st = createSim(emptyCave(items), 1);
      stepSim(st, dir);
      const ev = drainEvents(st).find((e) => e.type === 'dig');
      expect(ev, `dig ${dir}`).toBeDefined();
      expect([ev!.x, ev!.y]).toEqual(gridPos);
      expect(ev!.dir).toBe(dir);
    }
  });

  it('records each boulder and diamond fall step for interpolation', () => {
    const st = createSim(emptyCave([[5, 1, 'O']]), 1);
    stepSim(st, null);
    expect(st.moves).toEqual([{ fx: 6, fy: 2, tx: 6, ty: 3, kind: 'boulder' }]);
    const first = st.moves[0];
    stepSim(st, null);
    expect(st.moves).toEqual([{ fx: 6, fy: 3, tx: 6, ty: 4, kind: 'boulder' }]);
    // consecutive moves connect without a jump
    expect(st.moves[0].fx).toBe(first.tx);
    expect(st.moves[0].fy).toBe(first.ty);

    const dia = createSim(emptyCave([[5, 0, '*']]), 1);
    stepSim(dia, null);
    expect(dia.moves).toEqual([{ fx: 6, fy: 1, tx: 6, ty: 2, kind: 'diamond' }]);
  });

  it('records rolling boulders and enemy moves with their directions', () => {
    const st = createSim(emptyCave([[5, 1, 'O'], [5, 2, '#'], [4, 2, ' '], [4, 1, ' ']]), 1);
    stepSim(st, null);
    expect(st.moves).toEqual([{ fx: 6, fy: 2, tx: 5, ty: 2, kind: 'boulder', roll: true }]);

    const en = createSim(emptyCave([[10, 5, 'B']]), 1);
    stepSim(en, null);
    expect(en.moves).toEqual([]);
    stepSim(en, null);
    expect(en.moves).toEqual([{ fx: 11, fy: 6, tx: 11, ty: 7, kind: 'butterfly' }]);
  });
});

describe('cave data sanity', () => {
  it('all 16 caves are 20 rows of 38 chars and contain P and E', () => {
    expect(LEVELS.length).toBe(16);
    for (const l of LEVELS) {
      expect(l.rows.length).toBe(20);
      for (const r of l.rows) expect(r.length).toBe(38);
      expect(l.rows.join('').split('P').length - 1).toBe(1);
      expect(l.rows.join('').split('E').length - 1).toBe(1);
    }
  });
  it('helper caveWith builds dirt by default', () => {
    const c = caveWith([[5, 5, '*']]);
    ExpectDirt(c.rows[5][5] === '*' ? c.rows[0][0] : '');
  });
});

function ExpectDirt(ch: string): void {
  expect(ch).toBe('.');
}

void _H;

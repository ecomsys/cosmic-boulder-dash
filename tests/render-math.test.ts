import { describe, it, expect } from 'vitest';
import { moveVisual, projectParticle } from '../src/render/renderer';
import type { SimMove } from '../src/game/simulation';

describe('visual interpolation of moving objects', () => {
  const move: SimMove = { fx: 2, fy: 3, tx: 4, ty: 3, kind: 'boulder' };

  it('starts at the source cell, passes the midpoint and ends at the target cell', () => {
    expect(moveVisual(move, 0)).toEqual({ x: 2, y: 3 });
    expect(moveVisual(move, 0.5)).toEqual({ x: 3, y: 3 });
    expect(moveVisual(move, 1)).toEqual({ x: 4, y: 3 });
  });

  it('clamps out-of-range progress so successive moves meet without a jump', () => {
    expect(moveVisual(move, -1)).toEqual({ x: 2, y: 3 });
    expect(moveVisual(move, 2)).toEqual({ x: 4, y: 3 });
    const next: SimMove = { fx: move.tx, fy: move.ty, tx: 4, ty: 4, kind: 'boulder' };
    const end = moveVisual(move, 1);
    const start = moveVisual(next, 0);
    expect(start).toEqual(end);
    expect(moveVisual(next, 0.5)).toEqual({ x: 4, y: 3.5 });
  });

  it('interpolates rolling and falling moves along their actual direction', () => {
    const down: SimMove = { fx: 6, fy: 2, tx: 6, ty: 3, kind: 'boulder' };
    expect(moveVisual(down, 0.25)).toEqual({ x: 6, y: 2.25 });
    const roll: SimMove = { fx: 6, fy: 2, tx: 5, ty: 2, kind: 'boulder', roll: true };
    expect(moveVisual(roll, 0.5)).toEqual({ x: 5.5, y: 2 });
  });
});

describe('particle screen projection', () => {
  it('maps arena cells to screen pixels through viewport offset and camera', () => {
    // tile 50, camera (100, 40), viewport at (20, 60)
    expect(projectParticle(0, 0, 50, 100, 40, 20, 60)).toEqual({ x: -80, y: 20 });
    expect(projectParticle(3, 2, 50, 100, 40, 20, 60)).toEqual({ x: 70, y: 120 });
    // the cell centre of the destroyed cell (3,2) is where dig particles spawn
    expect(projectParticle(3.5, 2.5, 50, 100, 40, 20, 60)).toEqual({ x: 95, y: 145 });
  });
});

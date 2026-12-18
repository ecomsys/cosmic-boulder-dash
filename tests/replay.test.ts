import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { LEVELS } from '../src/data/caves';
import { createSim, stepSim, type Dir } from '../src/game/simulation';
import { staticValidate } from '../tools/validate';
import { solveLevel, replay } from '../tools/solver';

const DIR_MAP: Record<string, Dir> = { U: 0, R: 1, D: 2, L: 3 };

describe('static validation of all caves', () => {
  it('passes for every cave and difficulty', () => {
    for (const level of LEVELS) {
      const check = staticValidate(level);
      expect(check.errors, `${level.id}: ${check.errors.join('; ')}`).toEqual([]);
      expect(check.onePlayer).toBe(true);
      expect(check.oneExit).toBe(true);
      expect(check.rowsOk).toBe(true);
      expect(check.exitStaticallyReachable).toBe(true);
      expect(check.requiredOk.every(Boolean)).toBe(true);
    }
  });
});

describe('recorded solutions (replay tests)', () => {
  const solutionsPath = 'reports/solutions.json';
  const hasFile = existsSync(solutionsPath);
  const solutions: Array<{ id: string; difficulty: number; verified: boolean; actions: string }> = hasFile
    ? JSON.parse(readFileSync(solutionsPath, 'utf8'))
    : [];

  it('has verified recorded solutions for the cave A/C/F reference set', () => {
    expect(hasFile, 'run `npm run solve` to generate reports/solutions.json').toBe(true);
    expect(solutions.length).toBe(LEVELS.length * 5);
    for (const [id, d] of [['A', 1], ['A', 3], ['C', 1], ['F', 1]] as Array<[string, number]>) {
      const s = solutions.find((r) => r.id === id && r.difficulty === d);
      expect(s, `${id} d${d}`).toBeTruthy();
      expect(s!.verified, `${id} d${d}`).toBe(true);
      expect(s!.actions.length).toBeGreaterThan(0);
    }
  });

  it('replaying every recorded verified sequence through the real simulation ends with a win', () => {
    if (!hasFile) return;
    for (const s of solutions) {
      if (!s.verified) continue;
      const level = LEVELS.find((l) => l.id === s.id)!;
      const r = replay(level, s.difficulty, s.actions);
      expect(r.status, `${s.id} d${s.difficulty}`).toBe('won');
    }
  });
});

describe('automated bot proves solvability of the reference configurations', () => {
  it('solves the reference pathfinding configurations', () => {
    for (const [id, d] of [['A', 1], ['A', 3], ['A', 5], ['C', 1], ['C', 2], ['F', 1]] as Array<[string, number]>) {
      const level = LEVELS.find((l) => l.id === id)!;
      const r = solveLevel(level, d, { maxAttempts: 24, maxMs: 8000 });
      expect(r.solved, `${id} d${d}: ${r.reason}`).toBe(true);
      const check = replay(level, d, r.actions);
      expect(check.status, `${id} d${d} replay`).toBe('won');
    }
  }, 60000);
});

describe('golden scenario: cave A, difficulty 1', () => {
  it('matches the recorded final state (our own reference behaviour)', () => {
    if (!existsSync('reports/solutions.json')) return;
    const sol = JSON.parse(readFileSync('reports/solutions.json', 'utf8')) as Array<{ id: string; difficulty: number; actions: string }>;
    const s = sol.find((r) => r.id === 'A' && r.difficulty === 1)!;
    const st = createSim(LEVELS[0], 1);
    for (const ch of s.actions) stepSim(st, DIR_MAP[ch]);
    expect(st.status).toBe('won');
    expect(st.collected).toBe(14);
    const bonus = Math.floor((LEVELS[0].time[0] * 10 - st.tick) / 10) * 1;
    expect(st.score).toBe(12 * LEVELS[0].diamondValue + 2 * (LEVELS[0].extraDiamondValue ?? LEVELS[0].diamondValue) + bonus);
    expect(st.tick).toBe(s.actions.length);
    expect(st.px).toBe(38);
    expect(st.py).toBe(16);
  });
});

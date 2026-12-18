// QA solver: an automated game bot that plans paths over the real cave grid and
// executes them tick-by-tick in the real simulation. A found input sequence is
// replayed from a fresh state; the cave is "verified" only if that replay ends
// with status "won" (a constructive proof of solvability).
//
// It is a macro-path bot, not an exhaustive state-space prover: a failed search
// means "the bot could not find a route", not "the cave is impossible".

import {
  T,
  W,
  H,
  DX,
  DY,
  createSim,
  stepSim,
  tickMsForDifficulty,
  type GameState,
  type LevelDef,
  type Dir,
} from '../src/game/simulation';
import { isBoulder, isDiamond, isEnemy } from '../src/game/tiles';

export interface SolveResult {
  levelId: string;
  difficulty: number;
  solved: boolean;
  actions: string;
  ticks: number;
  expansions: number; // BFS path searches performed
  attempts: number;
  ms: number;
  reason: string;
}

const ACTION_CHARS = ['U', 'R', 'D', 'L'];
const CHAR_TO_DIR: Record<string, Dir> = { U: 0, R: 1, D: 2, L: 3 };

function inB(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < W && y < H;
}

/** Build a danger map around enemies, explosions and cells under boulders. */
function dangerMap(s: GameState, radius: number, avoidBoulders = true): Uint8Array {
  const danger = new Uint8Array(W * H);
  if (avoidBoulders) {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const t = s.grid[y * W + x];
        if (isBoulder(t)) {
          const below = s.grid[(y + 1) * W + x];
          if (below === T.EMPTY || below === T.DIRT) danger[(y + 1) * W + x] = 1;
        }
      }
    }
  }
  if (radius <= 0) return danger;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const t = s.grid[y * W + x];
      const deadly = isEnemy(t) || t === T.EXPLOSION || t === T.BOULDER_FALL || t === T.DIAMOND_FALL;
      if (!deadly) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (inB(nx, ny)) danger[ny * W + nx] = 1;
        }
      }
    }
  }
  return danger;
}

/** BFS from the player; returns the direction sequence to a chosen target. */
function findPath(s: GameState, danger: Uint8Array, wantExit: boolean, rngSalt: number, mode = 0): Dir[] | null {
  if (wantExit && !s.exitOpen) return null;
  const dist = new Int32Array(W * H).fill(-1);
  const prev = new Int32Array(W * H).fill(-1);
  const start = s.py * W + s.px;
  dist[start] = 0;
  const q: number[] = [start];
  const candidates: number[] = [];
  for (let head = 0; head < q.length; head++) {
    const i = q[head];
    const x = i % W;
    const y = (i / W) | 0;
    const t = s.grid[i];
    if (wantExit && t === T.EXIT) {
      candidates.push(i);
    } else if (!wantExit && i !== start && isDiamond(t)) {
      candidates.push(i);
    }
    // neighbour order varies slightly per attempt to explore different routes
    const order = [0, 1, 2, 3];
    for (let k = 0; k < 4; k++) {
      const d = order[(k + rngSalt) & 3];
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!inB(nx, ny)) continue;
      const ni = ny * W + nx;
      if (dist[ni] !== -1) continue;
      const nt = s.grid[ni];
      let passable =
        nt === T.EMPTY ||
        nt === T.DIRT ||
        isDiamond(nt) ||
        nt === T.AMOEBA ||
        (wantExit && nt === T.EXIT);
      // Rockford can push a single boulder horizontally into an empty cell.
      if (!passable && isBoulder(nt) && DY[d] === 0) {
        const bx = nx + DX[d];
        const by = ny + DY[d];
        if (inB(bx, by) && s.grid[by * W + bx] === T.EMPTY) passable = true;
      }
      if (!passable) continue;
      if (danger[ni] && nt !== T.EXIT) continue;
      dist[ni] = dist[i] + 1;
      prev[ni] = i;
      q.push(ni);
    }
  }
  if (candidates.length === 0) return null;
  let goal = candidates[0];
  for (const c of candidates) {
    const cx = c % W, cy = (c / W) | 0;
    const gx = goal % W, gy = (goal / W) | 0;
    if (wantExit) {
      if (dist[c] < dist[goal]) goal = c;
      continue;
    }
    if (mode === 1 && (cx < gx || (cx === gx && dist[c] < dist[goal]))) goal = c;
    else if (mode === 2 && (cx > gx || (cx === gx && dist[c] < dist[goal]))) goal = c;
    else if (mode === 3 && (cy < gy || (cy === gy && dist[c] < dist[goal]))) goal = c;
    else if (mode === 4 && (cy > gy || (cy === gy && dist[c] < dist[goal]))) goal = c;
    else if (mode === 5 && dist[c] > dist[goal]) goal = c;
    else if (mode === 0 && dist[c] < dist[goal]) goal = c;
  }
  const path: Dir[] = [];
  let cur = goal;
  while (cur !== start) {
    const p = prev[cur];
    if (p === -1) return null;
    const dx = (cur % W) - (p % W);
    const dy = ((cur / W) | 0) - ((p / W) | 0);
    const dir = DX.findIndex((v, k) => v === dx && DY[k] === dy) as Dir;
    path.push(dir);
    cur = p;
  }
  return path.reverse();
}

function isEnemyAdjacent(s: GameState): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = s.px + dx;
      const y = s.py + dy;
      if (!inB(x, y)) continue;
      if (isEnemy(s.grid[y * W + x])) return true;
    }
  }
  return false;
}

/** Try one full attempt to solve the cave; returns input sequence or null. */
function attempt(level: LevelDef, difficulty: number, attemptNo: number, debug = false): { actions: string; searches: number } | null {
  const s = createSim(level, difficulty);
  const maxTicks = Math.ceil((level.time[difficulty - 1] * 1000) / tickMsForDifficulty(difficulty)) + 50;
  let actions = '';
  let searches = 0;
  let path: Dir[] = [];
  let replanIn = 0;
  let lastWantExit = false;
  let relax = 0;
  let waitTicks = 0;
  let stuck = 0;
  const rngSalt = attemptNo * 7 + 1;
  const targetMode = attemptNo % 6;
  while (s.status === 'playing' && s.tick < maxTicks) {
    const wantExit = s.exitOpen;
    // If the target mode changed (exit opened), or the next step is invalid, or it is time to
    // refresh the route because enemies moved, re-plan.
    let needPlan = false;
    if (path.length === 0) needPlan = true;
    if (wantExit !== lastWantExit) needPlan = true;
    if (replanIn <= 0) needPlan = true;
    if (isEnemyAdjacent(s) && s.tick % 2 === 1) needPlan = true;
    if (!needPlan) {
      const d = path[0];
      const nx = s.px + DX[d];
      const ny = s.py + DY[d];
      if (!inB(nx, ny)) needPlan = true;
      else {
        const nt = s.grid[ny * W + nx];
        let ok = nt === T.EMPTY || nt === T.DIRT || isDiamond(nt) || nt === T.AMOEBA || (wantExit && nt === T.EXIT);
        if (!ok && isBoulder(nt) && DY[d] === 0) {
          const bx = nx + DX[d];
          const by = ny + DY[d];
          if (inB(bx, by) && s.grid[by * W + bx] === T.EMPTY) ok = true;
        }
        if (!ok) needPlan = true;
      }
    }
    if (needPlan) {
      const radius = attemptNo < 3 ? 1 : attemptNo < 8 ? (relax % 2 === 0 ? 1 : 0) : 0;
      const avoidBoulders = attemptNo < 12;
      let found = findPath(s, dangerMap(s, radius, avoidBoulders), wantExit, rngSalt + s.tick, targetMode);
      searches++;
      if (!found && radius > 0) {
        found = findPath(s, dangerMap(s, 0, avoidBoulders), wantExit, rngSalt + s.tick, targetMode);
        searches++;
      }
      if (!found && avoidBoulders) {
        found = findPath(s, dangerMap(s, 0, false), wantExit, rngSalt + s.tick, targetMode);
        searches++;
      }
      if (!found) {
        // Intermissions and some caves spawn diamonds only after a chain reaction
        // (e.g. a boulder crushing a butterfly). Wait in place instead of giving up.
        const hasDiamond = Array.from(s.grid).some((t) => isDiamond(t));
        if (!hasDiamond && !wantExit) {
          waitTicks++;
          if (waitTicks > 200) break;
          path = [];
          replanIn = 1;
          actions += 'U';
          stepSim(s, 0);
          stuck = 0;
          continue;
        }
        relax++;
        if (relax > 6) break; // no route at all
        // wait a few ticks (blocked moves) and retry: try a random legal step to change position
        path = [];
        replanIn = 1;
        // fall through to move: choose any safe direction to shuffle
        let shuffled = false;
        for (let k = 0; k < 4; k++) {
          const d = ((s.tick + k + attemptNo) & 3) as Dir;
          const nx = s.px + DX[d];
          const ny = s.py + DY[d];
          if (!inB(nx, ny)) continue;
          const nt = s.grid[ny * W + nx];
          if (nt === T.EMPTY || nt === T.DIRT || isDiamond(nt) || nt === T.AMOEBA) {
            path = [d];
            shuffled = true;
            break;
          }
        }
        if (!shuffled) break;
      } else {
        path = found;
        lastWantExit = wantExit;
        relax = 0;
        waitTicks = 0;
        replanIn = 6;
      }
    }
    const d = path.shift();
    if (d === undefined) {
      // nothing to do: count a waiting tick via a blocked direction (does not move)
      actions += 'U';
      stepSim(s, 0);
      stuck++;
      if (stuck > 40) break;
      continue;
    }
    actions += ACTION_CHARS[d];
    stepSim(s, d);
    if (replanIn > 0) replanIn--;
    if (path.length === 0) stuck = 0;
  }
  void maxTicks;
  if (s.status === 'won') return { actions, searches };
  if (debug) {
    console.error(`[solve] ${level.id} d${difficulty} attempt ${attemptNo}: status=${s.status} tick=${s.tick} collected=${s.collected}/${s.required} pos=(${s.px},${s.py}) exitOpen=${s.exitOpen} reason=${s.deathReason ?? ''} actions=${actions.length}`);
    const glyph: Record<number, string> = { 0: ' ', 1: '.', 2: 'O', 3: '*', 4: '#', 5: 'E', 6: 'F', 7: 'B', 8: 'A', 9: '%', 13: 'X' };
    for (let y = 0; y < H; y++) {
      let row = '';
      for (let x = 0; x < W; x++) row += x === s.px && y === s.py ? 'P' : glyph[s.grid[y * W + x]] ?? '?';
      console.error(row);
    }
    // Reachable cells from the player (same walking/pushing rules, no danger).
    const seen = new Uint8Array(W * H);
    const q: number[] = [s.py * W + s.px];
    seen[q[0]] = 1;
    let reachDiamonds = 0;
    for (let head = 0; head < q.length; head++) {
      const i = q[head];
      const x = i % W, y = (i / W) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (!inB(nx, ny)) continue;
        const ni = ny * W + nx;
        if (seen[ni]) continue;
        const nt = s.grid[ni];
        let ok = nt === T.EMPTY || nt === T.DIRT || isDiamond(nt) || nt === T.AMOEBA || nt === T.EXIT;
        if (!ok && isBoulder(nt) && DY[d] === 0) {
          const bx = nx + DX[d], by = ny + DY[d];
          if (inB(bx, by) && s.grid[by * W + bx] === T.EMPTY) ok = true;
        }
        if (!ok) continue;
        seen[ni] = 1;
        if (isDiamond(nt)) reachDiamonds++;
        q.push(ni);
      }
    }
    console.error(`[solve] reachable cells=${q.length} reachable diamonds=${reachDiamonds}`);
  }
  return null;
}

const cache = new Map<string, SolveResult>();

export interface SolveOptions {
  maxAttempts?: number;
  maxMs?: number;
  debug?: boolean;
}

export function solveLevel(level: LevelDef, difficulty: number, opts: SolveOptions = {}): SolveResult {
  const key = `${level.id}:${difficulty}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const t0 = Date.now();
  const maxAttempts = opts.maxAttempts ?? 24;
  const maxMs = opts.maxMs ?? 8000;
  let totalSearches = 0;
  for (let a = 0; a < maxAttempts; a++) {
    if (Date.now() - t0 > maxMs) break;
    const r = attempt(level, difficulty, a, opts.debug === true);
    if (r) {
      totalSearches += r.searches;
      // verify by independent replay from a fresh state
      const check = replay(level, difficulty, r.actions);
      const ok = check.status === 'won';
      const res: SolveResult = {
        levelId: level.id,
        difficulty,
        solved: ok,
        actions: r.actions,
        ticks: r.actions.length,
        expansions: totalSearches,
        attempts: a + 1,
        ms: Date.now() - t0,
        reason: ok ? 'solved (replay won)' : 'candidate failed replay',
      };
      cache.set(key, res);
      return res;
    }
    totalSearches += 20;
  }
  const res: SolveResult = {
    levelId: level.id,
    difficulty,
    solved: false,
    actions: '',
    ticks: 0,
    expansions: totalSearches,
    attempts: maxAttempts,
    ms: Date.now() - t0,
    reason: Date.now() - t0 > maxMs ? 'time limit' : 'bot could not find a winning route',
  };
  cache.set(key, res);
  return res;
}

/** Replay an action string from a fresh state and return the final status. */
export function replay(level: LevelDef, difficulty: number, actions: string): { status: string; collected: number; ticks: number; score: number } {
  const st = createSim(level, difficulty);
  for (const ch of actions) {
    if (st.status !== 'playing') break;
    stepSim(st, CHAR_TO_DIR[ch]);
  }
  return { status: st.status, collected: st.collected, ticks: st.tick, score: st.score };
}

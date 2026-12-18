// Static map validator + solver runner.
// Usage: npm run validate            (static checks for all caves/difficulties)
//        npm run solve               (full solver proof for all 80 configurations)

import { mkdirSync, writeFileSync } from 'node:fs';
import { LEVELS } from '../src/data/caves';
import { W, H, T, createSim, difficultyInfo, DIFFICULTY_COUNT, type LevelDef } from '../src/game/simulation';
import { CHAR_TO_TILE, isBoulder, isDiamond } from '../src/game/tiles';
import { solveLevel, replay } from './solver';

export interface CaveCheck {
  id: string;
  rowsOk: boolean;
  borderSteel: boolean;
  onePlayer: boolean;
  oneExit: boolean;
  validTiles: boolean;
  diamonds: number;
  boulders: number;
  fireflies: number;
  butterflies: number;
  amoeba: number;
  magic: number;
  requiredOk: boolean[];
  timeOk: boolean;
  exitStaticallyReachable: boolean;
  reachableDiamonds: number;
  errors: string[];
}

export function staticValidate(level: LevelDef): CaveCheck {
  const errors: string[] = [];
  const layouts = level.layouts && level.layouts.length > 0 ? level.layouts : [level.rows];
  const firstLayout = layouts[0];
  const ch: CaveCheck = {
    id: level.id,
    rowsOk: layouts.every((l) => l.length === H - 2 && l.every((r) => r.length === W - 2)),
    borderSteel: true,
    onePlayer: false,
    oneExit: false,
    validTiles: true,
    diamonds: 0,
    boulders: 0,
    fireflies: 0,
    butterflies: 0,
    amoeba: 0,
    magic: 0,
    requiredOk: [],
    timeOk: true,
    exitStaticallyReachable: false,
    reachableDiamonds: 0,
    errors,
  };
  if (!ch.rowsOk) errors.push('rows must be 20 x 38 for every layout');
  // validate tile chars across all layouts
  let totalPlayers = 0;
  let totalExits = 0;
  for (const layout of layouts) {
    let players = 0;
    let exits = 0;
    for (const row of layout) {
      for (const c of row) {
        if (!(c in CHAR_TO_TILE)) {
          ch.validTiles = false;
          errors.push(`unknown tile char '${c}'`);
        }
        if (c === 'P') players++;
        if (c === 'E') exits++;
      }
    }
    if (players !== 1) errors.push(`layout needs exactly one player start, got ${players}`);
    if (exits !== 1) errors.push(`layout needs exactly one exit, got ${exits}`);
    totalPlayers += players;
    totalExits += exits;
  }
  ch.onePlayer = layouts.every((l) => {
    let p = 0; for (const r of l) for (const c of r) if (c === 'P') p++; return p === 1;
  });
  ch.oneExit = layouts.every((l) => {
    let e = 0; for (const r of l) for (const c of r) if (c === 'E') e++; return e === 1;
  });
  // count objects in first layout for display
  for (const row of firstLayout) {
    for (const c of row) {
      if (c === '*') ch.diamonds++;
      if (c === 'O') ch.boulders++;
      if (c === 'F') ch.fireflies++;
      if (c === 'B') ch.butterflies++;
      if (c === 'A') ch.amoeba++;
      if (c === '%') ch.magic++;
    }
  }
  // per-difficulty required + generated layout capacity
  for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
    const st = createSim(level, d);
    let diamonds = 0, butterflies = 0, amoeba = false, magic = false, boulders = 0;
    for (let i = 0; i < W * H; i++) {
      const t = st.grid[i];
      if (isDiamond(t)) diamonds++;
      else if (t === T.BUTTERFLY) butterflies++;
      else if (t === T.AMOEBA) amoeba = true;
      else if (t === T.MAGIC) magic = true;
      else if (isBoulder(t)) boulders++;
    }
    // Upper bound of obtainable diamonds: static diamonds + one per butterfly +
    // amoeba growth (when present) + conversion of boulders by an enchanted wall.
    const potential = diamonds + butterflies * 9 + (amoeba ? 200 : 0) + (magic ? boulders : 0);
    const info = difficultyInfo(level, d);
    const ok = info.required >= 1 && info.required <= potential;
    ch.requiredOk.push(ok);
    if (!ok) errors.push(`difficulty ${d}: required ${info.required} exceeds obtainable potential ${potential}`);
    if (info.timeSec < 30) {
      ch.timeOk = false;
      errors.push(`difficulty ${d}: time ${info.timeSec}s is below 30s`);
    }
  }
  // Optimistic static reachability for difficulty 1: everything except steel can
  // eventually be opened (dirt dug, boulders pushed, walls blown up).
  if (ch.onePlayer && ch.oneExit) {
    const st = createSim(level, 1);
    const seen = new Uint8Array(W * H);
    const q: number[] = [st.py * W + st.px];
    seen[q[0]] = 1;
    let reachableDiamonds = 0;
    let exitReachable = false;
    for (let head = 0; head < q.length; head++) {
      const i = q[head];
      const x = i % W;
      const y = (i / W) | 0;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (seen[ni]) continue;
        const t = st.grid[ni];
        if (t === T.STEEL) continue;
        seen[ni] = 1;
        if (t === T.EXIT) exitReachable = true;
        if (isDiamond(t)) reachableDiamonds++;
        q.push(ni);
      }
    }
    ch.exitStaticallyReachable = exitReachable;
    ch.reachableDiamonds = reachableDiamonds;
    if (!exitReachable) errors.push('exit is not statically reachable (layout 1)');
  }
  return ch;
}

function main(): void {
  const solve = process.argv.includes('--solve');
  const checks = LEVELS.map(staticValidate);
  let errors = 0;
  console.log('id  rows P E tiles  diamonds reach  required(1-5)    time(1-5)            static');
  for (let i = 0; i < LEVELS.length; i++) {
    const c = checks[i];
    const l = LEVELS[i];
    errors += c.errors.length;
    console.log(
      `${c.id}   ${c.rowsOk ? 'ok' : 'NO'}   ${c.onePlayer ? 'ok' : 'NO'} ${c.oneExit ? 'ok' : 'NO'} ${c.validTiles ? 'ok' : 'NO'}   ${String(c.diamonds).padStart(3)}      ${String(c.reachableDiamonds).padStart(3)}    ${c.requiredOk.map((b) => (b ? 'y' : 'n')).join(' ')}          ${l.time.join(',').padEnd(20)} ${c.errors.length === 0 ? 'ok' : 'FAIL: ' + c.errors.join('; ')}`
    );
  }
  if (errors) {
    console.error(`\nStatic validation FAILED with ${errors} error(s).`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nStatic validation passed for ${LEVELS.length} caves x ${DIFFICULTY_COUNT} difficulties.`);

  if (!solve) return;

  mkdirSync('reports', { recursive: true });
  const results: Array<{ id: string; difficulty: number; solved: boolean; ticks: number; attempts: number; ms: number; reason: string; verified: boolean; actions: string }> = [];
  let failed = 0;
  console.log('\nSolving all caves with the real simulation (A* search)...');
  for (const level of LEVELS) {
    for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
      const r = solveLevel(level, d, { maxAttempts: 24, maxMs: 8000 });
      // independent proof: replay the found input sequence from a fresh state
      const check = r.solved ? replay(level, d, r.actions) : { status: 'none' };
      const verified = r.solved && check.status === 'won';
      if (!verified) failed++;
      results.push({ id: level.id, difficulty: d, solved: r.solved, ticks: r.ticks, attempts: r.attempts, ms: r.ms, reason: r.reason, verified, actions: r.actions });
      console.log(`  ${level.id} d${d}: ${verified ? 'SOLVED' : 'FAILED'}  ticks=${r.ticks}  attempts=${r.attempts}  ${r.ms}ms  ${verified ? '' : '(' + r.reason + ')'}`);
    }
  }
  writeFileSync('reports/level-verification.json', JSON.stringify({ generatedAt: new Date().toISOString(), notes: 'Proven by replaying the recorded input sequence through the real simulation.', results }, null, 2));
  const lines: string[] = [];
  lines.push('# Level verification report');
  lines.push('');
  lines.push('Generated by `npm run solve` (tools/solver.ts). "Verified" means the macro-path bot found an input sequence and an independent replay through the real simulation ended with status `won`. This proves each cave/difficulty is winnable. A failure would mean only that the bot did not find a route.');
  lines.push('');
  lines.push('| Cave | Diff | Verified | Ticks (logic steps) | Bot attempts | Time, ms |');
  lines.push('|------|------|----------|---------------------|--------------|----------|');
  for (const r of results) {
    lines.push(`| ${r.id} | ${r.difficulty} | ${r.verified ? 'yes (replay won)' : 'NO'} | ${r.ticks} | ${r.attempts} | ${r.ms} |`);
  }
  lines.push('');
  lines.push(`Total: ${results.length} configurations, ${results.filter((r) => r.verified).length} verified, ${failed} failed.`);
  writeFileSync('reports/level-verification.md', lines.join('\n') + '\n');
  writeFileSync('reports/solutions.json', JSON.stringify(results.map((r) => ({ id: r.id, difficulty: r.difficulty, verified: r.verified, actions: r.actions })), null, 2));
  console.log(`\nSolved ${results.length - failed}/${results.length} configurations. Reports written to reports/.`);
  if (failed) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

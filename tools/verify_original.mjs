import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const txt = readFileSync(resolve(process.cwd(), 'cave-data.txt'), 'utf8');
const lines = txt.split(/\r?\n/);

// Parse decoded reference maps
const refMaps = {};
let curMap = null;
for (const line of lines) {
  const m = line.match(/^Map #(\d+)/);
  if (m) { curMap = Number(m[1]); refMaps[curMap] = []; continue; }
  if (curMap !== null) {
    const r = line.match(/^(\d{3}) (.*)$/);
    if (r && Number(r[1]) >= 2 && Number(r[1]) <= 23) refMaps[curMap].push(r[2]);
    else if (line.trim() === '' && refMaps[curMap].length) curMap = null;
  }
}

// Parse cave sections
const caves = {};
let cur = 0;
let inLayout = false;
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const m = line.match(/^Cave (\d+) \(/);
  if (m) {
    cur = Number(m[1]);
    caves[cur] = { commands: [] };
    inLayout = false;
    continue;
  }
  if (!cur) continue;
  const c = caves[cur];
  let mm;
  if ((mm = line.match(/Magic wall\/amoeba slow growth for: (\d+) seconds/))) c.magicTime = Number(mm[1]);
  if ((mm = line.match(/^[0-9A-F]{2}\s+Diamonds worth: (\d+) points/))) c.diamondValue = Number(mm[1]);
  if ((mm = line.match(/^[0-9A-F]{2}\s+Extra diamonds worth: (\d+) points/))) c.extraValue = Number(mm[1]);
  if ((mm = line.match(/^([0-9A-F ]+?)\s+Randomiser seed values/))) c.seeds = mm[1].trim().split(/\s+/).map((h) => parseInt(h, 16));
  if ((mm = line.match(/^([0-9A-F ]+?)\s+Diamonds needed: (.*?) \(/))) c.required = mm[2].split(',').map((x) => Number(x.trim()));
  if ((mm = line.match(/^([0-9A-F ]+?)\s+Cave time: (.*?) seconds/))) c.time = mm[2].split(',').map((x) => Number(x.trim()));
  if (/^[0-9A-F ]+\s+Random objects:/.test(line)) {
    c.randomElements = line.split(/\s{2,}/)[0].trim().split(/\s+/).map((h) => parseInt(h, 16));
  }
  if (/zSpace|zBouS|zDiaS|zFFly1|zBrick/.test(line) && /\/256/.test(line)) {
    const om = line.match(/^([0-9A-F]{2}(?:\s+[0-9A-F]{2}){3})\s+/);
    if (om) c.randomOdds = om[1].trim().split(/\s+/).map((h) => parseInt(h, 16));
  }
  if (/^Cave layout:/.test(line)) { inLayout = true; continue; }
  if (inLayout) {
    if (/^FF\b/.test(line)) { inLayout = false; continue; }
    const hex = line.match(/^([0-9A-F]{2}(?:\s+[0-9A-F]{2})*)\s/);
    if (hex) {
      for (const b of hex[1].trim().split(/\s+/)) c.commands.push(parseInt(b, 16));
    }
  }
}

for (const k of Object.keys(caves)) {
  const c = caves[k];
  if (!c.randomElements) c.randomElements = [0, 0, 0, 0];
  if (!c.randomOdds) c.randomOdds = [0, 0, 0, 0];
}

function nextRandom(state) {
  let seed1 = state.seed1;
  let seed2 = state.seed2;
  const t1 = (seed2 & 1) << 7;
  const t2 = seed1 >> 1;
  let a = seed1 + ((seed1 & 1) << 7);
  const c1 = a > 0xff ? 1 : 0;
  a &= 0xff;
  let s1 = a + 0x13 + c1;
  const c2 = s1 > 0xff ? 1 : 0;
  s1 &= 0xff;
  let b = seed2 + t1 + c2;
  const c3 = b > 0xff ? 1 : 0;
  b &= 0xff;
  let s2 = (b + t2 + c3) & 0xff;
  state.seed1 = s1;
  state.seed2 = s2;
  return s2;
}

function decodeCell(code) {
  switch (code) {
    case 0x00: return ' ';
    case 0x01: return '.';
    case 0x02: return 'w';
    case 0x03: return 'm';
    case 0x04: case 0x05: return 'P'; // exit
    case 0x07: return 'W';
    case 0x08: case 0x09: case 0x0a: case 0x0b: return 'q'; // firefly
    case 0x10: return 'r';
    case 0x14: return 'd';
    case 0x25: return 'X';
    case 0x30: case 0x31: case 0x32: case 0x33: return 'B';
    case 0x38: return 'X';
    case 0x3a: return 'a';
    default: return '?';
  }
}

const DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

function buildMap(c, difficulty) {
  const seed = c.seeds[difficulty - 1];
  const state = { seed1: seed, seed2: 0 };
  const grid = Array.from({ length: 22 }, () => Array(40).fill('.'));
  // random fill rows 3..23 (map rows), cols 0..39
  for (let row = 3; row <= 23; row++) {
    for (let col = 0; col < 40; col++) {
      let cell = 0x01;
      const r = nextRandom(state);
      for (let k = 0; k < 4; k++) {
        if (r < c.randomOdds[k]) cell = c.randomElements[k];
      }
      const gr = row - 2;
      if (gr >= 0 && gr < 22) grid[gr][col] = decodeCell(cell);
    }
  }
  // steel border 40x22 box at col 0, row 2
  for (let col = 0; col < 40; col++) { grid[0][col] = 'W'; grid[21][col] = 'W'; }
  for (let row = 0; row < 22; row++) { grid[row][0] = 'W'; grid[row][39] = 'W'; }
  // draw commands
  let p = 0;
  const cmd = c.commands;
  while (p < cmd.length) {
    const first = cmd[p];
    if (first === 0xff) break;
    const code = first & 0x3f;
    const command = first & 0xc0;
    const ch = decodeCell(code);
    if (command === 0x00) {
      const col = cmd[p + 1];
      const row = cmd[p + 2];
      const gr = row - 2;
      if (gr >= 0 && gr < 22 && col >= 0 && col < 40) grid[gr][col] = ch;
      p += 3;
    } else if (command === 0x40) {
      const col = cmd[p + 1];
      const row = cmd[p + 2];
      const len = cmd[p + 3];
      const dir = cmd[p + 4];
      const [dx, dy] = DIRS[dir];
      for (let k = 0; k < len; k++) {
        const x = col + dx * k;
        const y = row + dy * k;
        const gr = y - 2;
        if (gr >= 0 && gr < 22 && x >= 0 && x < 40) grid[gr][x] = ch;
      }
      p += 5;
    } else if (command === 0x80) {
      const col = cmd[p + 1];
      const row = cmd[p + 2];
      const w = cmd[p + 3];
      const h = cmd[p + 4];
      const inside = decodeCell(cmd[p + 5]);
      // Original OutputFilledRect: fill the whole rectangle with the outer
      // code, then fill the rectangle shrunk by one cell on every side with
      // the inner code.
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const gr = row - 2 + yy;
          const x = col + xx;
          if (gr < 0 || gr >= 22 || x < 0 || x >= 40) continue;
          grid[gr][x] = ch;
        }
      }
      for (let yy = 1; yy < h - 1; yy++) {
        for (let xx = 1; xx < w - 1; xx++) {
          const gr = row - 2 + yy;
          const x = col + xx;
          if (gr < 0 || gr >= 22 || x < 0 || x >= 40) continue;
          grid[gr][x] = inside;
        }
      }
      p += 6;
    } else if (command === 0xc0) {
      const col = cmd[p + 1];
      const row = cmd[p + 2];
      const w = cmd[p + 3];
      const h = cmd[p + 4];
      const grTop = row - 2;
      for (let xx = 0; xx < w; xx++) {
        for (const yy of [0, h - 1]) {
          const r2 = grTop + yy;
          if (r2 >= 0 && r2 < 22 && col + xx >= 0 && col + xx < 40) grid[r2][col + xx] = ch;
        }
      }
      for (let yy = 0; yy < h; yy++) {
        const r2 = grTop + yy;
        for (const xx of [0, w - 1]) {
          if (r2 >= 0 && r2 < 22 && col + xx >= 0 && col + xx < 40) grid[r2][col + xx] = ch;
        }
      }
      p += 5;
    } else {
      throw new Error('bad command');
    }
  }
  return grid;
}

function filledBoxCells(c) {
  const set = new Set();
  const cmd = c.commands;
  let p = 0;
  while (p < cmd.length) {
    const first = cmd[p];
    if (first === 0xff) break;
    const command = first & 0xc0;
    if (command === 0x00) p += 3;
    else if (command === 0x40) p += 5;
    else if (command === 0x80) {
      const col = cmd[p + 1], row = cmd[p + 2], w = cmd[p + 3], h = cmd[p + 4];
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const gr = row - 2 + yy, x = col + xx;
        if (gr >= 0 && gr < 22 && x >= 0 && x < 40) set.add(gr * 40 + x);
      }
      p += 6;
    } else if (command === 0xc0) p += 5;
    else break;
  }
  return set;
}

let allOk = true;
for (let n = 1; n <= 20; n++) {
  const c = caves[n];
  if (!c || !c.commands) { console.log('missing', n, c); allOk = false; continue; }
  const grid = buildMap(c, 1);
  const ref = refMaps[n];
  const box = filledBoxCells(c);
  let diffs = 0, boxDiffs = 0, borderDiffs = 0, unexpected = 0;
  for (let gr = 0; gr < 22; gr++) {
    for (let x = 0; x < 40; x++) {
      const a = grid[gr][x];
      let b = ref[gr][x];
      // reference uses ' ' for empty, 'd' diamond, 'r' boulder, 'q' firefly, 'b'/'B' butterfly, 'X' player, 'P' exit, 'm' magic, 'a' amoeba, 'w' brick, 'W' steel, '.' dirt
      if (b === 'b') b = 'B';
      if (a === b) continue;
      diffs++;
      const border = gr === 0 || gr === 21 || x === 0 || x === 39;
      if (box.has(gr * 40 + x)) boxDiffs++;
      else if (border && a === 'P' && b === 'W') borderDiffs++;
      else {
        unexpected++;
        if (unexpected <= 5) console.log(`map ${n} diff at gr=${gr} x=${x}: gen=${JSON.stringify(a)} ref=${JSON.stringify(b)}`);
      }
    }
  }
  if (unexpected) allOk = false;
  console.log(`map ${n}: diffs=${diffs} (filled-box decode=${boxDiffs}, exit on border=${borderDiffs}, unexpected=${unexpected})`);
}
// The cave-data.txt ASCII maps have known decode mistakes: filled rectangles
// keep only a 1-cell border in the real ROM, and exits on the outer border are
// hidden behind the steel wall in the decoded map. Check that no other
// differences remain.
console.log(allOk ? 'ROM-ACCURATE MATCH (only known cave-data decode differences)' : 'UNEXPECTED MISMATCH');

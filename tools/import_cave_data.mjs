import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const txt = readFileSync(resolve(process.cwd(), 'cave-data.txt'), 'utf8');
const lines = txt.split(/\r?\n/);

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
    if (hex) for (const b of hex[1].trim().split(/\s+/)) c.commands.push(parseInt(b, 16));
  }
}
for (const k of Object.keys(caves)) {
  const c = caves[k];
  if (!c.randomElements) c.randomElements = [0, 0, 0, 0];
  if (!c.randomOdds) c.randomOdds = [0, 0, 0, 0];
  if (!c.commands) c.commands = [];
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

// Character representation used in the generated rows (difficulty 1 preview).
function charOfCode(code) {
  switch (code) {
    case 0x00: return ' ';
    case 0x01: return '.';
    case 0x02: return '#';
    case 0x03: return '%';
    case 0x04: case 0x05: return 'E';
    case 0x07: return 'X';
    case 0x08: case 0x09: case 0x0a: case 0x0b: return 'F';
    case 0x10: return 'O';
    case 0x14: return '*';
    case 0x25: case 0x26: case 0x27: case 0x28: case 0x38: return 'P';
    case 0x30: case 0x31: case 0x32: case 0x33: return 'B';
    case 0x3a: return 'A';
    default: return '.';
  }
}

const DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

function buildFullGrid(c, difficulty) {
  const seed = c.seeds[Math.max(0, Math.min(4, difficulty - 1))];
  const state = { seed1: seed, seed2: 0 };
  // cell codes on the 24x40 map; rows 2..23 are the cave.
  const map = Array.from({ length: 24 }, () => Array(40).fill(0x00));
  for (let row = 2; row < 24; row++) {
    for (let col = 0; col < 40; col++) {
      map[row][col] = 0x00;
    }
  }
  // Random fill rows 3..23, cols 0..39.
  for (let row = 3; row <= 23; row++) {
    for (let col = 0; col < 40; col++) {
      let cell = 0x01;
      const r = nextRandom(state);
      for (let k = 0; k < 4; k++) {
        if (r < c.randomOdds[k]) cell = c.randomElements[k];
      }
      map[row][col] = cell;
    }
  }
  // Steel border: 40 x 22 box at col 0, row 2.
  for (let col = 0; col < 40; col++) { map[2][col] = 0x07; map[23][col] = 0x07; }
  for (let row = 2; row < 24; row++) { map[row][0] = 0x07; map[row][39] = 0x07; }
  // Object commands.
  const cmd = c.commands;
  let p = 0;
  while (p < cmd.length) {
    const first = cmd[p];
    if (first === 0xff) break;
    const code = first & 0x3f;
    const command = first & 0xc0;
    if (command === 0x00) {
      const col = cmd[p + 1], row = cmd[p + 2];
      if (row >= 2 && row < 24 && col >= 0 && col < 40) map[row][col] = code;
      p += 3;
    } else if (command === 0x40) {
      const col = cmd[p + 1], row = cmd[p + 2], len = cmd[p + 3], dir = cmd[p + 4];
      const [dx, dy] = DIRS[dir];
      for (let k = 0; k < len; k++) {
        const x = col + dx * k, y = row + dy * k;
        if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code;
      }
      p += 5;
    } else if (command === 0x80) {
      const col = cmd[p + 1], row = cmd[p + 2], w = cmd[p + 3], h = cmd[p + 4], inner = cmd[p + 5];
      // Filled rectangle: outer code, then inner rectangle shrunk by 1 on each side.
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const x = col + xx, y = row + yy;
        if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code;
      }
      for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) {
        const x = col + xx, y = row + yy;
        if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = inner;
      }
      p += 6;
    } else if (command === 0xc0) {
      const col = cmd[p + 1], row = cmd[p + 2], w = cmd[p + 3], h = cmd[p + 4];
      // Rectangle edges only (same as OutputRect in the original ROM).
      for (let xx = 0; xx < w - 1; xx++) { const x = col + xx, y = row; if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code; }
      for (let yy = 0; yy < h - 1; yy++) { const x = col + w - 1, y = row + yy; if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code; }
      for (let xx = 0; xx < w - 1; xx++) { const x = col + w - 1 - xx, y = row + h - 1; if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code; }
      for (let yy = 0; yy < h - 1; yy++) { const x = col, y = row + h - 1 - yy; if (y >= 2 && y < 24 && x >= 0 && x < 40) map[y][x] = code; }
      p += 5;
    } else {
      throw new Error(`unknown command ${command}`);
    }
  }
  return map.map((r) => r.slice());
}

function previewRows(c, difficulty = 1) {
  const map = buildFullGrid(c, difficulty);
  // inner 20x38 (map rows 3..22, cols 1..38)
  const rows = [];
  for (let row = 3; row <= 22; row++) {
    let s = '';
    for (let col = 1; col <= 38; col++) s += charOfCode(map[row][col]);
    rows.push(s);
  }
  // For display keep player/exit visible if they sit on the outer border.
  const findCode = (codes) => {
    for (let row = 2; row < 24; row++) for (let col = 0; col < 40; col++) if (codes.includes(map[row][col])) return [col, row];
    return null;
  };
  const p = findCode([0x25, 0x38]);
  const e = findCode([0x04, 0x05]);
  const place = (pos, ch) => {
    if (!pos) return;
    const [col, row] = pos;
    if (col >= 1 && col <= 38 && row >= 3 && row <= 22) return; // already in rows
    const x = Math.max(0, Math.min(37, col === 0 ? 0 : col === 39 ? 37 : col - 1));
    const y = Math.max(0, Math.min(19, row === 2 ? 0 : row === 23 ? 19 : row - 3));
    rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
  };
  place(p, 'P');
  place(e, 'E');
  return rows;
}

function tsRows(rows, indent = '      ') {
  return rows.map((r) => `${indent}'${r.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`).join('\n');
}
const tuple = (arr) => `[${arr.join(', ')}]`;

const names = [
  ['Первый шаг', 'First Dig'],
  ['Каменные залы', 'Stone Halls'],
  ['Лабиринт', 'Labyrinth'],
  ['Бабочки', 'Butterflies'],
  ['Стражи', 'Guards'],
  ['Гнёзда светлячков', 'Firefly Dens'],
  ['Амёба', 'Amoeba'],
  ['Зачарованная стена', 'Enchanted Wall'],
  ['Жадность', 'Greed'],
  ['Тропы', 'Tracks'],
  ['Толпа', 'Crowd'],
  ['Стены', 'Walls'],
  ['Апокалипсис', 'Apocalypse'],
  ['Зигзаг', 'Zigzag'],
  ['Воронка', 'Funnel'],
  ['Волшебные шкатулки', 'Enchanted Boxes'],
];

const toHexList = (arr) => arr.map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(', ');

let cavesTs = `// AUTO-GENERATED from cave-data.txt by tools/import_cave_data.mjs.\n// Original Boulder Dash (C64) cave data. Do not edit manually.\nimport type { LevelDef } from '../game/simulation';\n\nexport const LEVELS: LevelDef[] = [\n`;
for (let i = 0; i < 16; i++) {
  const n = i + 1;
  const c = caves[n];
  const letter = String.fromCharCode(65 + i);
  const rows = previewRows(c, 1);
  const [ru, en] = names[i];
  cavesTs += `  {\n`;
  cavesTs += `    id: '${letter}',\n    letter: '${letter}',\n`;
  cavesTs += `    nameRu: '${ru}',\n    nameEn: '${en}',\n`;
  cavesTs += `    rows: [\n${tsRows(rows)}\n    ],\n`;
  cavesTs += `    required: ${tuple(c.required)},\n`;
  cavesTs += `    time: ${tuple(c.time)},\n`;
  cavesTs += `    diamondValue: ${c.diamondValue},\n`;
  cavesTs += `    extraDiamondValue: ${c.extraValue},\n`;
  cavesTs += `    magicTime: ${c.magicTime},\n`;
  cavesTs += `    seeds: ${tuple(c.seeds)},\n`;
  cavesTs += `    seed: ${c.seeds[0]},\n`;
  cavesTs += `    cave: {\n`;
  cavesTs += `      number: ${n},\n      seeds: ${tuple(c.seeds)},\n`;
  cavesTs += `      elements: [${toHexList(c.randomElements)}],\n`;
  cavesTs += `      odds: [${toHexList(c.randomOdds)}],\n`;
  cavesTs += `      commands: [${toHexList(c.commands)}],\n`;
  cavesTs += `    },\n`;
  cavesTs += `  },\n`;
}
cavesTs += `];\n`;
writeFileSync(resolve(process.cwd(), 'src/data/caves.ts'), cavesTs);

const imNames = [
  ['Интерлюдия: бабочки', 'Intermission: Butterflies'],
  ['Интерлюдия: волшебная стена', 'Intermission: Magic Wall'],
  ['Интерлюдия: светлячки', 'Intermission: Fireflies'],
  ['Интерлюдия: волшебные шкатулки', 'Intermission: Enchanted Boxes'],
];
let imTs = `// AUTO-GENERATED from cave-data.txt by tools/import_cave_data.mjs.\n// Original Boulder Dash (C64) intermission data. Do not edit manually.\nimport type { LevelDef } from '../game/simulation';\n\nexport const INTERMISSIONS: LevelDef[] = [\n`;
for (let i = 0; i < 4; i++) {
  const n = 17 + i;
  const c = caves[n];
  const rows = previewRows(c, 1);
  const [ru, en] = imNames[i];
  imTs += `  {\n`;
  imTs += `    id: 'I${i + 1}',\n    letter: '${'DHLP'[i]}',\n`;
  imTs += `    nameRu: '${ru}',\n    nameEn: '${en}',\n`;
  imTs += `    rows: [\n${tsRows(rows)}\n    ],\n`;
  imTs += `    required: ${tuple(c.required)},\n`;
  imTs += `    time: ${tuple(c.time)},\n`;
  imTs += `    diamondValue: ${c.diamondValue},\n`;
  imTs += `    extraDiamondValue: ${c.extraValue},\n`;
  imTs += `    magicTime: ${c.magicTime},\n`;
  imTs += `    seeds: ${tuple(c.seeds)},\n`;
  imTs += `    seed: ${c.seeds[0]},\n`;
  imTs += `    cave: {\n`;
  imTs += `      number: ${n},\n      seeds: ${tuple(c.seeds)},\n`;
  imTs += `      elements: [${toHexList(c.randomElements)}],\n`;
  imTs += `      odds: [${toHexList(c.randomOdds)}],\n`;
  imTs += `      commands: [${toHexList(c.commands)}],\n`;
  imTs += `    },\n`;
  imTs += `  },\n`;
}
imTs += `];\n`;
writeFileSync(resolve(process.cwd(), 'src/data/intermissions.ts'), imTs);
console.log('Generated caves.ts and intermissions.ts from cave-data.txt');

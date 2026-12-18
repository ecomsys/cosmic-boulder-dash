// Procedural sprite atlas: every tile and character is drawn by code (own artwork,
// no original Boulder Dash sprites, no pixel art). Cached per pixel size.

import { T } from '../game/tiles';

export interface SpriteSet {
  size: number; // px
  tile: Map<number, HTMLCanvasElement[]>;
}

function mk(size: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  return { c, g };
}

function hash(n: number): number {
  let x = (n | 0) + 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

function rnd(seed: number): () => number {
  let i = seed;
  return () => hash(i++);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ---------- Seamless dirt texture ----------
// Dirt is one continuous surface: a single wrapping texture is repeated over the
// whole dirt mask, so adjacent cells share the same pixels and have no seams.

function periodicNoise(px: number, period: number, seed: number): Float32Array {
  const out = new Float32Array(px * px);
  const lat = new Float32Array(period * period);
  for (let i = 0; i < period * period; i++) lat[i] = hash(seed * 131 + i * 17);
  const cell = px / period;
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  for (let y = 0; y < px; y++) {
    const gy = y / cell;
    const y0 = Math.floor(gy) % period;
    const y1 = (y0 + 1) % period;
    const fy = smooth(gy - Math.floor(gy));
    for (let x = 0; x < px; x++) {
      const gx = x / cell;
      const x0 = Math.floor(gx) % period;
      const x1 = (x0 + 1) % period;
      const fx = smooth(gx - Math.floor(gx));
      const a = lat[y0 * period + x0];
      const b = lat[y0 * period + x1];
      const c = lat[y1 * period + x0];
      const d = lat[y1 * period + x1];
      const top = a + (b - a) * fx;
      const bot = c + (d - c) * fx;
      out[y * px + x] = top + (bot - top) * fy;
    }
  }
  return out;
}

let dirtTileCache: HTMLCanvasElement | null = null;

/** Seamless 256px dirt sample (wraps on both axes, no border or tile edges). */
export function getDirtTile(): HTMLCanvasElement {
  if (dirtTileCache) return dirtTileCache;
  const px = 256;
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const g = c.getContext('2d')!;
  const img = g.createImageData(px, px);
  const d = img.data;
  const n1 = periodicNoise(px, 4, 11);
  const n2 = periodicNoise(px, 8, 23);
  const n3 = periodicNoise(px, 16, 37);
  const n4 = periodicNoise(px, 64, 53);
  for (let i = 0; i < px * px; i++) {
    const v = n1[i] * 0.42 + n2[i] * 0.3 + n3[i] * 0.2 + n4[i] * 0.08 - 0.5;
    d[i * 4] = 88 + v * 54;
    d[i * 4 + 1] = 60 + v * 40;
    d[i * 4 + 2] = 38 + v * 28;
    d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // Organic details drawn with wrap-around copies so the tile stays seamless.
  const rand = rnd(9182);
  const wrapped = (x: number, y: number, draw: () => void): void => {
    for (const ox of [-px, 0, px]) {
      for (const oy of [-px, 0, px]) {
        if (x + ox < -px * 0.15 || x + ox > px * 1.15 || y + oy < -px * 0.15 || y + oy > px * 1.15) continue;
        g.save();
        g.translate(x + ox, y + oy);
        draw();
        g.restore();
      }
    }
  };
  // soil crumbs
  for (let i = 0; i < 42; i++) {
    const x = rand() * px;
    const y = rand() * px;
    const r = px * (0.004 + rand() * 0.012);
    const light = rand() > 0.45;
    const rot = rand() * 3;
    wrapped(x, y, () => {
      g.fillStyle = light ? 'rgba(196,146,96,0.20)' : 'rgba(34,20,10,0.30)';
      g.beginPath();
      g.ellipse(0, 0, r * 1.25, r, rot, 0, Math.PI * 2);
      g.fill();
    });
  }
  // small stones with soft highlights
  for (let i = 0; i < 10; i++) {
    const x = rand() * px;
    const y = rand() * px;
    const r = px * (0.012 + rand() * 0.02);
    const rot = rand();
    wrapped(x, y, () => {
      g.fillStyle = 'rgba(26,16,9,0.32)';
      g.beginPath();
      g.ellipse(r * 0.15, r * 0.2, r * 1.2, r * 0.85, rot, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(132,108,88,0.62)';
      g.beginPath();
      g.ellipse(0, 0, r * 1.2, r * 0.85, rot, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(228,206,178,0.22)';
      g.beginPath();
      g.ellipse(-r * 0.3, -r * 0.3, r * 0.45, r * 0.28, rot, 0, Math.PI * 2);
      g.fill();
    });
  }
  dirtTileCache = c;
  return c;
}

function drawBoulder(g: CanvasRenderingContext2D, s: number, falling: boolean): void {
  // Fill the cell as much as the round silhouette allows (about 1% margin).
  const pad = s * 0.01;
  const w = s - pad * 2;
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(s * 0.5, s * 0.87, w * 0.42, w * 0.115, 0, 0, Math.PI * 2);
  g.fill();
  // rock silhouette with irregular bumpy outline
  g.beginPath();
  const cx = s * 0.5;
  const cy = s * 0.5;
  const R = w * 0.48;
  const bumps = [1.0, 0.93, 1.03, 0.95, 1.02, 0.94, 1.01, 0.92, 1.0, 0.96];
  for (let i = 0; i < bumps.length; i++) {
    const a = (i / bumps.length) * Math.PI * 2 - Math.PI * 0.6;
    const r = R * bumps[i];
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * 0.95;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  const grd = g.createRadialGradient(s * 0.36, s * 0.32, s * 0.05, s * 0.5, s * 0.55, R * 1.25);
  grd.addColorStop(0, '#9aa3b5');
  grd.addColorStop(0.35, '#6a7386');
  grd.addColorStop(0.75, '#434a5c');
  grd.addColorStop(1, '#252a38');
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = Math.max(1, s * 0.02);
  g.strokeStyle = 'rgba(18,20,30,0.75)';
  g.stroke();
  // top-left highlight
  g.fillStyle = 'rgba(220,230,255,0.22)';
  g.beginPath();
  g.ellipse(s * 0.38, s * 0.3, s * 0.2, s * 0.11, -0.6, 0, Math.PI * 2);
  g.fill();
  // cracks
  g.strokeStyle = 'rgba(20,24,36,0.55)';
  g.lineWidth = Math.max(1, s * 0.025);
  g.beginPath();
  g.moveTo(s * 0.58, s * 0.28);
  g.lineTo(s * 0.52, s * 0.45);
  g.lineTo(s * 0.62, s * 0.58);
  g.lineTo(s * 0.56, s * 0.74);
  g.stroke();
  g.beginPath();
  g.moveTo(s * 0.52, s * 0.45);
  g.lineTo(s * 0.36, s * 0.52);
  g.stroke();
  // small mineral flecks
  g.fillStyle = 'rgba(190,205,235,0.35)';
  for (let i = 0; i < 4; i++) {
    const a = hash(i * 31 + (falling ? 5 : 0)) * Math.PI * 2;
    const rr = R * (0.25 + hash(i * 7) * 0.5);
    g.beginPath();
    g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85, s * 0.022, 0, Math.PI * 2);
    g.fill();
  }
  if (falling) {
    g.strokeStyle = 'rgba(200,220,255,0.28)';
    g.lineWidth = Math.max(1, s * 0.03);
    g.beginPath();
    g.moveTo(s * 0.26, s * 0.05);
    g.lineTo(s * 0.26, s * 0.0);
    g.moveTo(s * 0.5, s * 0.04);
    g.lineTo(s * 0.5, s * 0.0);
    g.moveTo(s * 0.74, s * 0.05);
    g.lineTo(s * 0.74, s * 0.0);
    g.stroke();
  }
}

function drawDiamond(g: CanvasRenderingContext2D, s: number, falling: boolean): void {
  const cx = s * 0.5;
  // The gem touches all four cell edges (about 2.5% margin for the outline).
  const top = s * 0.025;
  const mid = s * 0.36;
  const bot = s * 0.975;
  const L = s * 0.025;
  const R = s * 0.975;
  // soft outer glow
  const glow = g.createRadialGradient(cx, s * 0.5, s * 0.05, cx, s * 0.5, s * 0.5);
  glow.addColorStop(0, 'rgba(90,230,255,0.32)');
  glow.addColorStop(1, 'rgba(90,230,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, s, s);
  // main gem body
  g.beginPath();
  g.moveTo(cx, top);
  g.lineTo(R, mid);
  g.lineTo(cx, bot);
  g.lineTo(L, mid);
  g.closePath();
  const grd = g.createLinearGradient(L, top, R, bot);
  grd.addColorStop(0, '#b8fbff');
  grd.addColorStop(0.3, '#4fd8f2');
  grd.addColorStop(0.65, '#1c9fd0');
  grd.addColorStop(1, '#0f5f95');
  g.fillStyle = grd;
  g.fill();
  g.strokeStyle = 'rgba(8,40,70,0.85)';
  g.lineWidth = Math.max(1, s * 0.025);
  g.stroke();
  // facets (offsets scaled with the larger gem to keep the same design)
  const facet = (pts: number[][], color: string): void => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  facet([[cx, top], [L + s * 0.127, mid], [cx, mid - s * 0.024], [cx - s * 0.095, mid - s * 0.097]], 'rgba(255,255,255,0.55)');
  facet([[cx, top], [R - s * 0.127, mid], [cx + s * 0.127, mid - s * 0.049], [cx + s * 0.079, mid - s * 0.122]], 'rgba(190,250,255,0.45)');
  facet([[L + s * 0.127, mid], [cx, bot], [cx - s * 0.063, mid + s * 0.061]], 'rgba(10,80,130,0.45)');
  facet([[R - s * 0.127, mid], [cx, bot], [cx + s * 0.095, mid + s * 0.073]], 'rgba(10,60,110,0.35)');
  // inner crack highlight lines
  g.strokeStyle = 'rgba(230,255,255,0.5)';
  g.lineWidth = Math.max(1, s * 0.018);
  g.beginPath();
  g.moveTo(cx, top + s * 0.024);
  g.lineTo(cx, mid - s * 0.024);
  g.moveTo(L + s * 0.127, mid);
  g.lineTo(R - s * 0.127, mid);
  g.stroke();
  // specular sparkle
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.ellipse(cx - s * 0.206, mid - s * 0.073, s * 0.055, s * 0.095, -0.5, 0, Math.PI * 2);
  g.fill();
  if (falling) {
    g.strokeStyle = 'rgba(190,250,255,0.4)';
    g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath();
    g.moveTo(cx - s * 0.317, s * 0.05);
    g.lineTo(cx - s * 0.317, s * 0.0);
    g.moveTo(cx + s * 0.317, s * 0.05);
    g.lineTo(cx + s * 0.317, s * 0.0);
    g.stroke();
  }
}

function drawBrick(g: CanvasRenderingContext2D, s: number): void {
  g.fillStyle = '#2c2622';
  g.fillRect(0, 0, s, s);
  const rows = 4;
  const bh = s / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : -s * 0.25;
    for (let c = -1; c < 3; c++) {
      const x = c * s * 0.5 + offset + s * 0.02;
      const y = r * bh + s * 0.02;
      const w = s * 0.5 - s * 0.04;
      const h = bh - s * 0.04;
      const t = hash(r * 13 + c * 7 + 3);
      const grd = g.createLinearGradient(x, y, x, y + h);
      grd.addColorStop(0, t > 0.5 ? '#8a6a55' : '#7c6050');
      grd.addColorStop(0.5, '#6b5142');
      grd.addColorStop(1, '#4b382e');
      g.fillStyle = grd;
      roundRect(g, x, y, w, h, s * 0.035);
      g.fill();
      g.fillStyle = 'rgba(255,225,190,0.13)';
      g.fillRect(x + s * 0.03, y + s * 0.02, w - s * 0.06, Math.max(1, s * 0.025));
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x + s * 0.03, y + h - s * 0.035, w - s * 0.06, Math.max(1, s * 0.025));
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.4)';
  g.lineWidth = Math.max(1, s * 0.025);
  g.strokeRect(0.5, 0.5, s - 1, s - 1);
}

function drawSteel(g: CanvasRenderingContext2D, s: number): void {
  const grd = g.createLinearGradient(0, 0, s, s);
  grd.addColorStop(0, '#4a5366');
  grd.addColorStop(0.5, '#333b4c');
  grd.addColorStop(1, '#232a38');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  // panel bevel
  g.strokeStyle = 'rgba(170,190,225,0.25)';
  g.lineWidth = Math.max(1, s * 0.035);
  g.beginPath();
  g.moveTo(s * 0.08, s * 0.92);
  g.lineTo(s * 0.08, s * 0.08);
  g.lineTo(s * 0.92, s * 0.08);
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.beginPath();
  g.moveTo(s * 0.92, s * 0.08);
  g.lineTo(s * 0.92, s * 0.92);
  g.lineTo(s * 0.08, s * 0.92);
  g.stroke();
  // rivets
  for (const [rx, ry] of [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78]]) {
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.arc(s * rx, s * ry + s * 0.025, s * 0.055, 0, Math.PI * 2);
    g.fill();
    const rg = g.createRadialGradient(s * rx - s * 0.02, s * ry - s * 0.02, 0, s * rx, s * ry, s * 0.06);
    rg.addColorStop(0, '#aab6cf');
    rg.addColorStop(1, '#4d5870');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(s * rx, s * ry, s * 0.05, 0, Math.PI * 2);
    g.fill();
  }
  // subtle scratch
  g.strokeStyle = 'rgba(200,215,245,0.12)';
  g.lineWidth = Math.max(1, s * 0.02);
  g.beginPath();
  g.moveTo(s * 0.3, s * 0.55);
  g.lineTo(s * 0.6, s * 0.4);
  g.stroke();
}

function drawMagic(g: CanvasRenderingContext2D, s: number): void {
  const grd = g.createLinearGradient(0, 0, s, s);
  grd.addColorStop(0, '#4a2f78');
  grd.addColorStop(0.5, '#36225c');
  grd.addColorStop(1, '#231643');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  // crystal veins
  g.strokeStyle = 'rgba(190,140,255,0.55)';
  g.lineWidth = Math.max(1, s * 0.03);
  g.beginPath();
  g.moveTo(s * 0.16, s * 0.82);
  g.lineTo(s * 0.34, s * 0.5);
  g.lineTo(s * 0.26, s * 0.3);
  g.moveTo(s * 0.34, s * 0.5);
  g.lineTo(s * 0.66, s * 0.4);
  g.lineTo(s * 0.82, s * 0.18);
  g.moveTo(s * 0.66, s * 0.4);
  g.lineTo(s * 0.78, s * 0.76);
  g.stroke();
  // central rune diamond
  g.fillStyle = 'rgba(220,180,255,0.85)';
  g.beginPath();
  g.moveTo(s * 0.5, s * 0.3);
  g.lineTo(s * 0.62, s * 0.5);
  g.lineTo(s * 0.5, s * 0.7);
  g.lineTo(s * 0.38, s * 0.5);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(50,25,90,0.9)';
  g.beginPath();
  g.arc(s * 0.5, s * 0.5, s * 0.045, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(215,185,255,0.35)';
  g.lineWidth = Math.max(1, s * 0.03);
  g.strokeRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88);
}

function drawExit(g: CanvasRenderingContext2D, s: number, open: boolean): void {
  // stone frame fills the cell (about 3% margin for the outline)
  g.fillStyle = '#2a2f3d';
  roundRect(g, s * 0.03, s * 0.03, s * 0.94, s * 0.94, s * 0.1);
  g.fill();
  const frame = g.createLinearGradient(0, 0, s, s);
  frame.addColorStop(0, open ? '#5f8f9a' : '#6e6878');
  frame.addColorStop(1, open ? '#264c58' : '#3a3546');
  g.strokeStyle = frame;
  g.lineWidth = Math.max(1.5, s * 0.06);
  g.stroke();
  // portal
  const cx = s * 0.5;
  const cy = s * 0.52;
  const grd = g.createRadialGradient(cx, cy, s * 0.02, cx, cy, s * 0.36);
  if (open) {
    grd.addColorStop(0, '#eaffff');
    grd.addColorStop(0.35, '#5ff2d0');
    grd.addColorStop(0.75, '#1d7f96');
    grd.addColorStop(1, '#0b2b3c');
  } else {
    grd.addColorStop(0, '#5a2430');
    grd.addColorStop(0.5, '#31141d');
    grd.addColorStop(1, '#140a10');
  }
  g.fillStyle = grd;
  g.beginPath();
  g.ellipse(cx, cy, s * 0.32, s * 0.37, 0, 0, Math.PI * 2);
  g.fill();
  if (open) {
    // spiral swirl lines
    g.strokeStyle = 'rgba(230,255,250,0.75)';
    g.lineWidth = Math.max(1, s * 0.035);
    g.beginPath();
    for (let a = 0; a < Math.PI * 3; a += 0.2) {
      const r = s * 0.03 + a * s * 0.028;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * 0.95;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  } else {
    // locked runes
    g.strokeStyle = 'rgba(220,120,130,0.5)';
    g.lineWidth = Math.max(1, s * 0.04);
    g.beginPath();
    g.moveTo(cx, cy - s * 0.14);
    g.lineTo(cx, cy + s * 0.14);
    g.moveTo(cx - s * 0.1, cy);
    g.lineTo(cx + s * 0.1, cy);
    g.stroke();
  }
}

function drawFirefly(g: CanvasRenderingContext2D, s: number, frame: number): void {
  const cx = s * 0.5;
  const cy = s * 0.52;
  const flap = Math.sin((frame / 3) * Math.PI);
  // warm glow
  const glow = g.createRadialGradient(cx, cy, s * 0.02, cx, cy, s * 0.5);
  glow.addColorStop(0, 'rgba(255,190,60,0.55)');
  glow.addColorStop(0.5, 'rgba(255,120,20,0.18)');
  glow.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, s, s);
  // wings of light
  const wingW = s * (0.2 + 0.12 * flap);
  g.fillStyle = 'rgba(255,238,180,0.55)';
  g.beginPath();
  g.ellipse(cx - s * 0.16, cy - s * 0.12, wingW, s * 0.19, -0.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,225,150,0.45)';
  g.beginPath();
  g.ellipse(cx + s * 0.16, cy - s * 0.12, wingW, s * 0.19, 0.5, 0, Math.PI * 2);
  g.fill();
  // body core
  const body = g.createRadialGradient(cx - s * 0.04, cy - s * 0.06, s * 0.02, cx, cy, s * 0.24);
  body.addColorStop(0, '#fff6c0');
  body.addColorStop(0.4, '#ffc83d');
  body.addColorStop(0.8, '#e46a12');
  body.addColorStop(1, '#5a2208');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(cx, cy, s * 0.2, s * 0.24, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(60,25,5,0.8)';
  g.lineWidth = Math.max(1, s * 0.03);
  g.stroke();
  // head
  g.fillStyle = '#2c1a12';
  g.beginPath();
  g.arc(cx, cy - s * 0.22, s * 0.095, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,220,120,0.9)';
  g.beginPath();
  g.arc(cx - s * 0.03, cy - s * 0.24, s * 0.025, 0, Math.PI * 2);
  g.fill();
  // antennae
  g.strokeStyle = '#3a2418';
  g.lineWidth = Math.max(1, s * 0.022);
  g.beginPath();
  g.moveTo(cx - s * 0.03, cy - s * 0.29);
  g.quadraticCurveTo(cx - s * 0.12, cy - s * 0.4, cx - s * 0.14, cy - s * 0.44);
  g.moveTo(cx + s * 0.03, cy - s * 0.29);
  g.quadraticCurveTo(cx + s * 0.12, cy - s * 0.4, cx + s * 0.14, cy - s * 0.44);
  g.stroke();
  // glowing segments
  g.fillStyle = 'rgba(255,250,200,0.75)';
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.arc(cx + i * s * 0.075, cy + i * i * s * 0.04, s * 0.032, 0, Math.PI * 2);
    g.fill();
  }
}

function drawButterfly(g: CanvasRenderingContext2D, s: number, frame: number): void {
  const cx = s * 0.5;
  const cy = s * 0.5;
  const flap = Math.sin((frame / 3) * Math.PI);
  const open = 0.55 + 0.45 * Math.abs(flap);
  const glow = g.createRadialGradient(cx, cy, s * 0.02, cx, cy, s * 0.5);
  glow.addColorStop(0, 'rgba(235,110,255,0.35)');
  glow.addColorStop(1, 'rgba(190,60,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, s, s);
  // upper wings
  const wing = (sx: number, upper: boolean): void => {
    const w = s * 0.34 * open;
    const h = upper ? s * 0.28 : s * 0.22;
    const ox = cx + sx * s * 0.03;
    const oy = cy + (upper ? -s * 0.03 : s * 0.07);
    const grd = g.createLinearGradient(ox, oy, ox + sx * w, oy + (upper ? -h : h));
    grd.addColorStop(0, '#ff9af0');
    grd.addColorStop(0.5, '#c14ae8');
    grd.addColorStop(1, '#5b1c9a');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(ox, oy);
    g.bezierCurveTo(ox + sx * w * 0.5, oy - (upper ? h * 1.4 : h * 0.2), ox + sx * w * 1.2, oy - (upper ? h * 0.9 : -h * 0.5), ox + sx * w, oy + (upper ? -h * 0.55 : h * 0.55));
    g.bezierCurveTo(ox + sx * w * 0.8, oy + (upper ? h * 0.35 : h * 1.2), ox + sx * w * 0.3, oy + h * 0.5, ox, oy);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(45,15,80,0.8)';
    g.lineWidth = Math.max(1, s * 0.028);
    g.stroke();
    // wing spots
    g.fillStyle = 'rgba(255,235,170,0.85)';
    g.beginPath();
    g.arc(ox + sx * w * 0.62, oy - (upper ? h * 0.42 : -h * 0.42), s * 0.05, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(90,25,140,0.8)';
    g.beginPath();
    g.arc(ox + sx * w * 0.62, oy - (upper ? h * 0.42 : -h * 0.42), s * 0.022, 0, Math.PI * 2);
    g.fill();
  };
  wing(-1, true); wing(1, true); wing(-1, false); wing(1, false);
  // body
  const body = g.createLinearGradient(cx - s * 0.05, cy - s * 0.25, cx + s * 0.05, cy + s * 0.25);
  body.addColorStop(0, '#4a2b58');
  body.addColorStop(0.5, '#24122e');
  body.addColorStop(1, '#140a1c');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(cx, cy + s * 0.02, s * 0.06, s * 0.22, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a1636';
  g.beginPath();
  g.arc(cx, cy - s * 0.22, s * 0.07, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,220,140,0.9)';
  g.beginPath();
  g.arc(cx - s * 0.03, cy - s * 0.24, s * 0.022, 0, Math.PI * 2);
  g.arc(cx + s * 0.03, cy - s * 0.24, s * 0.022, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#2a1636';
  g.lineWidth = Math.max(1, s * 0.024);
  g.beginPath();
  g.moveTo(cx - s * 0.03, cy - s * 0.28);
  g.quadraticCurveTo(cx - s * 0.14, cy - s * 0.42, cx - s * 0.16, cy - s * 0.42);
  g.moveTo(cx + s * 0.03, cy - s * 0.28);
  g.quadraticCurveTo(cx + s * 0.14, cy - s * 0.42, cx + s * 0.16, cy - s * 0.42);
  g.stroke();
}

function drawAmoeba(g: CanvasRenderingContext2D, s: number, frame: number): void {
  const t = (frame / 4) * Math.PI * 2;
  const cx = s * 0.5;
  const cy = s * 0.5;
  const R = s * 0.44;
  const glow = g.createRadialGradient(cx, cy, s * 0.05, cx, cy, s * 0.52);
  glow.addColorStop(0, 'rgba(120,255,150,0.28)');
  glow.addColorStop(1, 'rgba(60,200,110,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, s, s);
  g.beginPath();
  const pts = 14;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wobble = 1 + 0.07 * Math.sin(a * 3 + t) + 0.04 * Math.cos(a * 5 - t * 1.3);
    const x = cx + Math.cos(a) * R * wobble;
    const y = cy + Math.sin(a) * R * wobble * 0.94;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  const grd = g.createRadialGradient(cx - s * 0.12, cy - s * 0.14, s * 0.05, cx, cy, R * 1.1);
  grd.addColorStop(0, 'rgba(190,255,150,0.92)');
  grd.addColorStop(0.45, 'rgba(74,214,104,0.9)');
  grd.addColorStop(0.85, 'rgba(26,130,74,0.9)');
  grd.addColorStop(1, 'rgba(10,74,50,0.92)');
  g.fillStyle = grd;
  g.fill();
  g.strokeStyle = 'rgba(8,60,36,0.7)';
  g.lineWidth = Math.max(1, s * 0.03);
  g.stroke();
  // bubbles
  for (let i = 0; i < 3; i++) {
    const a = t + i * 2.1;
    const bx = cx + Math.cos(a) * s * 0.18;
    const by = cy + Math.sin(a * 1.3) * s * 0.16;
    g.fillStyle = 'rgba(220,255,210,0.35)';
    g.beginPath();
    g.arc(bx, by, s * (0.045 + 0.015 * Math.sin(t + i)), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(20,90,50,0.5)';
    g.lineWidth = Math.max(1, s * 0.02);
    g.stroke();
  }
  // nuclei
  g.fillStyle = 'rgba(20,80,45,0.55)';
  g.beginPath();
  g.arc(cx + s * 0.06, cy - s * 0.02, s * 0.075, 0, Math.PI * 2);
  g.fill();
}

function drawExplosion(g: CanvasRenderingContext2D, s: number, frame: number): void {
  const cx = s * 0.5;
  const cy = s * 0.5;
  const p = frame / 3; // 0..1
  const R = s * (0.3 + 0.22 * p);
  const glow = g.createRadialGradient(cx, cy, s * 0.03, cx, cy, s * 0.55);
  glow.addColorStop(0, 'rgba(255,245,190,0.95)');
  glow.addColorStop(0.35, 'rgba(255,170,50,0.8)');
  glow.addColorStop(0.7, 'rgba(230,70,20,0.4)');
  glow.addColorStop(1, 'rgba(120,20,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, s, s);
  // star burst
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + p * 0.5;
    const rr = i % 2 === 0 ? R : R * 0.55;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, R);
  grd.addColorStop(0, frame >= 2 ? 'rgba(120,40,10,0.7)' : '#fff8d0');
  grd.addColorStop(0.5, '#ffb03a');
  grd.addColorStop(1, 'rgba(200,40,10,0.25)');
  g.fillStyle = grd;
  g.fill();
  // sparks
  g.fillStyle = 'rgba(255,235,160,0.9)';
  for (let i = 0; i < 5; i++) {
    const a = i * 1.7 + p * 2;
    const rr = R * (0.75 + 0.25 * hash(i + frame * 7));
    g.beginPath();
    g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s * 0.035 * (1 - p * 0.5), 0, Math.PI * 2);
    g.fill();
  }
}

export function buildSprites(size: number): SpriteSet {
  const s = Math.max(8, Math.round(size));
  const tile = new Map<number, HTMLCanvasElement[]>();
  const add = (t: number, n: number, fn: (g: CanvasRenderingContext2D, i: number) => void): void => {
    const arr: HTMLCanvasElement[] = [];
    for (let i = 0; i < n; i++) {
      const { c, g } = mk(s);
      fn(g, i);
      arr.push(c);
    }
    tile.set(t, arr);
  };
  add(T.BOULDER, 1, (g) => drawBoulder(g, s, false));
  add(T.BOULDER_FALL, 1, (g) => drawBoulder(g, s, true));
  add(T.DIAMOND, 1, (g) => drawDiamond(g, s, false));
  add(T.DIAMOND_FALL, 1, (g) => drawDiamond(g, s, true));
  add(T.WALL, 1, (g) => drawBrick(g, s));
  add(T.STEEL, 1, (g) => drawSteel(g, s));
  add(T.MAGIC, 1, (g) => drawMagic(g, s));
  add(T.EXIT, 2, (g, i) => drawExit(g, s, i === 1));
  add(T.FIREFLY, 4, (g, i) => drawFirefly(g, s, i));
  add(T.BUTTERFLY, 4, (g, i) => drawButterfly(g, s, i));
  add(T.AMOEBA, 6, (g, i) => drawAmoeba(g, s * 1.06, i));
  add(T.EXPLOSION, 4, (g, i) => drawExplosion(g, s * 1.1, i));
  return { size: s, tile };
}

const cache = new Map<number, SpriteSet>();

export function getSprites(size: number): SpriteSet {
  const key = Math.max(8, Math.round(size));
  let set = cache.get(key);
  if (!set) {
    set = buildSprites(key);
    if (cache.size > 5) cache.clear();
    cache.set(key, set);
  }
  return set;
}

/** Own design of Rockford: a cave explorer with a headlamp helmet and backpack. */
export function drawRockford(
  g: CanvasRenderingContext2D,
  s: number,
  time: number,
  dir: number,
  moving: boolean,
  dead: boolean,
  digging = false,
  idle = false
): void {
  const cx = s * 0.5;
  // Visual scale only: the logical cell, collider and speed are unchanged.
  const visualScale = 1.12;
  // Idle: gentle breathing / body sway, no grid change.
  const idleBody = idle ? Math.sin(time * 1.2) * s * 0.015 : 0;
  const idleHead = idle ? Math.sin(time * 0.7) * 0.12 : 0;
  const tapCycle = idle ? time % 4 : 0;
  const footTap = idle && tapCycle < 0.25 ? Math.sin((tapCycle / 0.25) * Math.PI) * s * 0.03 : 0;
  // Centre chosen so the figure fits the cell height and the boots reach the surface.
  const cy = s * 0.559 + idleBody;
  g.save();
  g.translate(cx, cy);
  g.scale(visualScale, visualScale);
  if (dead) g.rotate(Math.min(1, time * 2) * 0.9);
  // One full walk cycle lasts 0.2 s = two 100 ms logic ticks: each tick is one
  // footfall, in step with the step sound played on every move tick.
  const stride = moving ? Math.sin(time * Math.PI * 10) : 0;
  const bob = moving ? Math.abs(Math.sin(time * Math.PI * 10)) * s * 0.03 : Math.sin(time * 2.2) * s * 0.012;
  g.translate(0, -bob);
  const unit = s / 100;
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(0, 36.5 * unit, 22 * unit, 2.5 * unit, 0, 0, Math.PI * 2);
  g.fill();
  // backpack (behind body)
  g.fillStyle = '#5a3b22';
  roundRect(g, -23 * unit, -8 * unit, 12 * unit, 24 * unit, 4 * unit);
  g.fill();
  g.fillStyle = '#8a5c33';
  roundRect(g, -21 * unit, -5 * unit, 8 * unit, 12 * unit, 3 * unit);
  g.fill();
  // legs & boots
  const legSwing = stride * 7 * unit;
  g.fillStyle = '#2c3648';
  roundRect(g, -12 * unit - legSwing, 18 * unit, 10 * unit, 16 * unit, 4 * unit);
  g.fill();
  roundRect(g, 2 * unit + legSwing, 18 * unit - footTap, 10 * unit, 16 * unit, 4 * unit);
  g.fill();
  g.fillStyle = '#6b4526';
  roundRect(g, -15 * unit - legSwing, 30 * unit, 14 * unit, 8 * unit, 3 * unit);
  g.fill();
  roundRect(g, 1 * unit + legSwing, 30 * unit - footTap, 14 * unit, 8 * unit, 3 * unit);
  g.fill();
  // body: teal expedition jacket
  const jacket = g.createLinearGradient(-18 * unit, -12 * unit, 18 * unit, 24 * unit);
  jacket.addColorStop(0, '#3fb7ac');
  jacket.addColorStop(0.5, '#22867f');
  jacket.addColorStop(1, '#134f52');
  g.fillStyle = jacket;
  roundRect(g, -18 * unit, -12 * unit, 36 * unit, 34 * unit, 10 * unit);
  g.fill();
  g.strokeStyle = 'rgba(8,40,40,0.7)';
  g.lineWidth = 2 * unit;
  g.stroke();
  // belt + buckle
  g.fillStyle = '#3a2a1a';
  g.fillRect(-18 * unit, 12 * unit, 36 * unit, 6 * unit);
  g.fillStyle = '#e8c25a';
  roundRect(g, -5 * unit, 11.5 * unit, 10 * unit, 7 * unit, 2 * unit);
  g.fill();
  // arms (left only here; right arm is drawn with the shovel below)
  const armSwing = stride * 6 * unit;
  g.fillStyle = '#2b9a92';
  roundRect(g, -27 * unit, -8 * unit + armSwing, 10 * unit, 24 * unit, 5 * unit);
  g.fill();
  g.fillStyle = '#d9a066';
  g.beginPath();
  g.arc(-22 * unit, 16 * unit + armSwing, 5 * unit, 0, Math.PI * 2);
  g.fill();
  // head & face (idle: subtle head turn)
  g.save();
  if (idle) g.rotate(idleHead);
  g.fillStyle = '#e8b27a';
  g.beginPath();
  g.arc(0, -22 * unit, 13 * unit, 0, Math.PI * 2);
  g.fill();
  // helmet
  const helm = g.createLinearGradient(-14 * unit, -40 * unit, 14 * unit, -18 * unit);
  helm.addColorStop(0, '#ffd766');
  helm.addColorStop(0.5, '#e0a12c');
  helm.addColorStop(1, '#9c6412');
  g.fillStyle = helm;
  g.beginPath();
  g.arc(0, -26 * unit, 15 * unit, Math.PI, 0);
  g.lineTo(15 * unit, -22 * unit);
  g.lineTo(-15 * unit, -22 * unit);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(80,45,5,0.8)';
  g.lineWidth = 2 * unit;
  g.stroke();
  // headlamp
  const lampX = dir === 3 ? -11 * unit : dir === 1 ? 11 * unit : 0;
  g.fillStyle = '#3a4760';
  g.beginPath();
  g.arc(lampX, -32 * unit, 5.5 * unit, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff6b0';
  g.beginPath();
  g.arc(lampX, -32 * unit, 3.2 * unit, 0, Math.PI * 2);
  g.fill();
  // lamp beam glow
  const lg = g.createRadialGradient(lampX, -32 * unit, 1, lampX, -32 * unit, 15 * unit);
  lg.addColorStop(0, 'rgba(255,244,180,0.55)');
  lg.addColorStop(1, 'rgba(255,244,180,0)');
  g.fillStyle = lg;
  g.beginPath();
  g.arc(lampX, -32 * unit, 15 * unit, 0, Math.PI * 2);
  g.fill();
  // eyes (direction-aware)
  const eyeShift = dir === 3 ? -3 : dir === 1 ? 3 : 0;
  g.fillStyle = '#241a14';
  g.beginPath();
  if (dir === 0) {
    g.arc(-4 * unit, -21 * unit, 2.1 * unit, 0, Math.PI * 2);
    g.arc(4 * unit, -21 * unit, 2.1 * unit, 0, Math.PI * 2);
  } else {
    g.arc(eyeShift - 3 * unit, -21 * unit, 2.1 * unit, 0, Math.PI * 2);
    g.arc(eyeShift + 4 * unit, -21 * unit, 2.1 * unit, 0, Math.PI * 2);
  }
  g.fill();
  // moustache / smile
  g.strokeStyle = '#6b3d22';
  g.lineWidth = 2 * unit;
  g.beginPath();
  g.arc(eyeShift, -16 * unit, 5 * unit, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.restore();
  // Shovel + its arm: an active tool, not a shoulder ornament.
  // Horizontal movement keeps the shovel in the trailing (back) hand: moving
  // left -> right hand (sx=+1), moving right -> left hand (sx=-1). Other
  // directions keep the right hand so the change of side is unambiguous.
  const sx = dir === 1 ? -1 : 1;
  // Base angle points the blade in the direction Rockford is moving/digging.
  // The unrotated sprite has the blade pointing up, so: up=0, right=90, down=180, left=-90.
  const baseAngles = [ 0, Math.PI / 2, Math.PI, -Math.PI / 2 ];
  const baseAngle = baseAngles[dir] ?? 0;
  // Dig cycle: lift -> strike down -> return (only while actually digging).
  let swing = idle ? 0.1 + Math.sin(time * 1.5) * 0.06 : 0.15; // resting tilt
  let armLift = 0;
  if (digging) {
    const p = (time * 10) % 1; // one cycle per 100 ms tick
    if (p < 0.3) {
      swing = 0.15 - (p / 0.3) * 0.7;
      armLift = -(p / 0.3) * 6 * unit;
    } else if (p < 0.7) {
      swing = -0.55 + ((p - 0.3) / 0.4) * 1.3;
      armLift = -6 * unit + ((p - 0.3) / 0.4) * 10 * unit;
    } else {
      swing = 0.75 - ((p - 0.7) / 0.3) * 0.75;
      armLift = 4 * unit - ((p - 0.7) / 0.3) * 4 * unit;
    }
  } else if (moving) {
    // carry the shovel at the side while walking
    swing = 0.18 + Math.sin(time * Math.PI * 10) * 0.1;
    armLift = Math.sin(time * Math.PI * 10) * 2 * unit;
  }
  // Vertical placement tuned per movement direction to keep the blade inside the cell.
  let baseHandY = 12;
  if (dir === 0) baseHandY = 9;
  else if (dir === 2) baseHandY = 6;
  const handX = sx * 18 * unit;
  const handY = baseHandY * unit + armLift;
  // swinging arm on the side opposite the shovel
  const swingCenter = -sx * 22 * unit;
  g.fillStyle = '#2b9a92';
  roundRect(g, swingCenter - 5 * unit, -8 * unit + armSwing, 10 * unit, 24 * unit, 5 * unit);
  g.fill();
  g.fillStyle = '#d9a066';
  g.beginPath();
  g.arc(swingCenter, 16 * unit + armSwing, 5 * unit, 0, Math.PI * 2);
  g.fill();
  // shovel arm (moves with the shovel)
  g.fillStyle = '#2b9a92';
  roundRect(g, sx * 13 * unit, -8 * unit + armLift, 10 * unit, 24 * unit, 5 * unit);
  g.fill();
  g.fillStyle = '#d9a066';
  g.beginPath();
  g.arc(handX + sx * 2 * unit, handY + 2 * unit, 5 * unit, 0, Math.PI * 2);
  g.fill();
  // shovel group, pivoting at the hand, blade points in the dig direction
  g.save();
  g.translate(handX, handY);
  g.rotate(baseAngle + swing);
  // handle (from hand up to the blade)
  g.fillStyle = '#7a5a36';
  roundRect(g, -2 * unit, -20 * unit, 4 * unit, 20 * unit, 2 * unit);
  g.fill();
  g.fillStyle = '#5a4024';
  roundRect(g, -1 * unit, -20 * unit, 2 * unit, 20 * unit, 1 * unit);
  g.fill();
  // grip (at the hand)
  g.fillStyle = '#3a2a1a';
  roundRect(g, -4 * unit, -2 * unit, 8 * unit, 5 * unit, 2 * unit);
  g.fill();
  // blade (at the far end, pointing in the dig direction)
  g.fillStyle = '#9aa4b8';
  g.beginPath();
  g.moveTo(-6 * unit, -20 * unit);
  g.lineTo(6 * unit, -20 * unit);
  g.lineTo(4 * unit, -28 * unit);
  g.lineTo(-4 * unit, -28 * unit);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(30,36,50,0.7)';
  g.lineWidth = Math.max(1, s * 0.02);
  g.stroke();
  g.fillStyle = 'rgba(220,230,255,0.25)';
  g.beginPath();
  g.moveTo(-3 * unit, -21 * unit);
  g.lineTo(3 * unit, -21 * unit);
  g.lineTo(2 * unit, -26 * unit);
  g.lineTo(-2 * unit, -26 * unit);
  g.closePath();
  g.fill();
  g.restore();
  g.restore();
}

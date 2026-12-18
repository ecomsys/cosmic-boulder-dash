// Canvas renderer: game arena with smooth scrolling camera, stone frame, starfield
// outside the map, particles, animated menu backdrop and real cave thumbnails.
// Purely visual: never mutates simulation state.

import { T, DX, DY, isEnemy, isBoulder, isDiamond, CHAR_TO_TILE } from '../game/tiles';
import { getSprites, getDirtTile, drawRockford, type SpriteSet } from './sprites';
import { W, H, VIEW_W, VIEW_H, EXPL_TTL, type GameState, type LevelDef, type SimMove } from '../game/simulation';

export type QualityLevel = 'low' | 'medium' | 'high';

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  drift: number;
}

interface Particle {
  x: number; // cell units
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  glow: boolean;
  /** Centre of the cell that spawned this particle (cell units). */
  homeX?: number;
  homeY?: number;
}

/** Pure interpolation of a moving object inside one logic tick: alpha 0 = source, 1 = target. */
export function moveVisual(mv: SimMove, alpha: number): { x: number; y: number } {
  const a = Math.max(0, Math.min(1, alpha));
  return { x: mv.fx + (mv.tx - mv.fx) * a, y: mv.fy + (mv.ty - mv.fy) * a };
}

/** Project arena cell coordinates to screen pixels (same formula as drawParticles). */
export function projectParticle(
  x: number, y: number, tile: number, camX: number, camY: number, viewX: number, viewY: number
): { x: number; y: number } {
  return { x: viewX + x * tile - camX, y: viewY + y * tile - camY };
}

export interface GameDrawOpts {
  time: number; // world animation time (frozen on pause)
  dt: number; // real seconds since previous frame (for camera smoothing; 0 while paused)
  sim: GameState | null;
  zoom: number;
  quality: QualityLevel;
  smoothMotion: boolean;
  moving: boolean;
  paused: boolean;
  /** Progress inside the current logic tick (0..1) for moving-object interpolation. */
  tickAlpha?: number;
  snapCamera?: boolean;
}

function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  dpr = 1;
  private stars: Star[] = [];
  private sprites: SpriteSet | null = null;
  private spriteKey = 0;
  // camera in arena pixels
  private camX = 0;
  private camY = 0;
  private camInit = false;
  private lastSimRef: GameState | null = null;
  private digTick = -1;
  private digPending = false;
  private lastMoveTime = 0;
  private particles: Particle[] = [];
  private hudHeight = 56;
  private dirtPattern: CanvasPattern | null = null;
  private lastZoom = 1;
  private lastLayout: ReturnType<Renderer['computeLayout']> | null = null;
  private lastSim: GameState | null = null;
  private lastTickAlpha = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.resize();
  }

  setHudHeight(h: number): void {
    this.hudHeight = h;
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.stars = [];
    const count = Math.round((this.width * this.height) / 26000);
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.4 + Math.random() * 1.3,
        phase: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 1.4,
        drift: (Math.random() - 0.5) * 0.006,
      });
    }
    this.dirtPattern = null;
  }

  debugCamera(): { x: number; y: number } {
    return { x: this.camX, y: this.camY };
  }

  /** QA hook: current visual (interpolated) positions of moving objects, in screen pixels. */
  debugMoving(): Array<{ kind: string; roll: boolean; alpha: number; x: number; y: number; fromX: number; fromY: number; toX: number; toY: number; tile: number }> {
    const sim = this.lastSim;
    const lay = this.lastLayout ?? this.computeLayout(this.lastZoom);
    if (!sim) return [];
    return sim.moves.map((mv) => {
      const pos = moveVisual(mv, this.lastTickAlpha);
      const project = (cx: number, cy: number): { x: number; y: number } =>
        projectParticle(cx + 0.5, cy + 0.5, lay.tile, this.camX, this.camY, lay.viewX, lay.viewY);
      const p = project(pos.x, pos.y);
      const f = project(mv.fx, mv.fy);
      const t = project(mv.tx, mv.ty);
      return {
        kind: mv.kind, roll: !!mv.roll, alpha: this.lastTickAlpha,
        x: p.x, y: p.y, fromX: f.x, fromY: f.y, toX: t.x, toY: t.y, tile: lay.tile,
      };
    });
  }

  /** QA hook: current particle positions and their spawn-cell positions, in screen pixels. */
  debugParticles(): Array<{ screenX: number; screenY: number; homeScreenX: number; homeScreenY: number; tile: number }> {
    const lay = this.lastLayout ?? this.computeLayout(this.lastZoom);
    return this.particles.map((p) => {
      const s = projectParticle(p.x, p.y, lay.tile, this.camX, this.camY, lay.viewX, lay.viewY);
      const h = projectParticle(p.homeX ?? p.x, p.homeY ?? p.y, lay.tile, this.camX, this.camY, lay.viewX, lay.viewY);
      return { screenX: s.x, screenY: s.y, homeScreenX: h.x, homeScreenY: h.y, tile: lay.tile };
    });
  }

  resetGameView(): void {
    this.camInit = false;
    this.particles = [];
    this.lastSimRef = null;
    this.digTick = -1;
    this.digPending = false;
    this.lastMoveTime = 0;
  }

  // ---------- geometry ----------

  computeLayout(zoom: number): { tile: number; arenaX: number; arenaY: number; arenaW: number; arenaH: number; viewX: number; viewY: number; viewW: number; viewH: number } {
    const padX = Math.max(12, Math.min(28, this.width * 0.018));
    const top = this.hudHeight + 12;
    const bottom = 14;
    const availW = Math.max(100, this.width - padX * 2);
    const availH = Math.max(100, this.height - top - bottom);
    const base = Math.max(22, Math.min(64, Math.floor(Math.min(availW / VIEW_W, availH / VIEW_H))));
    const tile = Math.max(14, Math.min(110, base * zoom));
    const arenaW = W * tile;
    const arenaH = H * tile;
    const arenaX = arenaW <= availW ? (this.width - arenaW) / 2 : padX;
    const arenaY = arenaH <= availH ? top + (availH - arenaH) / 2 : top;
    const viewW = Math.min(availW, arenaW);
    const viewH = Math.min(availH, arenaH);
    const viewX = arenaW <= availW ? arenaX : padX;
    const viewY = arenaH <= availH ? arenaY : top;
    return { tile, arenaX, arenaY, arenaW, arenaH, viewX, viewY, viewW, viewH };
  }

  private ensureSprites(tile: number): SpriteSet {
    const px = Math.max(12, Math.round(tile * this.dpr));
    if (!this.sprites || this.spriteKey !== px) {
      this.sprites = getSprites(px);
      this.spriteKey = px;
    }
    return this.sprites;
  }

  // ---------- particles ----------

  private pattern(): CanvasPattern {
    if (!this.dirtPattern) {
      const pat = this.ctx.createPattern(getDirtTile(), 'repeat')!;
      this.dirtPattern = pat;
    }
    return this.dirtPattern;
  }

  private spawn(type: string, cx: number, cy: number, quality: QualityLevel, dir?: number): void {
    const q = quality === 'low' ? 0.35 : quality === 'medium' ? 0.7 : 1;
    const cap = quality === 'low' ? 40 : quality === 'medium' ? 140 : 320;
    const countFactor = q;
    const add = (n: number, make: (i: number) => Particle): void => {
      const n2 = Math.max(1, Math.round(n * countFactor));
      for (let i = 0; i < n2; i++) {
        if (this.particles.length >= cap) this.particles.shift();
        const p = make(i);
        p.homeX = cx + 0.5;
        p.homeY = cy + 0.5;
        this.particles.push(p);
      }
    };
    switch (type) {
      case 'dig': {
        // Debris comes from the centre of the destroyed cell and flies back against the digging direction.
        const dx = dir === undefined ? 0 : DX[dir];
        const dy = dir === undefined ? 0 : DY[dir];
        add(7, () => ({
          x: cx + 0.5 + (Math.random() - 0.5) * 0.24,
          y: cy + 0.5 + (Math.random() - 0.5) * 0.24,
          vx: -dx * (1.0 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.6,
          vy: -dy * (1.0 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.6 - 0.8,
          life: 0, maxLife: 0.45 + Math.random() * 0.3,
          size: 0.035 + Math.random() * 0.045,
          color: Math.random() > 0.5 ? '#c08a58' : '#7a5233',
          gravity: 7, glow: false,
          homeX: cx + 0.5, homeY: cy + 0.5,
        }));
        break;
      }
      case 'diamond':
        add(14, () => ({
          x: cx + 0.5, y: cy + 0.5,
          vx: (Math.random() - 0.5) * 5,
          vy: (Math.random() - 0.5) * 5 - 1,
          life: 0, maxLife: 0.5 + Math.random() * 0.4,
          size: 0.03 + Math.random() * 0.04,
          color: Math.random() > 0.4 ? '#9af4ff' : '#ffffff',
          gravity: 1.5, glow: true,
        }));
        break;
      case 'land':
        add(7, () => ({
          x: cx + 0.5 + (Math.random() - 0.5) * 0.7,
          y: cy + 0.85,
          vx: (Math.random() - 0.5) * 2.6,
          vy: -Math.random() * 1.2,
          life: 0, maxLife: 0.35 + Math.random() * 0.25,
          size: 0.04 + Math.random() * 0.05,
          color: '#9aa5ba',
          gravity: 5, glow: false,
        }));
        break;
      case 'explode':
        add(22, () => {
          const a = Math.random() * Math.PI * 2;
          const sp = 1 + Math.random() * 5;
          return {
            x: cx + 0.5, y: cy + 0.5,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5,
            life: 0, maxLife: 0.45 + Math.random() * 0.45,
            size: 0.05 + Math.random() * 0.08,
            color: Math.random() > 0.5 ? '#ffb03a' : Math.random() > 0.5 ? '#ffe08a' : '#ff6a2a',
            gravity: 2, glow: true,
          };
        });
        break;
      case 'death':
        add(16, () => {
          const a = Math.random() * Math.PI * 2;
          return {
            x: cx + 0.5, y: cy + 0.5,
            vx: Math.cos(a) * 2.5, vy: Math.sin(a) * 2.5 - 1,
            life: 0, maxLife: 0.6 + Math.random() * 0.4,
            size: 0.04 + Math.random() * 0.05,
            color: Math.random() > 0.5 ? '#ff8a6a' : '#ffd0a0',
            gravity: 4, glow: true,
          };
        });
        break;
      case 'magic':
        add(12, () => ({
          x: cx + 0.5, y: cy + 0.5,
          vx: (Math.random() - 0.5) * 2.5,
          vy: -Math.random() * 2.6 - 0.6,
          life: 0, maxLife: 0.5 + Math.random() * 0.4,
          size: 0.035 + Math.random() * 0.04,
          color: Math.random() > 0.5 ? '#e0b0ff' : '#ffe9a0',
          gravity: -0.6, glow: true,
        }));
        break;
      case 'amoeba':
        add(8, () => ({
          x: cx + 0.5 + (Math.random() - 0.5) * 0.6,
          y: cy + 0.5 + (Math.random() - 0.5) * 0.6,
          vx: (Math.random() - 0.5) * 1.2,
          vy: -Math.random() * 1.2,
          life: 0, maxLife: 0.5 + Math.random() * 0.3,
          size: 0.04 + Math.random() * 0.03,
          color: '#9dffb0',
          gravity: -0.2, glow: true,
        }));
        break;
      case 'exit':
        add(18, () => {
          const a = Math.random() * Math.PI * 2;
          const rr = 0.2 + Math.random() * 0.5;
          return {
            x: cx + 0.5 + Math.cos(a) * rr, y: cy + 0.5 + Math.sin(a) * rr,
            vx: Math.cos(a) * 1.2, vy: Math.sin(a) * 1.2 - 0.8,
            life: 0, maxLife: 0.7 + Math.random() * 0.5,
            size: 0.035 + Math.random() * 0.04,
            color: Math.random() > 0.4 ? '#7dffe4' : '#ffffff',
            gravity: -0.4, glow: true,
          };
        });
        break;
      default:
        break;
    }
  }

  private updateParticles(dt: number): void {
    if (dt <= 0) return;
    const arr = this.particles;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      arr[w++] = p;
    }
    arr.length = w;
  }

  private drawParticles(lay: { tile: number; viewX: number; viewY: number; viewW: number; viewH: number }): void {
    const g = this.ctx;
    // Drawn in screen space (no arena translation here): the projection is explicit.
    g.save();
    g.beginPath();
    g.rect(lay.viewX, lay.viewY, lay.viewW, lay.viewH);
    g.clip();
    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      const pos = projectParticle(p.x, p.y, lay.tile, this.camX, this.camY, lay.viewX, lay.viewY);
      g.globalAlpha = alpha;
      g.fillStyle = p.color;
      const r = Math.max(1, p.size * lay.tile * (0.6 + 0.4 * alpha));
      g.beginPath();
      g.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();
  }

  // ---------- background ----------

  private drawStars(time: number, dim = 1): void {
    const g = this.ctx;
    for (const s of this.stars) {
      const x = ((s.x + time * s.drift) % 1 + 1) % 1 * this.width;
      const y = s.y * this.height;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase));
      g.globalAlpha = Math.max(0, tw * dim);
      g.fillStyle = '#cfe0ff';
      g.beginPath();
      g.arc(x, y, s.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private drawSpaceBackground(time: number): void {
    const g = this.ctx;
    const bg = g.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#05060f');
    bg.addColorStop(0.55, '#0b0d1e');
    bg.addColorStop(1, '#0a0914');
    g.fillStyle = bg;
    g.fillRect(0, 0, this.width, this.height);
    this.drawStars(time, 1);
  }

  // ---------- menu backdrop ----------

  drawMenuBackdrop(time: number, quality: QualityLevel): void {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSpaceBackground(time);
    const w = this.width;
    const h = this.height;
    // subtle glowing horizon
    const hz = g.createRadialGradient(w * 0.5, h * 1.02, 10, w * 0.5, h * 1.02, Math.max(w, h) * 0.6);
    hz.addColorStop(0, 'rgba(60,120,150,0.28)');
    hz.addColorStop(0.5, 'rgba(30,50,90,0.12)');
    hz.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hz;
    g.fillRect(0, 0, w, h);

    // cave scene: platform of big tiles
    const tile = Math.max(40, Math.min(74, Math.floor(Math.min(w / 16, h / 10))));
    const sprites = this.ensureSprites(tile);
    const groundRow = Math.floor(h / tile) - 1;
    // One continuous earth mass (seamless pattern), no per-cell patches.
    g.save();
    g.fillStyle = this.pattern();
    for (let r = 0; r < 3; r++) {
      const y = (groundRow + r) * tile - tile * 0.15;
      if (y > h) break;
      g.fillRect(0, y, w, tile + 2);
    }
    g.restore();
    // boulders and crystals standing on the ground
    const by = groundRow * tile - tile * 0.15;
    const items: Array<[number, number, 'O' | '*' | 'F' | 'B']> = [
      [0.06, 0, 'O'], [0.12, 0, 'O'], [0.17, 0, 'O'], [0.24, 0, '*'],
      [0.72, 0, 'O'], [0.78, 0, '*'], [0.84, 0, 'O'], [0.9, 0, '*'], [0.95, 0, 'O'],
      [0.14, 1, 'O'], [0.2, 1, 'O'], [0.77, 1, 'O'], [0.87, 1, '*'], [0.92, 1, 'O'],
      [0.08, 1, '*'], [0.18, 1, 'O'],
    ];
    for (const [fx, level, kind] of items) {
      const x = fx * w - tile / 2;
      const y = by - level * tile * 0.86;
      if (kind === 'O') g.drawImage(sprites.tile.get(T.BOULDER)![0], x, y, tile, tile);
      else if (kind === '*') {
        g.drawImage(sprites.tile.get(T.DIAMOND)![0], x, y, tile, tile);
        this.sparkle(x + tile * 0.5, y + tile * 0.4, tile, time, hash2(fx * 100, level));
      }
    }
    // big Rockford standing near the centre-right of the scene
    const rx = w * 0.5 + tile * 1.1;
    const ry = by + tile * 0.12 - tile;
    if (quality !== 'low') {
      const lg = g.createRadialGradient(rx + tile * 0.5, ry + tile * 0.3, 4, rx + tile * 0.5, ry + tile * 0.3, tile * 2.2);
      lg.addColorStop(0, 'rgba(255,235,160,0.22)');
      lg.addColorStop(1, 'rgba(255,235,160,0)');
      g.fillStyle = lg;
      g.fillRect(rx - tile * 1.7, ry - tile * 1.9, tile * 4.4, tile * 4.4);
    }
    g.save();
    g.translate(rx, ry);
    drawRockford(g, tile * 1.35, time, 1, false, false);
    g.restore();

    // drifting fireflies (a few, atmosphere only)
    const ff = sprites.tile.get(T.FIREFLY)!;
    const bf = sprites.tile.get(T.BUTTERFLY)!;
    for (let i = 0; i < 4; i++) {
      const px = (w * (0.12 + 0.24 * i) + Math.sin(time * 0.5 + i * 2.1) * w * 0.05 + time * 8) % (w + 80) - 40;
      const py = h * 0.25 + Math.sin(time * 0.8 + i * 1.7) * h * 0.09 + i * 22;
      const spr = i % 2 === 0 ? ff : bf;
      const size = tile * 0.65;
      g.save();
      g.globalAlpha = 0.9;
      g.translate(px, py);
      if (i % 2 === 1) g.scale(-1, 1);
      g.drawImage(spr[Math.floor(time * 9 + i) % spr.length], -size / 2, -size / 2, size, size);
      g.restore();
    }
    // vignette for readable menu text
    const vg = g.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
  }

  /** Same backdrop as menu, used behind non-game screens (cave select, modals). */
  drawStaticBackdrop(time: number): void {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSpaceBackground(time);
    const w = this.width;
    const h = this.height;
    const hz = g.createRadialGradient(w * 0.5, h * 0.9, 10, w * 0.5, h * 0.9, Math.max(w, h) * 0.7);
    hz.addColorStop(0, 'rgba(40,80,120,0.22)');
    hz.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hz;
    g.fillRect(0, 0, w, h);
  }

  drawGame(opts: GameDrawOpts): void {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const { sim, time, dt, zoom, smoothMotion, paused } = opts;
    this.drawSpaceBackground(time);
    if (!sim) return;
    const lay = this.computeLayout(zoom);
    this.lastZoom = zoom;
    this.lastLayout = lay;
    const { tile, arenaW, arenaH, viewW, viewH, viewX, viewY } = lay;
    const sprites = this.ensureSprites(tile);
    const arenaX = lay.arenaX;
    const arenaY = lay.arenaY;

    // Reset visual state when a new attempt/simulation replaces the old one
    if (this.lastSimRef !== sim) {
      this.lastSimRef = sim;
      this.camInit = false;
      this.particles = [];
      this.digTick = -1;
      this.digPending = false;
      this.lastMoveTime = time;
    }
    if (this.digPending) {
      this.digTick = sim.tick;
      this.digPending = false;
    }

    // --- camera ---
    const scrollX = arenaW > viewW + 0.5;
    const scrollY = arenaH > viewH + 0.5;
    const ppx = (sim.px + 0.5) * tile;
    const ppy = (sim.py + 0.5) * tile;
    let targetX = this.camX;
    let targetY = this.camY;
    const deadX = viewW * 0.18;
    const deadY = viewH * 0.18;
    if (scrollX) {
      const centerX = this.camX + viewW / 2;
      if (ppx < centerX - deadX) targetX = ppx - viewW / 2 + deadX;
      else if (ppx > centerX + deadX) targetX = ppx - viewW / 2 - deadX;
      targetX = Math.max(0, Math.min(arenaW - viewW, targetX));
    } else targetX = (arenaW - viewW) / 2;
    if (scrollY) {
      const centerY = this.camY + viewH / 2;
      if (ppy < centerY - deadY) targetY = ppy - viewH / 2 + deadY;
      else if (ppy > centerY + deadY) targetY = ppy - viewH / 2 - deadY;
      targetY = Math.max(0, Math.min(arenaH - viewH, targetY));
    } else targetY = (arenaH - viewH) / 2;
    if (!this.camInit || opts.snapCamera) {
      this.camX = targetX;
      this.camY = targetY;
      this.camInit = true;
    } else if (dt > 0 && !paused) {
      const k = smoothMotion ? 1 - Math.exp(-dt * 11) : 1;
      this.camX += (targetX - this.camX) * k;
      this.camY += (targetY - this.camY) * k;
      this.camX = Math.max(0, Math.min(arenaW - viewW, this.camX));
      this.camY = Math.max(0, Math.min(arenaH - viewH, this.camY));
    }
    const camX = this.camX;
    const camY = this.camY;

    // Rockford is interpolated between the cell it occupied at the start of this
    // logic tick and the cell it occupies now, using the tick progress. This keeps
    // the visual position aligned with the logical one (no exponential lag).

    const frame = Math.max(9, Math.round(tile * 0.26));
    // --- decorative stone frame around the arena (outside game cells) ---
    this.drawArenaFrame(arenaX, arenaY, arenaW, arenaH, frame, tile);

    // --- clipped arena viewport ---
    g.save();
    g.beginPath();
    g.rect(viewX, viewY, viewW, viewH);
    g.clip();
    g.translate(viewX - camX, viewY - camY);
    // empty space: one continuous surface across the whole arena (no per-cell tiles)
    const floorGrad = g.createLinearGradient(0, 0, 0, arenaH);
    floorGrad.addColorStop(0, '#191b27');
    floorGrad.addColorStop(1, '#101119');
    g.fillStyle = floorGrad;
    g.fillRect(camX - 2, camY - 2, viewW + 4, viewH + 4);
    // visible tiles
    const x0 = Math.max(0, Math.floor(camX / tile));
    const y0 = Math.max(0, Math.floor(camY / tile));
    const x1 = Math.min(W - 1, Math.ceil((camX + viewW) / tile));
    const y1 = Math.min(H - 1, Math.ceil((camY + viewH) / tile));
    // dirt: clip to the union of dirt cells, then fill once with a seamless
    // world-anchored pattern. Only the boundary between dirt and EMPTY is
    // drawn ragged and crumbly; shared dirt/dirt edges stay straight so there
    // are no seams. Purely visual: cell logic and digging do not change.
    type DirtEdge = { pts: Array<[number, number]>; nx: number; ny: number; seed: number };
    const dirtEdges: DirtEdge[] = [];
    let hasDirt = false;
    const amp = Math.max(1.2, Math.min(3.4, tile * 0.07));
    const segs = tile >= 34 ? 5 : 3;
    const isDirt = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x < W && y < H && sim.grid[y * W + x] === T.DIRT;
    // A dirt edge is "exposed" (jagged/crumbly) not only where it meets empty
    // space, but also where it meets an object resting in the ground (crystals,
    // boulders, creatures, amoeba, explosions). Walls/steel/magic/exit keep
    // their straight geometric edge. Out-of-bounds stays straight too.
    const isWallLike = (x: number, y: number): boolean =>
      x >= 0 && y >= 0 && x < W && y < H &&
      (sim.grid[y * W + x] === T.WALL ||
        sim.grid[y * W + x] === T.STEEL ||
        sim.grid[y * W + x] === T.MAGIC ||
        sim.grid[y * W + x] === T.EXIT);
    const isExposed = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      if (isDirt(x, y)) return false;
      if (isWallLike(x, y)) return false;
      return true;
    };
    // Deterministic offset per edge point, biased around the cell edge.
    const jag = (seed: number, k: number): number => (hash2(seed * 31 + k * 7, seed * 13 + 5) * 2 - 1) * amp;
    g.save();
    g.beginPath();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!isDirt(x, y)) continue;
        hasDirt = true;
        const px = x * tile;
        const py = y * tile;
        const l0 = px;
        const r0 = px + tile;
        const t0 = py;
        const b0 = py + tile;
        const addEdge = (
          ax: number,
          ay: number,
          bx: number,
          by: number,
          nx: number,
          ny: number,
          exposed: boolean,
          seed: number,
        ): Array<[number, number]> => {
          const pts: Array<[number, number]> = [[ax, ay]];
          if (exposed) {
            for (let k = 1; k < segs; k++) {
              const f = k / segs;
              const off = jag(seed, k);
              pts.push([ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off]);
            }
            dirtEdges.push({ pts, nx, ny, seed });
          }
          pts.push([bx, by]);
          return pts;
        };
        const baseSeed = y * 977 + x * 131;
        // clockwise: top (left->right), right, bottom, left
        const top = addEdge(l0, t0, r0, t0, 0, -1, isExposed(x, y - 1), baseSeed + 1);
        const right = addEdge(r0, t0, r0, b0, 1, 0, isExposed(x + 1, y), baseSeed + 2);
        const bottom = addEdge(r0, b0, l0, b0, 0, 1, isExposed(x, y + 1), baseSeed + 3);
        const left = addEdge(l0, b0, l0, t0, -1, 0, isExposed(x - 1, y), baseSeed + 4);
        g.moveTo(top[0][0], top[0][1]);
        for (const list of [top, right, bottom, left]) {
          for (let i = 1; i < list.length; i++) g.lineTo(list[i][0], list[i][1]);
        }
        g.closePath();
      }
    }
    if (hasDirt) {
      g.save();
      g.clip();
      g.fillStyle = this.pattern();
      g.fillRect(x0 * tile - 4, y0 * tile - 4, (x1 - x0 + 1) * tile + 8, (y1 - y0 + 1) * tile + 8);
      // Soft dark rim inside exposed edges gives the dug earth some depth.
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(28, 16, 8, 0.34)';
      g.lineWidth = Math.max(1.4, amp * 1.25);
      for (const edge of dirtEdges) {
        g.beginPath();
        g.moveTo(edge.pts[0][0], edge.pts[0][1]);
        for (let i = 1; i < edge.pts.length; i++) g.lineTo(edge.pts[i][0], edge.pts[i][1]);
        g.stroke();
      }
      g.restore();
      // A few loose crumbs just outside the jagged contour: delicate detail
      // that reads as crumbled soil, never as an opening in the wall.
      for (const edge of dirtEdges) {
        for (let k = 0; k < 2; k++) {
          if (hash2(edge.seed, k * 17 + 91) < 0.3) continue;
          const idx = Math.min(edge.pts.length - 2, 1 + k * 2);
          const a = edge.pts[idx];
          const b = edge.pts[idx + 1];
          const f = 0.25 + 0.5 * hash2(edge.seed + 3, k + 41);
          const out = amp * (0.35 + 0.55 * hash2(edge.seed + 9, k + 71));
          const cx = a[0] + (b[0] - a[0]) * f + edge.nx * out;
          const cy = a[1] + (b[1] - a[1]) * f + edge.ny * out;
          const r = Math.max(0.9, tile * (0.018 + 0.014 * hash2(edge.seed + 5, k + 13)));
          g.fillStyle = 'rgba(58, 36, 20, 0.92)';
          g.beginPath();
          g.ellipse(cx, cy, r * 1.25, r, hash2(edge.seed + 7, k) * Math.PI, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgba(190, 140, 92, 0.32)';
          g.beginPath();
          g.ellipse(cx - r * 0.25, cy - r * 0.25, r * 0.5, r * 0.32, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.restore();

    // cells occupied by an object that moved during this tick are drawn interpolated below
    const moveTo = new Map<number, SimMove>();
    for (const mv of sim.moves) moveTo.set(mv.ty * W + mv.tx, mv);
    const tickAlpha = paused || !smoothMotion ? 1 : Math.max(0, Math.min(1, opts.tickAlpha ?? 1));
    this.lastSim = sim;
    this.lastTickAlpha = tickAlpha;
    const exitSpriteOpen = sprites.tile.get(T.EXIT)![1];
    const exitSpriteClosed = sprites.tile.get(T.EXIT)![0];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const t = sim.grid[i];
        if (t === T.DIRT || t === T.EMPTY) continue;
        const px = x * tile;
        const py = y * tile;
        if (
          moveTo.has(i) &&
          (t === T.BOULDER || t === T.BOULDER_FALL || t === T.DIAMOND || t === T.DIAMOND_FALL ||
            t === T.FIREFLY || t === T.BUTTERFLY)
        ) {
          continue;
        }
        switch (t) {
          case T.BOULDER:
            g.drawImage(sprites.tile.get(T.BOULDER)![0], px, py, tile, tile);
            break;
          case T.BOULDER_FALL:
            g.drawImage(sprites.tile.get(T.BOULDER_FALL)![0], px, py, tile, tile);
            break;
          case T.DIAMOND:
          case T.DIAMOND_FALL: {
            g.drawImage(sprites.tile.get(t)![0], px, py, tile, tile);
            this.sparkle(px + tile * 0.5, py + tile * 0.36, tile, time, hash2(x, y));
            break;
          }
          case T.WALL:
            g.drawImage(sprites.tile.get(T.WALL)![0], px, py, tile, tile);
            break;
          case T.STEEL:
            g.drawImage(sprites.tile.get(T.STEEL)![0], px, py, tile, tile);
            break;
          case T.MAGIC: {
            g.drawImage(sprites.tile.get(T.MAGIC)![0], px, py, tile, tile);
            if (sim.magicActive) {
              const pulse = 0.35 + 0.3 * Math.sin(time * 8 + x + y);
              g.save();
              g.globalCompositeOperation = 'lighter';
              g.globalAlpha = pulse * (sim.magicTtl < 30 ? 0.4 + 0.4 * Math.abs(Math.sin(time * 14)) : 0.8);
              g.fillStyle = '#b070ff';
              g.beginPath();
              g.ellipse(px + tile / 2, py + tile / 2, tile * 0.46, tile * 0.46, 0, 0, Math.PI * 2);
              g.fill();
              g.restore();
            }
            break;
          }
          case T.EXIT: {
            g.drawImage(sim.exitOpen ? exitSpriteOpen : exitSpriteClosed, px, py, tile, tile);
            if (sim.exitOpen) {
              const pulse = 0.5 + 0.5 * Math.sin(time * 4);
              g.save();
              g.globalCompositeOperation = 'lighter';
              g.globalAlpha = 0.22 + 0.2 * pulse;
              const rg = g.createRadialGradient(px + tile / 2, py + tile / 2, tile * 0.05, px + tile / 2, py + tile / 2, tile * 0.85);
              rg.addColorStop(0, 'rgba(110,255,225,0.9)');
              rg.addColorStop(1, 'rgba(110,255,225,0)');
              g.fillStyle = rg;
              g.fillRect(px - tile * 0.4, py - tile * 0.4, tile * 1.8, tile * 1.8);
              g.restore();
            }
            break;
          }
          case T.FIREFLY:
          case T.BUTTERFLY: {
            if (isEnemy(t)) {
              const arr = sprites.tile.get(t)!;
              const f = Math.floor(time * 9 + (x + y) * 0.7) % arr.length;
              g.drawImage(arr[f], px, py, tile, tile);
            }
            break;
          }
          case T.AMOEBA: {
            const arr = sprites.tile.get(T.AMOEBA)!;
            const f = Math.floor(time * 6 + (x * 3 + y * 5) * 0.23) % arr.length;
            g.drawImage(arr[f], px - tile * 0.03, py - tile * 0.03, tile * 1.06, tile * 1.06);
            break;
          }
          case T.EXPLOSION: {
            const ttl = sim.ttl[i];
            const p = 1 - ttl / EXPL_TTL;
            const arr = sprites.tile.get(T.EXPLOSION)!;
            const f = Math.max(0, Math.min(arr.length - 1, Math.floor(p * arr.length)));
            g.drawImage(arr[f], px - tile * 0.05, py - tile * 0.05, tile * 1.1, tile * 1.1);
            break;
          }
          default:
            break;
        }
      }
    }
    // moving objects: interpolated between the source and target cell of this tick
    this.drawMovingObjects(sim, sim.moves, tickAlpha, sprites, tile, time);
    // player (drawn at the tick-interpolated visual cell)
    const prevPx = (sim as { _prevPx?: number })._prevPx ?? sim.px;
    const prevPy = (sim as { _prevPy?: number })._prevPy ?? sim.py;
    const playerCellX = prevPx + (sim.px - prevPx) * tickAlpha;
    const playerCellY = prevPy + (sim.py - prevPy) * tickAlpha;
    g.save();
    g.translate(playerCellX * tile, playerCellY * tile);
    if (!sim.alive) {
      g.globalAlpha = 0.9;
      drawRockford(g, tile, time, sim.pdir, false, true, false, false);
    } else {
      // visual clipping keeps the slightly enlarged sprite inside its own cell
      g.beginPath();
      g.rect(0, 0, tile, tile);
      g.clip();
      const isMoving = !!(opts.moving && !paused);
      if (isMoving) this.lastMoveTime = time;
      const isDigging = isMoving && sim.tick === this.digTick;
      const isIdle = !isMoving && !paused && sim.alive && (time - this.lastMoveTime) >= 3.5;
      drawRockford(g, tile, time, sim.pdir, isMoving, false, isDigging, isIdle);
    }
    g.restore();
    g.restore(); // remove clip/translate
    // particles in screen space (clipped to the arena viewport inside)
    this.drawParticles(lay);

    // low-time warning pulse
    if (sim.status === 'playing' && sim.ticksLeft <= 150) {
      const a = 0.08 + 0.07 * Math.sin(time * 8);
      const vg = g.createRadialGradient(this.width / 2, this.height / 2, Math.min(viewW, viewH) * 0.3, this.width / 2, this.height / 2, Math.max(this.width, this.height) * 0.7);
      vg.addColorStop(0, 'rgba(255,60,40,0)');
      vg.addColorStop(1, `rgba(255,60,40,${a})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, this.width, this.height);
    }
    // subtle vignette
    const vg2 = g.createRadialGradient(this.width / 2, this.height / 2, Math.min(this.width, this.height) * 0.4, this.width / 2, this.height / 2, Math.max(this.width, this.height) * 0.72);
    vg2.addColorStop(0, 'rgba(0,0,0,0)');
    vg2.addColorStop(1, 'rgba(0,0,0,0.38)');
    g.fillStyle = vg2;
    g.fillRect(0, 0, this.width, this.height);
    this.updateParticles(paused ? 0 : dt);
  }

  private drawMovingObjects(sim: GameState, moves: SimMove[], alpha: number, sprites: SpriteSet, tile: number, time: number): void {
    const g = this.ctx;
    for (const mv of moves) {
      const tgt = sim.grid[mv.ty * W + mv.tx];
      let arr: HTMLCanvasElement[] | undefined;
      if (mv.kind === 'boulder') {
        if (!isBoulder(tgt)) continue;
        arr = sprites.tile.get(tgt);
      } else if (mv.kind === 'diamond') {
        if (!isDiamond(tgt)) continue;
        arr = sprites.tile.get(tgt);
      } else {
        if (!isEnemy(tgt)) continue;
        arr = sprites.tile.get(tgt);
      }
      if (!arr || arr.length === 0) continue;
      const pos = moveVisual(mv, alpha);
      const px = pos.x * tile;
      const py = pos.y * tile;
      if (mv.kind === 'firefly' || mv.kind === 'butterfly') {
        const f = Math.floor(time * 9 + (mv.tx + mv.ty) * 0.7) % arr.length;
        g.drawImage(arr[f], px, py, tile, tile);
      } else if (mv.roll) {
        // Rolling boulders tilt slightly on the way to the side cell and settle flat.
        const tilt = (mv.tx > mv.fx ? 1 : -1) * 0.2 * Math.sin(alpha * Math.PI);
        g.save();
        g.translate(px + tile / 2, py + tile / 2);
        g.rotate(tilt);
        g.drawImage(arr[0], -tile / 2, -tile / 2, tile, tile);
        g.restore();
      } else {
        g.drawImage(arr[0], px, py, tile, tile);
      }
    }
  }

  private sparkle(x: number, y: number, tile: number, time: number, seed: number): void {
    const period = 2.2 + seed * 2;
    const ph = (time + seed * 7) % period;
    if (ph > 0.55) return;
    const k = Math.sin((ph / 0.55) * Math.PI);
    const g = this.ctx;
    const r = tile * (0.12 + 0.14 * k);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.85 * k;
    g.strokeStyle = '#d8fbff';
    g.lineWidth = Math.max(1, tile * 0.035);
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(x + r, y);
    g.moveTo(x, y - r);
    g.lineTo(x, y + r);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x, y, Math.max(1, tile * 0.035), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  private drawArenaFrame(ax: number, ay: number, aw: number, ah: number, f: number, tile: number): void {
    const g = this.ctx;
    const ox = ax - f;
    const oy = ay - f;
    const ow = aw + f * 2;
    const oh = ah + f * 2;
    // outer shadow
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.65)';
    g.shadowBlur = f * 2.2;
    g.shadowOffsetY = f * 0.35;
    const base = g.createLinearGradient(ox, oy, ox + ow, oy + oh);
    base.addColorStop(0, '#3a4052');
    base.addColorStop(0.3, '#252a38');
    base.addColorStop(0.6, '#1c202c');
    base.addColorStop(1, '#2f3545');
    g.fillStyle = base;
    this.roundedRect(ox, oy, ow, oh, f * 0.8);
    g.fill();
    g.restore();
    // bevel highlight (top/left) and shade (bottom/right)
    g.strokeStyle = 'rgba(175,195,235,0.28)';
    g.lineWidth = Math.max(1, f * 0.14);
    g.beginPath();
    g.moveTo(ox + f * 0.6, oy + oh - f * 0.6);
    g.lineTo(ox + f * 0.6, oy + f * 0.6);
    g.lineTo(ox + ow - f * 0.6, oy + f * 0.6);
    g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.beginPath();
    g.moveTo(ox + ow - f * 0.6, oy + f * 0.6);
    g.lineTo(ox + ow - f * 0.6, oy + oh - f * 0.6);
    g.lineTo(ox + f * 0.6, oy + oh - f * 0.6);
    g.stroke();
    // corner studs and carved blocks along the frame
    const stud = Math.max(2, f * 0.16);
    const stone = (cx: number, cy: number): void => {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.arc(cx, cy + stud * 0.3, stud, 0, Math.PI * 2);
      g.fill();
      const rg = g.createRadialGradient(cx - stud * 0.35, cy - stud * 0.35, 0, cx, cy, stud);
      rg.addColorStop(0, '#9aa6c2');
      rg.addColorStop(1, '#454e63');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(cx, cy, stud, 0, Math.PI * 2);
      g.fill();
    };
    stone(ox + f * 0.5, oy + f * 0.5);
    stone(ox + ow - f * 0.5, oy + f * 0.5);
    stone(ox + f * 0.5, oy + oh - f * 0.5);
    stone(ox + ow - f * 0.5, oy + oh - f * 0.5);
    // inner shadow line around the playfield
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.lineWidth = Math.max(1.5, f * 0.22);
    g.strokeRect(ax, ay, aw, ah);
    // occasional carved runes on top/bottom frame
    if (tile > 24) {
      g.fillStyle = 'rgba(140,220,220,0.18)';
      const step = f * 3;
      for (let x = ox + f * 2; x < ox + ow - f * 2; x += step) {
        g.fillRect(x, oy + f * 0.36, f * 0.7, f * 0.18);
        g.fillRect(x, oy + oh - f * 0.56, f * 0.7, f * 0.18);
      }
    }
  }

  private roundedRect(x: number, y: number, w: number, h: number, r: number): void {
    const g = this.ctx;
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /** Feed a simulation event to the particle system (visual only). */
  handleSimEvent(type: string, x: number | undefined, y: number | undefined, quality: QualityLevel, dir?: number): void {
    if (x === undefined || y === undefined) return;
    switch (type) {
      case 'dig': this.spawn('dig', x, y, quality, dir); this.digPending = true; break;
      case 'boulder_push': this.spawn('land', x, y, quality); break;
      case 'boulder_land': this.spawn('land', x, y, quality); break;
      case 'diamond': this.spawn('diamond', x, y, quality); break;
      case 'explode': this.spawn('explode', x, y, quality); break;
      case 'death': this.spawn('death', x, y, quality); break;
      case 'magic_convert':
      case 'magic_start': this.spawn('magic', x, y, quality); break;
      case 'amoeba_grow':
      case 'amoeba_diamonds':
      case 'amoeba_boulders': this.spawn('amoeba', x, y, quality); break;
      case 'exit_open': this.spawn('exit', x, y, quality); break;
      default: break;
    }
  }

  /** Loader screen: logo text is DOM; this draws the animated cave scene behind it. */
  drawLoader(time: number): void {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSpaceBackground(time);
    const tile = 56;
    const sprites = this.ensureSprites(tile);
    const cy = this.height * 0.62;
    for (let i = 0; i < 5; i++) {
      const x = this.width * 0.5 + (i - 2) * tile * 1.1;
      g.drawImage(sprites.tile.get(T.DIAMOND)![0], x - tile / 2, cy - tile / 2, tile, tile);
      this.sparkle(x, cy - tile * 0.1, tile, time + i * 0.4, i * 0.21);
    }
  }
}

/** Draw a truthful mini-map of the real cave into a card canvas. */
export function drawCaveThumb(canvas: HTMLCanvasElement, level: LevelDef, cell = 6): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = W * cell;
  const ch = H * cell;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  canvas.style.aspectRatio = `${W} / ${H}`;
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rows = level.layouts && level.layouts.length ? level.layouts[0] : level.rows;
  const colors: Record<string, string> = {
    ' ': '#141724',
    '.': '#6a4a30',
    O: '#7b859a',
    '*': '#49d8f2',
    '#': '#7a5f4c',
    X: '#363e52',
    E: '#4cf0c4',
    P: '#ffd15c',
    F: '#ffb030',
    B: '#e06cf0',
    A: '#58d47a',
    '%': '#9a64e6',
  };
  g.fillStyle = '#252b3a';
  g.fillRect(0, 0, cw, ch);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let ch2 = 'X';
      if (x > 0 && x < W - 1 && y > 0 && y < H - 1) {
        ch2 = rows[y - 1]?.[x - 1] ?? ' ';
      }
      const col = colors[ch2] ?? '#141724';
      g.fillStyle = col;
      g.fillRect(x * cell, y * cell, cell, cell);
      if (ch2 === 'P') {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x * cell + cell / 2, y * cell + cell / 2, cell * 0.32, 0, Math.PI * 2);
        g.fill();
      }
      if (ch2 === 'E') {
        g.fillStyle = '#0d3a34';
        g.fillRect(x * cell + cell * 0.25, y * cell + cell * 0.25, cell * 0.5, cell * 0.5);
      }
    }
  }
  // gentle top-left light
  const lg = g.createLinearGradient(0, 0, cw, ch);
  lg.addColorStop(0, 'rgba(255,255,255,0.08)');
  lg.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(0, 0, cw, ch);
  void CHAR_TO_TILE;
  void isBoulder;
  void isDiamond;
}

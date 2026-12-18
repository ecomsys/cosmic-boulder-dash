// Versioned, validated browser storage for Cosmic Boulder Dash.

import {
  DIFFICULTY_COUNT,
  START_LIVES,
  EXTRA_LIFE_EVERY,
  serializeSim,
  deserializeSim,
  type SerializedSim,
} from './game/simulation';
import { LEVELS } from './data/caves';

export const SCHEMA_VERSION = 3;
export const STORAGE_KEY = 'cosmic-boulder-dash-save';

export type Lang = 'ru' | 'en';
export type Quality = 'auto' | 'low' | 'medium' | 'high';

export interface Bindings {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
}

export interface Settings {
  sfx: boolean;
  volume: number; // 0..100
  music: boolean;
  musicOn: boolean; // alias kept in sync with music
  musicVolume: number; // 0..1
  keys: Bindings;
  zoom: number; // 0.6..1.6 multiplier for the auto-fitted field scale
  quality: Quality;
  smoothMotion: boolean;
  lang: Lang;
}

export interface AttemptSave {
  caveIndex: number;
  sim: SerializedSim;
}

export interface DifficultyProgress {
  unlocked: number; // number of unlocked caves (1..LEVELS.length)
  completed: boolean[]; // length LEVELS.length
  currentCave: number; // index
  score: number; // campaign total score for this difficulty
  lives: number;
  nextExtraLifeAt: number;
  attempt: AttemptSave | null;
  intermissionsCompleted?: boolean[];
  /** Active intermission for reload-resume (optional). */
  intermission?: { index: number; nextCave: number } | null;
}

export interface SaveData {
  version: number;
  firstVisitDone: boolean;
  /** True while the player is inside a cave/intermission (used to resume after a reload). */
  resumeGame?: boolean;
  selectedDifficulty: number; // 1..5
  settings: Settings;
  progress: Record<string, DifficultyProgress>; // key: '1'..'5'
}

export const DEFAULT_KEYS: Bindings = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
};

export function defaultSettings(lang: Lang = 'ru'): Settings {
  return {
    sfx: true,
    volume: 70,
    music: true,
    musicOn: true,
    musicVolume: 0.25,
    keys: cloneKeys(DEFAULT_KEYS),
    zoom: 1,
    quality: 'auto',
    smoothMotion: true,
    lang,
  };
}

export function cloneKeys(k: Bindings): Bindings {
  return { up: [...k.up], down: [...k.down], left: [...k.left], right: [...k.right] };
}

export function defaultProgress(): DifficultyProgress {
  return {
    unlocked: 1,
    completed: Array(LEVELS.length).fill(false),
    currentCave: 0,
    score: 0,
    lives: START_LIVES,
    nextExtraLifeAt: EXTRA_LIFE_EVERY,
    attempt: null,
    intermissionsCompleted: [false, false, false, false],
    intermission: null,
  };
}

export function createDefaultSave(lang: Lang = 'ru'): SaveData {
  const progress: Record<string, DifficultyProgress> = {};
  for (let d = 1; d <= DIFFICULTY_COUNT; d++) progress[String(d)] = defaultProgress();
  return {
    version: SCHEMA_VERSION,
    firstVisitDone: false,
    resumeGame: false,
    selectedDifficulty: 1,
    settings: defaultSettings(lang),
    progress,
  };
}

const VALID_LANGS: Lang[] = ['ru', 'en'];
const VALID_QUALITY: Quality[] = ['auto', 'low', 'medium', 'high'];

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function sanitizeKeys(raw: unknown): Bindings {
  const out = cloneKeys(DEFAULT_KEYS);
  if (!isObj(raw)) return out;
  const used = new Set<string>();
  for (const dir of ['up', 'down', 'left', 'right'] as const) {
    const v = raw[dir];
    if (!Array.isArray(v)) continue;
    const arr = v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 32);
    if (arr.length === 0) continue;
    out[dir] = [];
    for (const code of arr) {
      if (used.has(code)) continue;
      used.add(code);
      out[dir].push(code);
      if (out[dir].length >= 4) break;
    }
    if (out[dir].length === 0) out[dir] = [DEFAULT_KEYS[dir][0]];
  }
  return out;
}

export function sanitizeSettings(raw: unknown, fallbackLang: Lang): Settings {
  const base = defaultSettings(fallbackLang);
  if (!isObj(raw)) return base;
  const lang = VALID_LANGS.includes(raw.lang as Lang) ? (raw.lang as Lang) : base.lang;
  const quality = VALID_QUALITY.includes(raw.quality as Quality) ? (raw.quality as Quality) : base.quality;
  const volume = typeof raw.volume === 'number' && Number.isFinite(raw.volume) ? Math.max(0, Math.min(100, Math.round(raw.volume))) : base.volume;
  const zoom = typeof raw.zoom === 'number' && Number.isFinite(raw.zoom) ? Math.max(0.6, Math.min(1.6, raw.zoom)) : base.zoom;
  const music = typeof raw.music === 'boolean' ? raw.music : (typeof raw.musicOn === 'boolean' ? raw.musicOn : base.music);
  let musicVolume = base.musicVolume;
  if (typeof raw.musicVolume === 'number' && Number.isFinite(raw.musicVolume)) {
    musicVolume = Math.max(0, Math.min(1, raw.musicVolume));
  }
  return {
    sfx: typeof raw.sfx === 'boolean' ? raw.sfx : base.sfx,
    volume,
    music,
    musicOn: music,
    musicVolume,
    keys: sanitizeKeys(raw.keys),
    zoom,
    quality,
    smoothMotion: typeof raw.smoothMotion === 'boolean' ? raw.smoothMotion : base.smoothMotion,
    lang,
    // backwards-compatible keys from older schemas
    ...(typeof raw.music === 'boolean' ? {} : {}),
  };
}

export function sanitizeAttempt(raw: unknown): AttemptSave | null {
  if (!isObj(raw)) return null;
  const caveIndex = raw.caveIndex;
  if (typeof caveIndex !== 'number' || !Number.isInteger(caveIndex) || caveIndex < 0 || caveIndex >= LEVELS.length) return null;
  const sim = deserializeSim(raw.sim);
  if (!sim) return null;
  if (sim.status !== 'playing') return null;
  return { caveIndex, sim: serializeSim(sim) };
}

export function sanitizeProgress(raw: unknown): DifficultyProgress {
  const base = defaultProgress();
  if (!isObj(raw)) return base;
  const completed = Array(LEVELS.length).fill(false);
  if (Array.isArray(raw.completed)) {
    for (let i = 0; i < LEVELS.length; i++) completed[i] = raw.completed[i] === true;
  }
  let unlocked = typeof raw.unlocked === 'number' && Number.isFinite(raw.unlocked) ? Math.floor(raw.unlocked) : 1;
  unlocked = Math.max(1, Math.min(LEVELS.length, unlocked));
  // consistency: everything before the first uncompleted cave must be unlocked
  const currentCave =
    typeof raw.currentCave === 'number' && Number.isInteger(raw.currentCave)
      ? Math.max(0, Math.min(LEVELS.length - 1, raw.currentCave))
      : 0;
  const score =
    typeof raw.score === 'number' && Number.isFinite(raw.score) ? Math.max(0, Math.floor(raw.score)) : 0;
  const lives =
    typeof raw.lives === 'number' && Number.isFinite(raw.lives) ? Math.max(1, Math.min(99, Math.floor(raw.lives))) : START_LIVES;
  const nextExtraLifeAt =
    typeof raw.nextExtraLifeAt === 'number' && Number.isFinite(raw.nextExtraLifeAt) && raw.nextExtraLifeAt > 0
      ? Math.max(EXTRA_LIFE_EVERY, Math.floor(raw.nextExtraLifeAt / EXTRA_LIFE_EVERY) * EXTRA_LIFE_EVERY)
      : EXTRA_LIFE_EVERY;
  let attempt = sanitizeAttempt(raw.attempt);
  if (attempt && !(attempt.caveIndex < unlocked || completed[attempt.caveIndex])) {
    // attempt in a cave that is not open anymore: keep only if it is the current cave
    if (attempt.caveIndex !== currentCave) attempt = null;
  }
  const intermissionsCompleted = Array(4).fill(false);
  if (Array.isArray(raw.intermissionsCompleted)) {
    for (let i = 0; i < 4; i++) intermissionsCompleted[i] = raw.intermissionsCompleted[i] === true;
  }
  let intermission: { index: number; nextCave: number } | null = null;
  const rawIm = raw.intermission as { index?: unknown; nextCave?: unknown } | null | undefined;
  if (rawIm && typeof rawIm === 'object') {
    const index = typeof rawIm.index === 'number' && Number.isFinite(rawIm.index) ? Math.floor(rawIm.index) : -1;
    const nextCave = typeof rawIm.nextCave === 'number' && Number.isFinite(rawIm.nextCave) ? Math.floor(rawIm.nextCave) : -1;
    if (index >= 0 && index < 4 && nextCave >= 0 && nextCave <= LEVELS.length) intermission = { index, nextCave };
  }
  return { unlocked, completed, currentCave, score, lives, nextExtraLifeAt, attempt, intermissionsCompleted, intermission };
}

function migrateLegacy(raw: Record<string, unknown>, fallbackLang: Lang): { save: SaveData; changed: boolean } {
  const version = typeof raw.version === 'number' ? raw.version : 1;
  if (version >= SCHEMA_VERSION) {
    return { save: raw as unknown as SaveData, changed: false };
  }
  const save = createDefaultSave(fallbackLang);
  if (version === 1) {
    // v1: flat single-difficulty shape {lang, sfx, volume, difficulty, unlocked, cave, score}
    const lang = VALID_LANGS.includes(raw.lang as Lang) ? (raw.lang as Lang) : fallbackLang;
    save.settings.lang = lang;
    save.settings.sfx = typeof raw.sfx === 'boolean' ? raw.sfx : true;
    save.settings.volume = typeof raw.volume === 'number' ? Math.max(0, Math.min(100, Math.round(raw.volume))) : 70;
    const d = typeof raw.difficulty === 'number' ? Math.max(1, Math.min(DIFFICULTY_COUNT, Math.round(raw.difficulty))) : 1;
    const p = save.progress[String(d)];
    p.unlocked = 1;
    p.currentCave = 0;
    if (Array.isArray(raw.unlocked)) {
      const arr = raw.unlocked as unknown[];
      for (let i = 0; i < LEVELS.length && i < arr.length; i++) {
        if (arr[i] === true) {
          p.completed[i] = true;
          p.unlocked = Math.min(LEVELS.length, Math.max(p.unlocked, i + 2));
        }
      }
    }
    void d;
    return { save, changed: true };
  }
  if (version === 2) {
    // v2: had settings + per-difficulty progress, but no attempts and no custom bindings
    const settings = sanitizeSettings(raw.settings, fallbackLang);
    save.settings = settings;
    save.firstVisitDone = raw.firstVisitDone === true;
    if (isObj(raw.progress)) {
      for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
        const rp = raw.progress[String(d)];
        if (isObj(rp)) {
          const p = sanitizeProgress(rp);
          p.attempt = null;
          save.progress[String(d)] = p;
        }
      }
    }
    return { save, changed: true };
  }
  return { save, changed: true };
}

/** Parse, migrate and validate raw saved data. Returns null when nothing usable exists. */
export function parseSave(rawText: string | null, fallbackLang: Lang = 'ru'): { save: SaveData; source: 'new' | 'loaded' | 'migrated' | 'corrupted' } {
  if (!rawText) return { save: createDefaultSave(fallbackLang), source: 'new' };
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return { save: createDefaultSave(fallbackLang), source: 'corrupted' };
  }
  if (!isObj(raw)) return { save: createDefaultSave(fallbackLang), source: 'corrupted' };
  const rawVersion = typeof raw.version === 'number' ? raw.version : 1;
  if (rawVersion > SCHEMA_VERSION) {
    // newer schema from a future build: do not crash, start fresh
    return { save: createDefaultSave(fallbackLang), source: 'corrupted' };
  }
  let migrated = false;
  let sourceObj: Record<string, unknown> = raw;
  if (rawVersion < SCHEMA_VERSION) {
    const m = migrateLegacy(raw, fallbackLang);
    sourceObj = m.save as unknown as Record<string, unknown>;
    migrated = m.changed;
  }
  try {
    const lang = VALID_LANGS.includes((sourceObj.settings as Record<string, unknown> | undefined)?.lang as Lang)
      ? (((sourceObj.settings as Record<string, unknown>).lang) as Lang)
      : fallbackLang;
    const rawDiff = typeof sourceObj.selectedDifficulty === 'number' && Number.isFinite(sourceObj.selectedDifficulty)
      ? Math.max(1, Math.min(DIFFICULTY_COUNT, Math.round(sourceObj.selectedDifficulty)))
      : 1;
    const save: SaveData = {
      version: SCHEMA_VERSION,
      firstVisitDone: sourceObj.firstVisitDone === true,
      resumeGame: sourceObj.resumeGame === true,
      selectedDifficulty: rawDiff,
      settings: sanitizeSettings(sourceObj.settings, lang),
      progress: {},
    };
    const rp = isObj(sourceObj.progress) ? sourceObj.progress : {};
    for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
      save.progress[String(d)] = sanitizeProgress(rp[String(d)]);
    }
    return { save, source: migrated ? 'migrated' : 'loaded' };
  } catch {
    return { save: createDefaultSave(fallbackLang), source: 'corrupted' };
  }
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadSave(storage: StorageLike | null = safeStorage(), fallbackLang: Lang = 'ru'): { save: SaveData; source: 'new' | 'loaded' | 'migrated' | 'corrupted' } {
  let text: string | null = null;
  try {
    text = storage ? storage.getItem(STORAGE_KEY) : null;
  } catch {
    return { save: createDefaultSave(fallbackLang), source: 'corrupted' };
  }
  return parseSave(text, fallbackLang);
}

export function writeSave(save: SaveData, storage: StorageLike | null = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage: StorageLike | null = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function safeStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // localStorage can throw in restricted contexts
  }
  return null;
}

/** Total campaign score = banked score + score of the current attempt (if any). */
export function campaignScore(p: DifficultyProgress): number {
  return p.score + (p.attempt ? p.attempt.sim.score : 0);
}

export function crossedExtraLife(prevTotal: number, nextTotal: number, nextExtraLifeAt: number): { lives: number; nextAt: number } {
  let lives = 0;
  let nextAt = nextExtraLifeAt;
  while (nextTotal >= nextAt) {
    lives++;
    nextAt += EXTRA_LIFE_EVERY;
  }
  void prevTotal;
  return { lives, nextAt };
}

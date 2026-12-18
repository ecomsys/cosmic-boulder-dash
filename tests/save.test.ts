import { describe, it, expect } from 'vitest';
import {
  SCHEMA_VERSION,
  STORAGE_KEY,
  createDefaultSave,
  defaultProgress,
  parseSave,
  loadSave,
  writeSave,
  sanitizeSettings,
  sanitizeKeys,
  sanitizeProgress,
  sanitizeAttempt,
  campaignScore,
  crossedExtraLife,
  DEFAULT_KEYS,
  type StorageLike,
  type SaveData,
} from '../src/save';
import { LEVELS } from '../src/data/caves';
import { createSim, serializeSim, START_LIVES, EXTRA_LIFE_EVERY, DIFFICULTY_COUNT } from '../src/game/simulation';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

class ThrowingStorage implements StorageLike {
  getItem(): string | null {
    throw new Error('blocked');
  }
  setItem(): void {
    throw new Error('quota');
  }
  removeItem(): void {
    throw new Error('blocked');
  }
}

describe('default save', () => {
  it('has schema version, five independent difficulties, 3 lives and music settings', () => {
    const s = createDefaultSave('ru');
    expect(s.version).toBe(SCHEMA_VERSION);
    expect(s.firstVisitDone).toBe(false);
    expect(s.settings.lang).toBe('ru');
    expect(s.settings.sfx).toBe(true);
    expect(s.settings.volume).toBe(70);
    expect(s.settings.keys).toEqual(DEFAULT_KEYS);
    expect(s.settings.zoom).toBe(1);
    expect(s.settings.quality).toBe('auto');
    expect(s.settings.smoothMotion).toBe(true);
    expect(s.settings.music).toBe(true);
    expect(s.settings.musicOn).toBe(true);
    expect(s.settings.musicVolume).toBe(0.25);
    for (let d = 1; d <= DIFFICULTY_COUNT; d++) {
      const p = s.progress[String(d)];
      expect(p.unlocked).toBe(1);
      expect(p.completed.length).toBe(LEVELS.length);
      expect(p.completed.every((c) => c === false)).toBe(true);
      expect(p.lives).toBe(START_LIVES);
      expect(p.score).toBe(0);
      expect(p.attempt).toBeNull();
      expect(p.nextExtraLifeAt).toBe(EXTRA_LIFE_EVERY);
    }
    // progress objects are independent
    s.progress['1'].lives = 1;
    s.progress['1'].completed[0] = true;
    expect(s.progress['2'].lives).toBe(3);
    expect(s.progress['2'].completed[0]).toBe(false);
  });
});

describe('save/load round trip and resilience', () => {
  it('writes and reads the save back', () => {
    const st = new MemStorage();
    const save = createDefaultSave('en');
    save.firstVisitDone = true;
    save.selectedDifficulty = 3;
    save.progress['3'].unlocked = 4;
    save.progress['3'].completed[0] = true;
    save.progress['3'].score = 640;
    save.progress['3'].lives = 4;
    save.settings.volume = 35;
    save.settings.keys.up = ['KeyI'];
    expect(writeSave(save, st)).toBe(true);
    const loaded = loadSave(st, 'ru');
    expect(loaded.source).toBe('loaded');
    expect(loaded.save).toEqual(save);
    expect(loaded.save.selectedDifficulty).toBe(3);
    expect(loaded.save.progress['3'].unlocked).toBe(4);
    expect(loaded.save.progress['3'].score).toBe(640);
    expect(loaded.save.settings.keys.up).toEqual(['KeyI']);
  });

  it('returns a fresh save for corrupted JSON without throwing', () => {
    const r = parseSave('{not json', 'en');
    expect(r.source).toBe('corrupted');
    expect(r.save.version).toBe(SCHEMA_VERSION);
    expect(r.save.settings.lang).toBe('en');
    const r2 = parseSave('[]', 'ru');
    expect(r2.source).toBe('corrupted');
    const r3 = parseSave(JSON.stringify({ version: 99, firstVisitDone: true }), 'ru');
    expect(r3.source).toBe('corrupted');
    expect(r3.save.firstVisitDone).toBe(false);
  });

  it('never throws when storage itself fails', () => {
    const bad = new ThrowingStorage();
    const loaded = loadSave(bad, 'ru');
    expect(loaded.source).toBe('corrupted');
    expect(writeSave(createDefaultSave('ru'), bad)).toBe(false);
  });

  it('migrates a v1 flat save to the current schema', () => {
    const legacy = {
      version: 1,
      lang: 'en',
      sfx: false,
      volume: 40,
      difficulty: 2,
      unlocked: [true, true, false],
      cave: 2,
    };
    const r = parseSave(JSON.stringify(legacy), 'ru');
    expect(r.source).toBe('migrated');
    expect(r.save.version).toBe(SCHEMA_VERSION);
    expect(r.save.settings.lang).toBe('en');
    expect(r.save.settings.sfx).toBe(false);
    expect(r.save.settings.volume).toBe(40);
    expect(r.save.settings.keys).toEqual(DEFAULT_KEYS);
    expect(r.save.progress['2'].unlocked).toBe(3);
    expect(r.save.progress['2'].completed[0]).toBe(true);
    expect(r.save.progress['2'].completed[1]).toBe(true);
    expect(r.save.progress['1'].unlocked).toBe(1);
  });

  it('migrates a v2 save, drops missing attempts and keeps progress', () => {
    const legacy = {
      version: 2,
      firstVisitDone: true,
      settings: { sfx: true, volume: 90, zoom: 1.2, quality: 'high', smoothMotion: false, lang: 'ru' },
      progress: {
        '1': { unlocked: 2, completed: [true], currentCave: 1, score: 300, lives: 2, attempt: null },
        '4': { unlocked: 1, completed: [], currentCave: 0, score: 0, lives: 3 },
      },
    };
    const r = parseSave(JSON.stringify(legacy), 'en');
    expect(r.source).toBe('migrated');
    expect(r.save.firstVisitDone).toBe(true);
    expect(r.save.settings.zoom).toBe(1.2);
    expect(r.save.settings.keys).toEqual(DEFAULT_KEYS);
    expect(r.save.progress['1'].unlocked).toBe(2);
    expect(r.save.progress['1'].completed[0]).toBe(true);
    expect(r.save.progress['1'].completed.length).toBe(LEVELS.length);
    expect(r.save.progress['1'].attempt).toBeNull();
    expect(r.save.progress['5'].unlocked).toBe(1);
  });
});

describe('sanitizers', () => {
  it('clamps settings into valid ranges', () => {
    const s = sanitizeSettings({ sfx: 'yes', volume: 999, zoom: 0.01, quality: 'ultra', lang: 'de', keys: 'bad', smoothMotion: 1 }, 'ru');
    expect(s.sfx).toBe(true);
    expect(s.volume).toBe(100);
    expect(s.zoom).toBe(0.6);
    expect(s.quality).toBe('auto');
    expect(s.lang).toBe('ru');
    expect(s.keys).toEqual(DEFAULT_KEYS);
    expect(s.smoothMotion).toBe(true);
  });

  it('removes duplicate or invalid bindings', () => {
    const k = sanitizeKeys({ up: ['KeyW', 'KeyW', 5, '', 'x'.repeat(50)], down: ['KeyW'], left: [], right: ['KeyL'] });
    expect(k.up).toEqual(['KeyW']);
    expect(k.down).toEqual(['ArrowDown']); // duplicate is dropped; direction falls back to its default
    expect(k.left.length).toBeGreaterThan(0);
    expect(k.right).toEqual(['KeyL']);
  });

  it('repairs progress invariants', () => {
    const p = sanitizeProgress({ unlocked: 999, completed: [true, 'yes', true], currentCave: 500, score: -10, lives: 0, nextExtraLifeAt: 1, attempt: 'bad' });
    expect(p.unlocked).toBe(LEVELS.length);
    expect(p.completed.length).toBe(LEVELS.length);
    expect(p.completed[0]).toBe(true);
    expect(p.completed[1]).toBe(false);
    expect(p.completed[2]).toBe(true);
    expect(p.currentCave).toBe(LEVELS.length - 1);
    expect(p.score).toBe(0);
    expect(p.lives).toBe(1);
    expect(p.nextExtraLifeAt).toBe(EXTRA_LIFE_EVERY);
    expect(p.attempt).toBeNull();
  });

  it('accepts only valid, non-finished attempts bound to an existing cave', () => {
    const sim = serializeSim(createSim(LEVELS[0], 1));
    expect(sanitizeAttempt({ caveIndex: 0, sim })).not.toBeNull();
    expect(sanitizeAttempt({ caveIndex: 99, sim })).toBeNull();
    const won = { ...sim, status: 'won' };
    expect(sanitizeAttempt({ caveIndex: 0, sim: won })).toBeNull();
    expect(sanitizeAttempt({ caveIndex: 0, sim: { ...sim, grid: 'broken' } })).toBeNull();
  });

  it('keeps a saved attempt through save/load', () => {
    const st = new MemStorage();
    const save = createDefaultSave('ru');
    const sim = createSim(LEVELS[2], 4);
    save.selectedDifficulty = 4;
    save.progress['4'].attempt = { caveIndex: 2, sim: serializeSim(sim) };
    save.progress['4'].unlocked = 3;
    save.progress['4'].currentCave = 2;
    writeSave(save, st);
    const loaded = loadSave(st, 'ru').save;
    expect(loaded.progress['4'].attempt?.caveIndex).toBe(2);
    expect(loaded.progress['4'].attempt?.sim.required).toBe(LEVELS[2].required[3]);
    const restored = loaded.progress['4'].attempt ? loaded.progress['4'].attempt.sim : null;
    expect(restored?.grid.length).toBeGreaterThan(100);
  });
});

describe('campaign score and extra lives', () => {
  it('campaignScore includes the unfinished attempt', () => {
    const p = defaultProgress();
    p.score = 500;
    expect(campaignScore(p)).toBe(500);
    p.attempt = { caveIndex: 0, sim: serializeSim(createSim(LEVELS[0], 1)) };
    p.attempt.sim.score = 120;
    expect(campaignScore(p)).toBe(620);
  });

  it('grants extra lives at every 500 points, including multiple crossings', () => {
    expect(crossedExtraLife(0, 499, 500)).toEqual({ lives: 0, nextAt: 500 });
    expect(crossedExtraLife(0, 500, 500)).toEqual({ lives: 1, nextAt: 1000 });
    expect(crossedExtraLife(450, 1600, 500)).toEqual({ lives: 3, nextAt: 2000 });
  });

  it('reset of progress does not touch settings or other difficulties', () => {
    const save: SaveData = createDefaultSave('en');
    save.settings.sfx = false;
    save.settings.volume = 15;
    save.settings.keys.up = ['KeyI'];
    save.settings.lang = 'en';
    save.progress['2'].unlocked = 5;
    save.progress['2'].score = 1200;
    save.progress['3'].unlocked = 4;
    // reset difficulty 2 only
    save.progress['2'] = defaultProgress();
    expect(save.settings.sfx).toBe(false);
    expect(save.settings.volume).toBe(15);
    expect(save.settings.keys.up).toEqual(['KeyI']);
    expect(save.settings.lang).toBe('en');
    expect(save.progress['2'].unlocked).toBe(1);
    expect(save.progress['3'].unlocked).toBe(4);
  });
});

describe('storage key', () => {
  it('uses a stable namespaced key', () => {
    expect(STORAGE_KEY).toBe('cosmic-boulder-dash-save');
  });
});

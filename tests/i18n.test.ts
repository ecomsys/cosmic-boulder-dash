import { describe, it, expect } from 'vitest';
import {
  allKeys,
  t,
  hasKey,
  formatNumber,
  formatTime,
  levelName,
  difficultyName,
  resolveLocale,
  detectBrowserLang,
  languageFromPath,
  buildUniverseUrl,
  getLocale,
} from '../src/i18n';
import { LEVELS } from '../src/data/caves';

describe('dictionaries', () => {
  it('ru and en have exactly the same keys', () => {
    const ru = allKeys('ru').sort();
    const en = allKeys('en').sort();
    expect(en).toEqual(ru);
    expect(ru.length).toBeGreaterThan(100);
  });

  it('every key resolves to a non-empty string in both languages', () => {
    for (const key of allKeys('ru')) {
      const r = t('ru', key);
      const e = t('en', key);
      expect(r.length, `ru ${key}`).toBeGreaterThan(0);
      expect(e.length, `en ${key}`).toBeGreaterThan(0);
      expect(r).not.toBe(key);
      expect(e).not.toBe(key);
    }
  });

  it('placeholders match between ru and en', () => {
    const ph = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();
    for (const key of allKeys('ru')) {
      expect(ph(t('ru', key)), `placeholders in ${key}`).toEqual(ph(t('en', key)));
    }
  });

  it('interpolates variables and falls back safely for unknown keys', () => {
    expect(t('ru', 'game.lifeLostReason', { lives: 2 })).toContain('2');
    expect(t('en', 'game.lifeLostReason', { lives: 2 })).toContain('2');
    expect(t('ru', 'no.such.key')).toBe('no.such.key');
    expect(hasKey('en', 'menu.newGame')).toBe(true);
    expect(hasKey('en', 'menu.nope')).toBe(false);
  });

  it('contains no hardcoded Russian text in the English dictionary (except language name)', () => {
    for (const key of allKeys('en')) {
      if (key.startsWith('settings.language')) continue;
      expect(/[А-Яа-яЁё]/.test(t('en', key)), `Cyrillic in en.${key}: ${t('en', key)}`).toBe(false);
    }
  });
});

describe('formatting and names', () => {
  it('formats time from logic ticks', () => {
    expect(formatTime(1800)).toBe('3:00');
    expect(formatTime(95)).toBe('0:10');
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(599)).toBe('1:00');
  });
  it('formats numbers per locale', () => {
    expect(formatNumber(1234, 'en')).toBe('1,234');
    expect(formatNumber(1234, 'ru')).toMatch(/1\s234/);
  });
  it('returns localized cave and difficulty names', () => {
    expect(levelName(LEVELS[0], 'ru')).toBe('Первый шаг');
    expect(levelName(LEVELS[0], 'en')).toBe('First Dig');
    expect(difficultyName('en', 5)).toBe('Master');
    expect(difficultyName('ru', 1)).toBe('Лёгкая');
  });
});

describe('language resolution rules (shared Cosmic routing)', () => {
  it('reads the /ru/ or /en/ path segment, including under a sub-path', () => {
    expect(languageFromPath('/ru/')).toBe('ru');
    expect(languageFromPath('/en/')).toBe('en');
    expect(languageFromPath('/cosmic-boulder-dash/ru/')).toBe('ru');
    expect(languageFromPath('/cosmic-boulder-dash/en/')).toBe('en');
    expect(languageFromPath('/')).toBeNull();
    expect(languageFromPath('/?lang=ru')).toBeNull();
  });

  it('path segment wins over stored choice and browser language', () => {
    expect(resolveLocale({ pathname: '/en/', stored: 'ru', browserLanguages: ['ru-RU'] })).toBe('en');
    expect(resolveLocale({ pathname: '/ru/', stored: 'en', browserLanguages: ['en-US'] })).toBe('ru');
    expect(resolveLocale({ pathname: '/cosmic-boulder-dash/ru/', stored: 'en' })).toBe('ru');
  });

  it('without a path segment uses shared stored choice, then browser language, else EN', () => {
    expect(resolveLocale({ pathname: '/', stored: 'ru', browserLanguages: ['en-US'] })).toBe('ru');
    expect(resolveLocale({ pathname: '/', stored: 'en', browserLanguages: ['ru-RU'] })).toBe('en');
    expect(resolveLocale({ pathname: '/', browserLanguages: ['ru-RU'] })).toBe('ru');
    expect(resolveLocale({ pathname: '/', browserLanguages: ['de-DE'] })).toBe('en');
    expect(resolveLocale({ pathname: '/' })).toBe('en');
    // The query string is never a language source (no ?lang= support).
    expect(resolveLocale({ pathname: '/', browserLanguage: 'ru-RU' })).toBe('ru');
  });

  it('browser language detection picks the first supported language', () => {
    expect(detectBrowserLang('ru')).toBe('ru');
    expect(detectBrowserLang('ru-RU')).toBe('ru');
    expect(detectBrowserLang('en-GB')).toBe('en');
    expect(detectBrowserLang('de-DE', ['fr-FR', 'ru-RU', 'en'])).toBe('ru');
    expect(detectBrowserLang(undefined, ['ru', 'en'])).toBe('ru');
    expect(detectBrowserLang(undefined, undefined)).toBe('en');
  });

  it('builds the Universe link in the active language format', () => {
    const active = getLocale();
    expect(buildUniverseUrl()).toBe(`https://ecomsys.github.io/cosmic-games/${active}/`);
    expect(buildUniverseUrl('https://ecomsys.github.io/cosmic-games/ru/?lang=en#top')).toBe(
      `https://ecomsys.github.io/cosmic-games/${active}/`
    );
  });
});

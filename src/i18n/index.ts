// Localization: separate JSON dictionaries, formatting helpers and shared
// Cosmic Games language routing.
//
// Shared Cosmic routing (same scheme as Cosmic Chess and Cosmic Draughts):
// 1. URL path segment `/ru/` or `/en/` wins.
// 2. Shared storage key `cosmic-universe-lang` (with one-time migration from
//    the legacy keys and the old save's settings.lang).
// 3. Supported browser language (`navigator.languages`).
// 4. English.
//
// The query string never selects a language. Switching language updates the
// URL segment through the History API without a reload; Back/Forward
// (`popstate`) re-applies the language of the history entry.

import ru from './ru.json';
import en from './en.json';
import type { LevelDef } from '../game/simulation';
import type { Lang } from '../save';

export type { Lang };

const DICTS: Record<Lang, unknown> = { ru, en };
export const DEFAULT_LANG: Lang = 'en';
export const UNIVERSE_BASE = 'https://ecomsys.github.io/cosmic-games/';
const STORAGE_KEY = 'cosmic-universe-lang';
const LEGACY_KEYS = ['cosmic-games-lang', 'cosmic-boulder-dash.lang'];
const SAVE_KEY = 'cosmic-boulder-dash-save';

function lookup(dict: unknown, key: string): unknown {
  let cur: unknown = dict;
  for (const part of key.split('.')) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function isSupported(id: unknown): id is Lang {
  return id === 'ru' || id === 'en';
}

export function hasKey(lang: Lang, key: string): boolean {
  return typeof lookup(DICTS[lang], key) === 'string';
}

export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let v = lookup(DICTS[lang], key);
  if (typeof v !== 'string') v = lookup(DICTS.en, key);
  if (typeof v !== 'string') v = lookup(DICTS.ru, key);
  if (typeof v !== 'string') return key;
  if (!vars) return v;
  return v.replace(/\{(\w+)\}/g, (_m, name: string) => (name in vars ? String(vars[name]) : `{${name}}`));
}

export function formatNumber(n: number, lang: Lang): string {
  try {
    return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US').format(n);
  } catch {
    return String(n);
  }
}

/** Format remaining logic ticks (100 ms each) as M:SS. */
export function formatTime(ticks: number, _lang: Lang = 'ru'): string {
  const totalSec = Math.max(0, Math.ceil(ticks / 10));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function levelName(level: LevelDef, lang: Lang): string {
  return lang === 'ru' ? level.nameRu : level.nameEn;
}

export function difficultyName(lang: Lang, difficulty: number): string {
  return t(lang, `difficulty.${difficulty}`);
}

/** Language from a pathname's last segment (`/cosmic-boulder-dash/ru/` → `ru`), or null. */
export function languageFromPath(pathname: string): Lang | null {
  if (typeof pathname !== 'string') return null;
  const segments = pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  return isSupported(last) ? last : null;
}

/** Browser language rule: first supported browser language, else English. */
export function detectBrowserLang(navLang: string | undefined, navLangs: readonly string[] = []): Lang {
  const list = navLangs.length ? navLangs : [navLang ?? ''];
  for (const value of list) {
    const prefix = String(value ?? '').toLowerCase().split('-')[0];
    if (isSupported(prefix)) return prefix;
  }
  const first = (navLang || 'en').toLowerCase();
  return first.startsWith('ru') ? 'ru' : 'en';
}

/**
 * Pure priority resolution (path > stored > browser > EN), exported for tests.
 * The query string is never consulted.
 */
export function resolveLocale({
  pathname = '',
  stored = null,
  browserLanguages = [],
  browserLanguage = undefined,
}: {
  pathname?: string;
  stored?: string | null;
  browserLanguages?: readonly string[];
  browserLanguage?: string;
} = {}): Lang {
  const fromPath = languageFromPath(pathname);
  if (fromPath) return fromPath;
  if (isSupported(stored)) return stored;
  return detectBrowserLang(browserLanguage, browserLanguages);
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readStoredLocale(): Lang | null {
  const shared = storageGet(STORAGE_KEY);
  if (isSupported(shared)) return shared;
  for (const key of LEGACY_KEYS) {
    const legacy = storageGet(key);
    if (isSupported(legacy)) return legacy;
  }
  // One-time migration from the old save's settings.lang.
  try {
    const raw = storageGet(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { settings?: { lang?: unknown } };
      const lang = parsed?.settings?.lang;
      if (isSupported(lang)) return lang;
    }
  } catch {
    /* ignore broken or missing save */
  }
  return null;
}

function writeStoredLocale(id: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    /* storage may be unavailable (private mode) */
  }
}

function readBrowserLocale(): Lang | null {
  try {
    const list = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const value of list) {
      const prefix = String(value ?? '').toLowerCase().split('-')[0];
      if (isSupported(prefix)) return prefix;
    }
  } catch {
    /* navigator may be unavailable */
  }
  return null;
}

function currentPathname(): string {
  try {
    if (typeof window !== 'undefined' && window.location) return window.location.pathname || '';
  } catch {
    /* ignore */
  }
  try {
    if (typeof location !== 'undefined' && location) return location.pathname || '';
  } catch {
    /* ignore */
  }
  return '';
}

/**
 * Detect the active locale with the shared priority (path > stored > browser
 * > EN). A detected segment or migrated legacy value is persisted to the
 * shared key, so later segment-less visits (root URL, PWA launch) keep it.
 */
export function detectLocale(pathname: string = currentPathname()): Lang {
  const fromPath = languageFromPath(pathname);
  if (fromPath) {
    writeStoredLocale(fromPath);
    return fromPath;
  }
  const stored = readStoredLocale();
  if (stored) {
    writeStoredLocale(stored);
    return stored;
  }
  return readBrowserLocale() ?? DEFAULT_LANG;
}

let current: Lang = detectLocale();
const listeners = new Set<(lang: Lang) => void>();

/** Path for `id`: current app prefix with the locale segment set to id. */
function pathForLocale(id: Lang, pathname: string = currentPathname()): string {
  const segments = String(pathname).split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  if (isSupported(last)) segments.pop();
  segments.push(id);
  return `/${segments.join('/')}/`;
}

function syncLocaleUrl(next: Lang, previous: Lang): void {
  try {
    if (typeof window === 'undefined' || !window.location || !window.history) return;
    const desired = pathForLocale(next, window.location.pathname);
    if (window.location.pathname === desired) {
      if (window.history.state?.locale !== next) {
        window.history.replaceState({ locale: next }, '', window.location.href);
      }
      return;
    }
    if (window.history.state?.locale !== previous) {
      window.history.replaceState({ locale: previous }, '', window.location.href);
    }
    window.history.pushState({ locale: next }, '', desired);
  } catch {
    /* history may be unavailable; the in-place switch still applies */
  }
}

function setMeta(selector: string, attr: string, value: string): void {
  try {
    const el = document.querySelector(selector);
    if (el && value) el.setAttribute(attr, value);
  } catch {
    /* ignore */
  }
}

// Static root canonical/og:url captured once, before any in-place switch
// rewrites them. Back to the segment-less root restores these (x-default).
let rootCanonical: string | null = null;
let rootOgUrl: string | null = null;
try {
  if (typeof document !== 'undefined') {
    rootCanonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null;
    rootOgUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content') || null;
  }
} catch {
  /* ignore */
}

function absoluteLocaleUrl(id: Lang): string {
  try {
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (link?.href) {
      const url = new URL(link.href);
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1];
      if (isSupported(last)) segments.pop();
      segments.push(id);
      url.pathname = `/${segments.join('/')}/`;
      url.search = '';
      url.hash = '';
      return url.href;
    }
  } catch {
    /* fall through to the current origin */
  }
  try {
    return new URL(pathForLocale(id), window.location.href).href;
  } catch {
    return `/${id}/`;
  }
}

/** Keep title, description, social tags, canonical and <html lang> in sync. */
export function applyDocumentLocale(): void {
  try {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = current;
    const title = t(current, 'meta.title');
    const description = t(current, 'meta.description');
    document.title = title;
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:locale"]', 'content', current === 'ru' ? 'ru_RU' : 'en_US');
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
    if (languageFromPath(currentPathname())) {
      const localeUrl = absoluteLocaleUrl(current);
      setMeta('link[rel="canonical"]', 'href', localeUrl);
      setMeta('meta[property="og:url"]', 'content', localeUrl);
    } else {
      if (rootCanonical) setMeta('link[rel="canonical"]', 'href', rootCanonical);
      if (rootOgUrl) setMeta('meta[property="og:url"]', 'content', rootOgUrl);
    }
    syncSwitches();
  } catch {
    /* ignore */
  }
}

function syncSwitches(): void {
  try {
    if (typeof document === 'undefined') return;
    for (const btn of document.querySelectorAll<HTMLElement>('[data-lang]')) {
      const active = btn.dataset.lang === current;
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  } catch {
    /* ignore */
  }
}

/**
 * Switch language instantly (no reload): persist to the shared key, move the
 * URL to `/<id>/` via the History API (unless `push: false`, used by popstate
 * where the address already names the target), sync document metadata and
 * notify listeners. Returns true when the language actually changed.
 */
export function setLocale(id: Lang, { persist = true, push = true }: { persist?: boolean; push?: boolean } = {}): boolean {
  const next = isSupported(id) ? id : DEFAULT_LANG;
  const previous = current;
  if (persist) writeStoredLocale(next);
  const changed = next !== current;
  current = next;
  if (push) syncLocaleUrl(next, previous);
  applyDocumentLocale();
  for (const fn of listeners) {
    try {
      fn(current);
    } catch {
      /* a broken listener must not break the switch */
    }
  }
  return changed;
}

export function getLocale(): Lang {
  return current;
}

export function onLocaleChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Cosmic Games URL for the active language as a path segment
 * (`/cosmic-games/ru/` or `/cosmic-games/en/`), matching the neighbours.
 */
export function buildUniverseUrl(base: string = UNIVERSE_BASE): string {
  const lang = isSupported(current) ? current : DEFAULT_LANG;
  try {
    const url = new URL(base, typeof window !== 'undefined' ? window.location.href : 'https://ecomsys.github.io/');
    url.searchParams.delete('lang');
    url.hash = '';
    const segments = url.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (isSupported(last)) segments.pop();
    segments.push(lang);
    url.pathname = `/${segments.join('/')}/`;
    return url.href;
  } catch {
    return `${String(base).replace(/\?.*$/, '')}${lang}/`;
  }
}

/**
 * Bind a "back to Universe" link: keep its href rebuilt from the current
 * language at bind time, on every language change, and on click. Navigation
 * stays the link's plain default (no preventDefault, no window.open).
 */
export function bindUniverseLink(el: Element | null): void {
  if (!el || (el as HTMLElement).dataset.universeBound) return;
  (el as HTMLElement).dataset.universeBound = 'true';
  const base = el.getAttribute('href') || UNIVERSE_BASE;
  const refresh = (): void => {
    writeStoredLocale(isSupported(current) ? current : DEFAULT_LANG);
    el.setAttribute('href', buildUniverseUrl(base));
  };
  refresh();
  onLocaleChange(refresh);
  el.addEventListener('click', refresh);
}

// Back/Forward: the address (or the locale tag stored on the entry when the
// entry is the segment-less root) names the language to show. No new history
// entry is created here.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  try {
    if (window.history && !window.history.state?.locale) {
      window.history.replaceState({ locale: current }, '', window.location.href);
    }
  } catch {
    /* ignore */
  }
  window.addEventListener('popstate', (event) => {
    const fromState = event.state?.locale;
    const target = isSupported(fromState) ? fromState : detectLocale();
    if (target !== current) setLocale(target, { persist: true, push: false });
    else writeStoredLocale(target);
  });
}

export function allKeys(lang: Lang): string[] {
  const out: string[] = [];
  const walk = (obj: unknown, prefix: string): void => {
    if (typeof obj === 'string') {
      out.push(prefix);
      return;
    }
    if (typeof obj === 'object' && obj !== null) {
      for (const k of Object.keys(obj as Record<string, unknown>)) {
        walk((obj as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k);
      }
    }
  };
  walk(DICTS[lang], '');
  return out;
}

/** HTML escape for strings inserted into templates. */
export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

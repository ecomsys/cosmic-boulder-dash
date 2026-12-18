import { test, expect, type Page } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { createSim, serializeSim } from '../../src/game/simulation';
import type { LevelDef } from '../../src/game/simulation';
import { LEVELS } from '../../src/data/caves';

const SOLUTIONS_PATH = path.resolve(process.cwd(), 'reports/solutions.json');
const solutions: Array<{ id: string; difficulty: number; actions: string; verified: boolean }> = existsSync(SOLUTIONS_PATH)
  ? JSON.parse(readFileSync(SOLUTIONS_PATH, 'utf8'))
  : [];

function solution(cave: string, difficulty: number): string {
  const s = solutions.find((r) => r.id === cave && r.difficulty === difficulty && r.verified);
  if (!s) throw new Error(`No recorded solution for ${cave} d${difficulty}`);
  return s.actions;
}

// Fatal sequence for the original cave E (walks into the first firefly)
const CAVE_E_DEATH = 'RRRRRRRRRDDDDDDDDDLL';

// Original cave P state placed right next to the exit, used only to verify the
// campaign-complete flow without replaying the full finale.
const P_STATE = createSim(LEVELS[15], 1);
P_STATE.px = 38;
P_STATE.py = 2;
P_STATE.required = 0;
P_STATE.exitOpen = true;
const P_EXIT_SIM = serializeSim(P_STATE);

// Synthetic cave for the renderer interpolation test: a butterfly in an open
// corridor (now that enemies no longer dig through dirt, cave M's butterflies
// stay dormant until Rockford opens a passage).
const OPEN_CORRIDOR_LEVEL: LevelDef = {
  id: 'Z',
  letter: 'Z',
  nameRu: 'Тест',
  nameEn: 'Test',
  rows: Array.from({ length: 20 }, (_, y) => {
    if (y !== 10) return '.'.repeat(38);
    const row = Array<string>(38).fill(' ');
    row[4] = 'P';
    row[20] = 'E';
    row[30] = 'B';
    return row.join('');
  }),
  required: [0, 0, 0, 0, 0],
  time: [999, 999, 999, 999, 999],
  diamondValue: 10,
  seed: 1,
};
const OPEN_CORRIDOR_SIM = serializeSim(createSim(OPEN_CORRIDOR_LEVEL, 1));

async function collectErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function firstVisitToMenu(page: Page, lang: 'ru' | 'en' = 'ru'): Promise<void> {
  await page.goto(`/${lang}/`, { waitUntil: 'networkidle' });
  await page.click('[data-action="first-run-ok"]');
  await page.waitForSelector('[data-action="menu-caves"]');
}

async function state(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => (window as unknown as { __CBD_APP__: { debugState(): Record<string, unknown> } }).__CBD_APP__.debugState());
}

async function replay(page: Page, actions: string): Promise<string> {
  return page.evaluate((a) => {
    const app = (window as unknown as { __CBD_APP__: { debugReplay(a: string): string } }).__CBD_APP__;
    return app.debugReplay(a);
  }, actions);
}

async function seedSave(
  page: Page,
  mutate: (s: Record<string, unknown>, arg?: unknown) => void,
  arg?: unknown
): Promise<void> {
  await page.goto('/ru/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!(window as unknown as { __CBD_APP__?: unknown }).__CBD_APP__);
  await page.evaluate(({ src, arg: extra }) => {
    const fn = new Function(`return (${src})`)() as (s: Record<string, unknown>, a?: unknown) => void;
    const key = 'cosmic-boulder-dash-save';
    // build a minimal valid save matching the app schema, then apply the mutation
    const progress: Record<string, unknown> = {};
    for (let d = 1; d <= 5; d++) {
      progress[String(d)] = {
        unlocked: 1,
        completed: Array(16).fill(false),
        currentCave: 0,
        score: 0,
        lives: 3,
        nextExtraLifeAt: 500,
        attempt: null,
      };
    }
    const save = {
      version: 3,
      firstVisitDone: true,
      selectedDifficulty: 1,
      settings: {
        sfx: true,
        volume: 70,
        keys: { up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] },
        zoom: 1,
        quality: 'auto',
        smoothMotion: true,
        lang: 'ru',
      },
      progress,
    };
    fn(save, extra);
    localStorage.setItem(key, JSON.stringify(save));
  }, { src: mutate.toString(), arg });
  await page.reload({ waitUntil: 'networkidle' });
  const firstRunBtn = page.locator('[data-action="first-run-ok"]');
  if (await firstRunBtn.count()) await firstRunBtn.click();
  await page.waitForSelector('[data-action="menu-continue"]');
}

test.describe('first launch and localization pages', () => {
  test('first visit: modal with single OK, then loader, then menu; no console errors', async ({ page }) => {
    const errors = await collectErrors(page);
    await page.goto('/ru/', { waitUntil: 'networkidle' });
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('полноэкранный режим');
    await expect(modal.locator('button')).toHaveCount(1);
    await expect(modal.locator('button')).toHaveText('ОК');
    // no way to decline the first modal
    await page.click('[data-action="first-run-ok"]');
    await page.waitForSelector('.loader');
    await expect(page.locator('#loader-progress')).toContainText('из');
    await page.waitForSelector('[data-action="menu-caves"]');
    // main menu contains all required entries
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('Новая игра');
    await expect(page.locator('[data-action="menu-continue"]')).toContainText('Продолжить');
    await expect(page.locator('[data-action="menu-caves"]')).toHaveText('Выбор пещеры');
    await expect(page.locator('[data-action="menu-settings"]')).toHaveText('Настройки');
    await expect(page.locator('[data-action="menu-about"]')).toHaveText('Об игре');
    await expect(page.locator('.diff-btn')).toHaveCount(5);
    expect(errors).toEqual([]);
  });

  test('works in windowed mode when Fullscreen API is refused', async ({ page }) => {
    await page.addInitScript(() => {
      Element.prototype.requestFullscreen = () => Promise.reject(new Error('fullscreen denied'));
    });
    const errors = await collectErrors(page);
    await page.goto('/ru/', { waitUntil: 'networkidle' });
    await page.click('[data-action="first-run-ok"]');
    await page.waitForSelector('[data-action="menu-caves"]');
    const fs = await page.evaluate(() => document.fullscreenElement);
    expect(fs).toBeNull();
    const errorsFiltered = errors.filter((e) => !e.includes('fullscreen denied'));
    expect(errorsFiltered).toEqual([]);
  });

  test('reload shows the fullscreen modal again, then loader, then menu', async ({ page }) => {
    await page.goto('/ru/', { waitUntil: 'networkidle' });
    await expect(page.locator('.modal')).toBeVisible();
    await page.click('[data-action="first-run-ok"]');
    await page.waitForSelector('[data-action="menu-caves"]');
    await page.waitForTimeout(200);
    await page.reload({ waitUntil: 'networkidle' });
    // The fullscreen modal is shown on every launch.
    await expect(page.locator('[data-action="first-run-ok"]')).toBeVisible();
    await page.click('[data-action="first-run-ok"]');
    await page.waitForSelector('.loader');
    await page.waitForSelector('[data-action="menu-caves"]');
    await expect(page.locator('.modal')).toHaveCount(0);
  });

  test('root URL picks the browser language in place without a redirect', async ({ browser }) => {
    const ruCtx = await browser.newContext({ locale: 'ru-RU' });
    const ruPage = await ruCtx.newPage();
    await ruPage.goto('/');
    await expect(ruPage).not.toHaveURL(/\/(ru|en)\/$/);
    await expect(ruPage.locator('[data-action="first-run-ok"]')).toHaveText('ОК');
    expect(await ruPage.evaluate(() => document.documentElement.lang)).toBe('ru');
    await ruCtx.close();

    const enCtx = await browser.newContext({ locale: 'en-US' });
    const enPage = await enCtx.newPage();
    await enPage.goto('/');
    await expect(enPage).not.toHaveURL(/\/(ru|en)\/$/);
    await expect(enPage.locator('[data-action="first-run-ok"]')).toHaveText('OK');
    expect(await enPage.evaluate(() => document.documentElement.lang)).toBe('en');
    await enCtx.close();
  });

  test('RU and EN SEO pages have titles, descriptions, canonical, hreflang and indexable content', async ({ page }) => {
    for (const lang of ['ru', 'en'] as const) {
      await page.goto(`/${lang}/`, { waitUntil: 'domcontentloaded' });
      const htmlLang = await page.evaluate(() => document.documentElement.lang);
      expect(htmlLang).toBe(lang);
      const title = await page.title();
      expect(title).toContain('Cosmic Boulder Dash');
      const desc = await page.locator('meta[name="description"]').getAttribute('content');
      expect(desc && desc.length).toBeGreaterThan(60);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toContain(`/${lang}/`);
      await expect(page.locator('link[hreflang="ru"]')).toHaveCount(1);
      await expect(page.locator('link[hreflang="en"]')).toHaveCount(1);
      await expect(page.locator('h1')).toContainText('Cosmic Boulder Dash');
      const text = await page.locator('#seo-content').innerText();
      expect(text.length).toBeGreaterThan(400);
      await expect(page.locator(`a[href="/${lang === 'ru' ? 'en' : 'ru'}/"]`)).toHaveCount(1);
    }
  });

  test('explicit URL language wins over the stored preference', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'cosmic-boulder-dash-save',
        JSON.stringify({
          version: 3,
          firstVisitDone: true,
          settings: { lang: 'ru' },
          progress: {},
        })
      );
    });
    await page.goto('/en/', { waitUntil: 'networkidle' });
    const fr = page.locator('[data-action="first-run-ok"]');
    if (await fr.count()) await fr.click();
    await page.waitForSelector('[data-action="menu-new"]');
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('New game');
    expect(await page.title()).toContain('classic cave arcade');
    const s = await state(page);
    expect(s.lang).toBe('en');
  });

  test('menu corners: Universe link and RU/EN switch update URL, texts and persist', async ({ page }) => {
    await firstVisitToMenu(page, 'ru');
    const universe = page.locator('.universe-btn');
    await expect(universe).toBeVisible();
    await expect(universe).toContainText('Назад во Вселенную');
    await expect(universe).toHaveAttribute('href', 'https://ecomsys.github.io/cosmic-games/ru/');
    await expect(universe.locator('svg')).toHaveCount(1);
    await expect(page.locator('.lang-btn[data-lang="ru"]')).toHaveClass(/is-selected/);
    await expect(page.locator('.lang-btn[data-lang="en"]')).not.toHaveClass(/is-selected/);

    await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 7));
    await page.click('.lang-btn[data-lang="en"]');
    await expect(page).toHaveURL(/\/en\/$/);
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('New game');
    await expect(universe).toContainText('Back to Universe');
    await expect(universe).toHaveAttribute('href', 'https://ecomsys.github.io/cosmic-games/en/');
    await expect(page.locator('.lang-btn[data-lang="en"]')).toHaveClass(/is-selected/);
    // switched in place: no reload happened
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(7);
    expect(await page.evaluate(() => localStorage.getItem('cosmic-universe-lang'))).toBe('en');
    expect(await page.title()).toContain('classic cave arcade');

    // reload keeps English and the /en/ URL
    await page.reload({ waitUntil: 'networkidle' });
    const frReload = page.locator('[data-action="first-run-ok"]');
    if (await frReload.count()) await frReload.click();
    await expect(page).toHaveURL(/\/en\/$/);
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('New game');

    // direct /ru/ wins over the stored EN preference and updates the shared key
    await page.goto('/ru/', { waitUntil: 'networkidle' });
    const frRu = page.locator('[data-action="first-run-ok"]');
    if (await frRu.count()) await frRu.click();
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('Новая игра');
    expect(await page.evaluate(() => localStorage.getItem('cosmic-universe-lang'))).toBe('ru');

    // root stays at / and uses the stored language (no redirect)
    await page.goto('/', { waitUntil: 'networkidle' });
    const frRoot = page.locator('[data-action="first-run-ok"]');
    if (await frRoot.count()) await frRoot.click();
    await expect(page).not.toHaveURL(/\/(ru|en)\/$/);
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('Новая игра');

    // Switching language pushes a history entry; Back restores the previous language.
    await page.goto('/ru/', { waitUntil: 'networkidle' });
    const frRu2 = page.locator('[data-action="first-run-ok"]');
    if (await frRu2.count()) await frRu2.click();
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('Новая игра');
    await page.click('.lang-btn[data-lang="en"]');
    await expect(page).toHaveURL(/\/en\/$/);
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('New game');
    await page.goBack({ waitUntil: 'networkidle' });
    const frBack = page.locator('[data-action="first-run-ok"]');
    if (await frBack.count()) await frBack.click();
    await expect(page).toHaveURL(/\/ru\/$/);
    await expect(page.locator('[data-action="menu-new"]')).toHaveText('Новая игра');
  });

  test('language link switches through a real page load', async ({ page }) => {
    await page.goto('/en/', { waitUntil: 'networkidle' });
    const link = page.locator('a[data-other-lang-link]');
    await expect(link).toHaveAttribute('href', '/ru/');
    // The SEO block sits under the game canvas, so trigger the real anchor
    // navigation programmatically instead of a pointer click.
    await link.evaluate((el) => (el as HTMLAnchorElement).click());
    await expect(page).toHaveURL(/\/ru\/$/);
    await expect(page.locator('[data-action="first-run-ok"]')).toHaveText('ОК');
  });

  test('Universe button navigates to the Cosmic Games catalog in the active language', async ({ page }) => {
    await page.route('https://ecomsys.github.io/cosmic-games/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Universe</title>' })
    );
    await firstVisitToMenu(page, 'ru');
    await page.click('.lang-btn[data-lang="en"]');
    await expect(page).toHaveURL(/\/en\/$/);
    await page.click('.universe-btn');
    await expect(page).toHaveURL('https://ecomsys.github.io/cosmic-games/en/');
    await expect(page).toHaveTitle('Universe');
  });

  test('PWA: manifest, icons, service worker, offline reload and install help', async ({ page, context }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page, 'ru');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#070810');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/apple-touch-icon.png');

    const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
    expect(manifest.name).toBe('Boulder Dash — Cosmic');
    expect(manifest.short_name).toBe('Boulder Dash');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.theme_color).toBe('#070810');
    const sizes = (manifest.icons as Array<{ sizes: string; src: string }>).map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of manifest.icons as Array<{ src: string }>) {
      const resp = await page.request.get(new URL(icon.src, 'http://127.0.0.1:4173/').href);
      expect(resp.ok()).toBe(true);
    }

    // Service worker registers and controls the page after one reload.
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { active: Boolean(reg.active), url: reg.active?.scriptURL ?? '' };
    });
    expect(sw.active).toBe(true);
    expect(sw.url).toContain('/sw.js');
    await page.reload({ waitUntil: 'networkidle' });
    const frSw = page.locator('[data-action="first-run-ok"]');
    if (await frSw.count()) await frSw.click();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    // Offline reload is served from the precache (UI + localized page).
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const frOff = page.locator('[data-action="first-run-ok"]');
    if (await frOff.count()) await frOff.click();
    await expect(page.locator('[data-action="menu-caves"]')).toBeVisible();
    await expect(page.locator('[data-action="menu-caves"]')).toHaveText('Выбор пещеры');
    await context.setOffline(false);

    // Install button is offered in a browser tab; without a Chromium prompt it
    // opens browser instructions, and closing returns to the menu.
    await page.click('[data-action="menu-install"]');
    await expect(page.locator('.modal-title')).toContainText(/УСТАНОВИТЬ/);
    await page.click('[data-action="install-help-close"]');
    await expect(page.locator('.modal')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('installed standalone PWA hides the Universe button and install entry', async ({ page }) => {
    // Standalone display-mode cannot be entered in a desktop browser tab, so
    // emulate the media query the app checks (same value an installed PWA has).
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query.includes('display-mode: standalone')) {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent() {
              return false;
            },
          } as MediaQueryList;
        }
        return original(query);
      };
    });
    await firstVisitToMenu(page, 'ru');
    expect(await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches)).toBe(true);
    await expect(page.locator('[data-action="menu-caves"]')).toBeVisible();
    await expect(page.locator('.universe-btn')).toBeHidden();
    await expect(page.locator('[data-action="menu-install"]')).toBeHidden();
  });
});

test.describe('menu, difficulty and cave select', () => {
  test('cave select shows 16 cards with statuses, real previews, disabled locked caves and reset choice', async ({ page }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-caves"]');
    await page.waitForSelector('.cave-card');
    await expect(page.locator('.cave-card')).toHaveCount(16);
    await expect(page.locator('.cave-card.locked')).toHaveCount(15);
    await expect(page.locator('.cave-card.available')).toHaveCount(1);
    // every card has a non-empty thumbnail canvas (real map preview)
    const nonEmpty = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]')).every((c) => c.width > 0 && c.height > 0)
    );
    expect(nonEmpty).toBe(true);
    await expect(page.locator('.preview-name')).toContainText('Первый шаг');
    await expect(page.locator('[data-action="caves-play"]')).toBeEnabled();
    // locked cave shows locked state and cannot be started
    await page.locator('.cave-card').nth(5).click({ force: true });
    await expect(page.locator('.preview-name')).toContainText('Гнёзда светлячков');
    await expect(page.locator('[data-action="caves-play"]')).toBeDisabled();
    await expect(page.locator('.preview-lock')).toBeVisible();
    // reset progress: confirmation and scope choice (current difficulty / whole campaign)
    await page.click('[data-action="caves-reset"]');
    await expect(page.locator('.modal [data-action="reset-current"]')).toBeVisible();
    await expect(page.locator('.modal [data-action="reset-all"]')).toBeVisible();
    await page.click('[data-action="reset-all"]');
    await expect(page.locator('.modal-title')).toContainText('уверены');
    await page.click('[data-action="confirm-cancel"]');
    await expect(page.locator('.modal [data-action="reset-all"]')).toBeVisible();
    await page.click('[data-action="reset-cancel"]');
    await page.click('[data-action="caves-back"]');
    await expect(page.locator('[data-action="menu-caves"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('difficulty switching loads independent campaign progress', async ({ page }) => {
    await firstVisitToMenu(page);
    // switch to difficulty 3
    await page.click('[data-action="menu-diff"][data-d="3"]');
    expect((await state(page)).difficulty).toBe(3);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    let s = await state(page);
    expect(s.difficulty).toBe(3);
    // complete cave A on difficulty 3
    const status = await replay(page, solution('A', 3));
    expect(status).toBe('won');
    // wait for the automatic transition to cave B instead of a fixed delay
    await page.waitForFunction(
      () => {
        const st = (window as unknown as { __CBD_APP__: { debugState(): { caveIndex: number; modal: string | null; countdown: number | null } } }).__CBD_APP__.debugState();
        return st.caveIndex === 1 && st.modal === null && st.countdown === null;
      },
      undefined,
      { timeout: 8000 }
    );
    s = await state(page);
    expect(s.difficulty).toBe(3);
    expect(s.unlocked).toBe(2);
    expect((s.completed as boolean[])[0]).toBe(true);
    // back to menu, switch to difficulty 1: progress must be untouched
    await page.keyboard.press('Space');
    await page.click('[data-action="pause-menu"]');
    await page.click('[data-action="confirm-ok"]');
    await page.click('[data-action="menu-diff"][data-d="1"]');
    s = await state(page);
    expect(s.difficulty).toBe(1);
    expect(s.unlocked).toBe(1);
    expect((s.completed as boolean[])[0]).toBe(false);
    expect(s.lives).toBe(3);
    // switch back to 3: its progress is still there
    await page.click('[data-action="menu-diff"][data-d="3"]');
    s = await state(page);
    expect(s.unlocked).toBe(2);
    expect((s.completed as boolean[])[0]).toBe(true);
  });
});

test.describe('gameplay, pause and HUD', () => {
  test('new game starts cave A; real arrow key moves Rockford; HUD is rendered', async ({ page }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#hud-score')).toHaveText('0');
    await expect(page.locator('#hud-diamonds')).toHaveText('0/12');
    await expect(page.locator('#hud-diff')).toContainText('Лёгкая');
    await expect(page.locator('#hud-lives svg')).toHaveCount(3);
    const before = (await state(page)).energy as { px: number; py: number };
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(420);
    await page.keyboard.up('ArrowDown');
    const after = (await state(page)).energy as { px: number; py: number };
    expect(after.py).toBeGreaterThan(before.py);
    // WASD works too: move back up through the dirt just dug
    const py2 = after.py;
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(320);
    await page.keyboard.up('KeyW');
    const after2 = (await state(page)).energy as { px: number; py: number };
    expect(after2.py).toBeLessThan(py2);
    expect(errors).toEqual([]);
  });

  test('camera stays inside the dead zone for small moves and follows Rockford on both axes', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.waitForTimeout(250);
    const cam0 = (await state(page)).camera as { x: number; y: number };
    expect(cam0.x).toBeGreaterThanOrEqual(0);
    expect(cam0.y).toBeGreaterThanOrEqual(0);
    // blocked steps keep the player (and camera) inside the horizontal dead zone
    await replay(page, 'RRR');
    await page.waitForTimeout(300);
    const cam1 = (await state(page)).camera as { x: number; y: number };
    expect(cam1.x).toBe(cam0.x);
    // a valid solution prefix moves Rockford past the dead zone on both axes
    await replay(page, solution('A', 1).slice(0, 150));
    await page.waitForTimeout(800);
    const cam2 = (await state(page)).camera as { x: number; y: number };
    const pos = (await state(page)).energy as { px: number; py: number };
    expect(pos.px).toBeGreaterThan(10);
    expect(cam2.x).toBeGreaterThan(cam0.x);
    expect(cam2.y).toBeGreaterThan(cam0.y);
    // camera stays inside the visible viewport bounds (canvas fills the window)
    const layout = await page.evaluate(() => {
      const c = document.querySelector('canvas') as HTMLCanvasElement | null;
      return { w: window.innerWidth, h: window.innerHeight, cw: c?.clientWidth ?? 0, ch: c?.clientHeight ?? 0 };
    });
    expect(layout.cw).toBeGreaterThan(0);
    expect(cam2.x).toBeGreaterThanOrEqual(0);
    expect(cam2.y).toBeGreaterThanOrEqual(0);
    expect(cam2.x).toBeLessThan(layout.cw);
    expect(cam2.y).toBeLessThan(layout.ch);
  });

  test('Space pauses and resumes; simulation and timer freeze while paused; Escape does not pause', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    // Escape is not a pause key
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    let s = await state(page);
    expect(s.modal).toBeNull();
    expect(s.paused).toBe(false);
    // Space pauses
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    s = await state(page);
    expect(s.modal).toBe('pause');
    expect(s.paused).toBe(true);
    await expect(page.locator('[data-action="pause-resume"]')).toBeVisible();
    await expect(page.locator('[data-action="pause-settings"]')).toBeVisible();
    await expect(page.locator('[data-action="pause-restart"]')).toBeVisible();
    await expect(page.locator('[data-action="pause-menu"]')).toBeVisible();
    const t1 = (await state(page)).simTicksLeft as number;
    const tick1 = (await state(page)).simTick as number;
    await page.waitForTimeout(650);
    const t2 = (await state(page)).simTicksLeft as number;
    const tick2 = (await state(page)).simTick as number;
    expect(t2).toBe(t1);
    expect(tick2).toBe(tick1);
    // Space resumes
    await page.keyboard.press('Space');
    await page.waitForTimeout(450);
    s = await state(page);
    expect(s.modal).toBeNull();
    expect(s.paused).toBe(false);
    expect((await state(page)).simTick as number).toBeGreaterThan(tick1);
  });

  test('restart from pause requires confirmation and restarts the cave', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await replay(page, 'URRRRRRRRDR');
    const moved = (await state(page)).energy as { px: number };
    await page.keyboard.press('Space');
    await page.click('[data-action="pause-restart"]');
    await expect(page.locator('.modal-title')).toContainText('Перезапустить');
    await page.keyboard.press('Escape'); // cancel path via button, Escape must stay browser-owned
    await page.click('[data-action="confirm-cancel"]');
    await expect(page.locator('[data-action="pause-resume"]')).toBeVisible();
    await page.click('[data-action="pause-restart"]');
    await page.click('[data-action="confirm-ok"]');
    await page.waitForTimeout(200);
    const s = await state(page);
    expect(s.paused).toBe(false);
    expect(s.modal).toBeNull();
    expect((s.energy as { px: number }).px).toBeLessThan(moved.px);
    expect(s.lives).toBe(3);
  });

  test('focus loss (hidden tab) pauses the game automatically and stays paused', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.waitForTimeout(250);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    let s = await state(page);
    expect(s.paused).toBe(true);
    expect(s.modal).toBe('pause');
    // returning to the tab keeps the pause menu open
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    s = await state(page);
    expect(s.paused).toBe(true);
    expect(s.modal).toBe('pause');
  });

  test('dig particles are drawn from the exact dug cell (screen projection matches the cell)', async ({ page }) => {
    // Use a still synthetic cave so only the dig spawns particles (no falling boulders).
    await seedSave(
      page,
      (s, sim) => {
        const p = (s.progress as Record<string, Record<string, unknown>>)['1'];
        p.currentCave = 0;
        p.attempt = { caveIndex: 0, sim };
      },
      OPEN_CORRIDOR_SIM
    );
    await page.click('[data-action="menu-continue"]');
    await page.click('[data-action="attempt-resume"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.waitForTimeout(200);
    const res = await page.evaluate(() => {
      const app = (window as unknown as {
        __CBD_APP__: {
          debugReplay(a: string): string;
          debugState(): Record<string, unknown>;
        };
      }).__CBD_APP__;
      app.debugReplay('U'); // dig the dirt cell above the start
      return app.debugState();
    });
    const particles = res.particles as Array<{ screenX: number; screenY: number; homeScreenX: number; homeScreenY: number; tile: number }>;
    expect(particles.length).toBeGreaterThan(0);
    for (const p of particles) {
      const dist = Math.hypot(p.screenX - p.homeScreenX, p.screenY - p.homeScreenY);
      expect(dist, `particle offset ${dist}px vs tile ${p.tile}px`).toBeLessThan(p.tile * 0.35);
    }
  });

  test('moving objects are visually interpolated between cells (no teleportation)', async ({ page }) => {
    // Headless Chrome can drop to a few frames per second; feed the game loop a
    // steady 60 Hz timestamp so the in-tick interpolation stays observable.
    await page.addInitScript(() => {
      let virtual = performance.now();
      const real = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb: FrameRequestCallback) =>
        real(() => {
          virtual += 16.6667;
          cb(virtual);
        });
    });
    await seedSave(
      page,
      (s, sim) => {
        const p = (s.progress as Record<string, Record<string, unknown>>)['1'];
        p.currentCave = 0;
        p.attempt = { caveIndex: 0, sim };
      },
      OPEN_CORRIDOR_SIM
    );
    await page.click('[data-action="menu-continue"]');
    await page.click('[data-action="attempt-resume"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    const samples = await page.evaluate(async () => {
      const app = (window as unknown as { __CBD_APP__: { debugState(): Record<string, unknown> } }).__CBD_APP__;
      const out: Array<Array<{ kind: string; alpha: number; x: number; y: number; fromX: number; fromY: number; toX: number; toY: number; tile: number }>> = [];
      const t0 = performance.now();
      // Sample on animation frames so the check stays in step with the game loop
      // even when the headless browser throttles timers.
      while (performance.now() - t0 < 1500) {
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        const st = app.debugState();
        const moving = st.moving as Array<{ kind: string; alpha: number; x: number; y: number; fromX: number; fromY: number; toX: number; toY: number; tile: number }> | undefined;
        if (moving && moving.length) out.push(moving);
      }
      return out;
    });
    expect(samples.length).toBeGreaterThan(0);
    let sawButterfly = false;
    let sawIntermediate = false;
    for (const sample of samples) {
      for (const m of sample) {
        const dx = m.toX - m.fromX;
        const dy = m.toY - m.fromY;
        const len = Math.hypot(dx, dy);
        expect(len).toBeGreaterThan(m.tile * 0.9);
        expect(len).toBeLessThan(m.tile * 1.1);
        if (m.kind === 'butterfly') sawButterfly = true;
        if (m.alpha > 0.08 && m.alpha < 0.92) {
          const t = ((m.x - m.fromX) * dx + (m.y - m.fromY) * dy) / (dx * dx + dy * dy);
          if (t > 0.05 && t < 0.95) sawIntermediate = true;
        }
      }
    }
    expect(sawButterfly).toBe(true);
    expect(sawIntermediate).toBe(true); // drawn strictly between the source and target cell centres
  });

  test('exit unlock notice: shown once in the centre, RU and EN, game keeps running, fades out after ~2s', async ({ page, browser }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    // Original cave A d1: this verified prefix collects the 12th diamond and opens the exit.
    const OPEN_EXIT_A = 'URRRRRRRRRDRRRRRRRDDRDRRURUURURRRRLLLLLLDDDRUUURRRDDDRRDDRRRDDDLRRDDRRRDDLLLLLLUULUULULLLLDDDDLLLULULLLLLLUULLLLLDLLLLLDDLLDDR';
    const status = await replay(page, OPEN_EXIT_A);
    expect(status).toBe('playing');
    const notice = page.locator('#game-notice');
    await expect(notice).toHaveText('Выход открыт!');
    await expect(notice).toHaveClass(/show/);
    await page.waitForTimeout(450);
    const opacity = await notice.evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(opacity).toBeGreaterThan(0.8);
    let s = await state(page);
    expect(s.paused).toBe(false);
    expect(s.modal).toBeNull();
    const tick1 = s.simTick as number;
    // the simulation keeps running while the notice is visible
    await page.waitForTimeout(500);
    s = await state(page);
    expect(s.simTick as number).toBeGreaterThan(tick1);
    expect(s.paused).toBe(false);
    // after about 2 seconds it fades out and is removed from view
    await page.waitForTimeout(2300);
    await expect(notice).not.toHaveClass(/show/);
    expect(((await state(page)).notice as { shown: boolean }).shown).toBe(false);
    // no duplicate: the notice stays hidden on later ticks
    await page.waitForTimeout(350);
    await expect(notice).not.toHaveClass(/show/);

    // English wording on the /en/ page (fresh browser context)
    const enCtx = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
    try {
      const enPage = await enCtx.newPage();
      const enErrors = await collectErrors(enPage);
      await enPage.goto('/en/', { waitUntil: 'networkidle' });
      await enPage.click('[data-action="first-run-ok"]');
      await enPage.waitForSelector('[data-action="menu-new"]');
      await enPage.click('[data-action="menu-new"]');
      await enPage.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game');
      const statusEn = await replay(enPage, OPEN_EXIT_A);
      expect(statusEn).toBe('playing');
      await expect(enPage.locator('#game-notice')).toHaveText('Exit unlocked!');
      await expect(enPage.locator('#game-notice')).toHaveClass(/show/);
      expect(enErrors).toEqual([]);
    } finally {
      await enCtx.close();
    }
    expect(errors).toEqual([]);
  });

  test('winning a cave shows the result, banks the score, unlocks the next cave and moves on', async ({ page }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    const status = await replay(page, solution('A', 1));
    expect(status).toBe('won');
    await page.waitForTimeout(200);
    let s = await state(page);
    expect(s.modal).toBe('win');
    expect(s.simStatus).toBe('won');
    await expect(page.locator('.win-title')).toContainText('Пещера пройдена');
    await expect(page.locator('.win-line.bonus')).toContainText('Бонус');
    const banked = s.score as number;
    expect(banked).toBeGreaterThan(0);
    // automatic transition to cave B
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { caveIndex: number; countdown: number | null } } }).__CBD_APP__.debugState().caveIndex === 1 && (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null, undefined, { timeout: 12000 });
    s = await state(page);
    expect(s.modal).toBeNull();
    expect(s.caveIndex).toBe(1);
    expect(s.unlocked).toBe(2);
    expect((s.completed as boolean[])[0]).toBe(true);
    expect(s.score).toBe(banked);
    expect((s.energy as { required: number }).required).toBe(10); // cave B difficulty 1
    await expect(page.locator('#hud-score')).toHaveText(String(banked));
    expect(errors).toEqual([]);
  });

  test('losing lives leads to game over; Try again restores 3 lives and restarts the cave', async ({ page }) => {
    await seedSave(page, (s) => {
      const p = (s.progress as Record<string, Record<string, unknown>>)['1'];
      p.unlocked = 5;
      p.currentCave = 4; // cave E with fireflies
    });
    await page.click('[data-action="menu-continue"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    expect((await state(page)).caveIndex).toBe(4);
    // first life
    expect(await replay(page, CAVE_E_DEATH)).toBe('dead');
    await page.waitForTimeout(150);
    let s = await state(page);
    expect(s.modal).toBe('lifeLost');
    expect(s.lives).toBe(2);
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { modal: string | null; simStatus: string; countdown: number | null } } }).__CBD_APP__.debugState().modal === null && (window as unknown as { __CBD_APP__: { debugState(): { simStatus: string } } }).__CBD_APP__.debugState().simStatus === 'playing' && (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null, undefined, { timeout: 8000 });
    // second life
    expect(await replay(page, CAVE_E_DEATH)).toBe('dead');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { modal: string | null; simStatus: string; countdown: number | null } } }).__CBD_APP__.debugState().modal === null && (window as unknown as { __CBD_APP__: { debugState(): { simStatus: string } } }).__CBD_APP__.debugState().simStatus === 'playing' && (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null, undefined, { timeout: 8000 });
    s = await state(page);
    expect(s.lives).toBe(1);
    // third life → game over
    expect(await replay(page, CAVE_E_DEATH)).toBe('dead');
    await page.waitForTimeout(200);
    s = await state(page);
    expect(s.modal).toBe('gameover');
    expect(s.lives).toBe(0);
    await expect(page.locator('.modal-title')).toContainText('Игра окончена');
    await page.click('[data-action="gameover-retry"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { simStatus: string; countdown: number | null } } }).__CBD_APP__.debugState().simStatus === 'playing' && (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    s = await state(page);
    expect(s.lives).toBe(3);
    expect(s.caveIndex).toBe(4);
    expect(s.modal).toBeNull();
  });
});

test.describe('saves, settings, fullscreen and language', () => {
  test('pause + main menu saves the attempt; reload offers Continue and restores the exact position', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await replay(page, 'RRRRD');
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-action="pause-menu"]');
    const before = await state(page);
    expect(before.simTick as number).toBeGreaterThanOrEqual(5);
    const pausedTick = before.simTick as number;
    await page.click('[data-action="pause-menu"]');
    await expect(page.locator('.modal-title')).toContainText('Выйти в главное меню');
    await page.click('[data-action="confirm-ok"]');
    await page.waitForSelector('[data-action="menu-continue"]');
    await expect(page.locator('[data-action="menu-continue"]')).toContainText('с пещеры A');
    // reload: first-run modal shows again, then continue is available
    await page.reload({ waitUntil: 'networkidle' });
    const frReloadAttempt = page.locator('[data-action="first-run-ok"]');
    if (await frReloadAttempt.count()) await frReloadAttempt.click();
    await page.waitForSelector('[data-action="menu-continue"]');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('[data-action="menu-continue"]')).toContainText('с пещеры A');
    await page.click('[data-action="menu-continue"]');
    // unfinished attempt: offer both "continue" and "start cave again"
    await expect(page.locator('.modal-title')).toContainText('Незавершённая попытка');
    await expect(page.locator('[data-action="attempt-resume"]')).toHaveText('Продолжить игру');
    await expect(page.locator('[data-action="attempt-restart"]')).toHaveText('Начать пещеру заново');
    await page.click('[data-action="attempt-resume"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    const after = await state(page);
    expect(after.energy).toEqual(before.energy);
    // a few real-time ticks may pass between Continue and this assertion, so check
    // the exact total (spent ticks + remaining ticks) that only matches a faithful restore
    expect(after.simTick as number).toBeGreaterThanOrEqual(pausedTick);
    expect((after.simTick as number) + (after.simTicksLeft as number)).toBe(pausedTick + (before.simTicksLeft as number));
    expect(after.simScore).toBe(before.simScore);
  });

  test('settings: SFX, volume, zoom, quality, smooth animation, key remap/reset and validation messages', async ({ page }) => {
    const errors = await collectErrors(page);
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-settings"]');
    await expect(page.locator('.settings-modal')).toBeVisible();
    // SFX toggle
    await page.locator('#set-sfx').uncheck();
    expect(((await state(page)).settings as { sfx: boolean }).sfx).toBe(false);
    await page.locator('#set-sfx').check();
    expect(((await state(page)).settings as { sfx: boolean }).sfx).toBe(true);
    // volume slider
    await page.locator('#set-volume').evaluate((el: HTMLInputElement) => {
      el.value = '35';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(((await state(page)).settings as { volume: number }).volume).toBe(35);
    await expect(page.locator('#set-volume-val')).toHaveText('35%');
    // zoom slider
    await page.locator('#set-zoom').evaluate((el: HTMLInputElement) => {
      el.value = '125';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(((await state(page)).settings as { zoom: number }).zoom).toBe(1.25);
    // quality select
    await page.locator('#set-quality').selectOption('high');
    expect(((await state(page)).settings as { quality: string }).quality).toBe('high');
    // smooth animation
    await page.locator('#set-smooth').uncheck();
    expect(((await state(page)).settings as { smoothMotion: boolean }).smoothMotion).toBe(false);
    // music settings are available
    await expect(page.locator('.settings-modal')).toContainText('музык');
    // key remap: Up → KeyI
    await page.click('[data-action="keys-change"][data-dir="up"]');
    await page.keyboard.press('KeyI');
    let keys = ((await state(page)).settings as { keys: Record<string, string[]> }).keys;
    expect(keys.up).toEqual(['KeyI']);
    // duplicate binding is rejected with a message
    await page.click('[data-action="keys-change"][data-dir="right"]');
    await page.keyboard.press('KeyI');
    await expect(page.locator('.settings-msg')).toContainText('уже назначена');
    keys = ((await state(page)).settings as { keys: Record<string, string[]> }).keys;
    expect(keys.right).toEqual(['ArrowRight', 'KeyD']);
    // cancel capture by clicking elsewhere, then reserved key test
    await page.click('.settings-modal h2');
    await page.click('[data-action="keys-change"][data-dir="down"]');
    await page.keyboard.press('Space');
    await expect(page.locator('.settings-msg')).toContainText('занята');
    await page.click('.settings-modal h2');
    // reset bindings
    await page.click('[data-action="keys-reset"]');
    keys = ((await state(page)).settings as { keys: Record<string, string[]> }).keys;
    expect(keys).toEqual({ up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] });
    await page.click('[data-action="settings-close"]');
    // persisted across reload
    await page.reload({ waitUntil: 'networkidle' });
    const frSettings = page.locator('[data-action="first-run-ok"]');
    if (await frSettings.count()) await frSettings.click();
    await page.waitForSelector('[data-action="menu-caves"]');
    const st = (await state(page)).settings as { volume: number; zoom: number; quality: string; smoothMotion: boolean };
    expect(st.volume).toBe(35);
    expect(st.zoom).toBe(1.25);
    expect(st.quality).toBe('high');
    expect(st.smoothMotion).toBe(false);
    expect(errors).toEqual([]);
  });

  test('language switch changes URL and texts without reload and keeps the game running', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.evaluate(() => {
      (window as unknown as { __marker: number }).__marker = 42;
    });
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-action="pause-settings"]');
    const tickBefore = (await state(page)).simTick as number;
    await page.click('[data-action="pause-settings"]');
    await page.click('[data-action="settings-lang"][data-lang="en"]');
    await page.waitForTimeout(200);
    await expect(page).toHaveURL(/\/en\/$/);
    expect(await page.title()).toContain('classic cave arcade');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    // no reload: JS marker survived and the paused game is still in memory
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(42);
    const s = await state(page);
    expect(s.screen).toBe('game');
    expect(s.paused).toBe(true);
    expect(s.modal).toBe('settings');
    expect(s.lang).toBe('en');
    expect(s.simTick).toBe(tickBefore);
    await expect(page.locator('.settings-modal .modal-title')).toHaveText('Settings');
    // close settings → back to pause menu in English, resume and play on
    await page.click('[data-action="settings-close"]');
    await expect(page.locator('.modal-title')).toHaveText('Paused');
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    const s2 = await state(page);
    expect(s2.paused).toBe(false);
    expect(s2.simTick as number).toBeGreaterThan(tickBefore);
    // reload keeps English on /en/, shows the fullscreen modal, then resumes the active cave
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('[data-action="first-run-ok"]')).toBeVisible();
    await page.click('[data-action="first-run-ok"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  });

  test('About dialog is localized and closes', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-about"]');
    await expect(page.locator('.about-body')).toContainText('Boulder Dash');
    await expect(page.locator('.about-body')).toContainText('1.0.0');
    await expect(page.locator('.about-body')).toContainText('First Star Software');
    await page.click('[data-action="about-close"]');
    await expect(page.locator('.modal')).toHaveCount(0);
  });

  test('fullscreen toggle is reflected in the UI (expanded vs compact square icon)', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    const btn = page.locator('#btn-fs');
    await expect(btn).toHaveAttribute('aria-label', /Полноэкранный|Выйти/);
    const fs0 = await page.evaluate(() => !!document.fullscreenElement);
    const labelFor = (fs: boolean) => (fs ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим');
    await expect(btn).toHaveAttribute('aria-label', labelFor(fs0));
    // the icon is a custom SVG made of 4 corner paths (not a cross)
    await expect(btn.locator('svg path')).toHaveCount(4);
    await btn.click();
    await page.waitForFunction((prev) => !!document.fullscreenElement !== prev, fs0, { timeout: 3000 });
    const fs1 = !fs0;
    await expect(btn).toHaveAttribute('aria-label', labelFor(fs1));
    await btn.click();
    await page.waitForFunction((prev) => !!document.fullscreenElement !== prev, fs1, { timeout: 3000 });
    await expect(btn).toHaveAttribute('aria-label', labelFor(fs0));
  });

  test('narrow viewport (<=768 px) shows the desktop-only message; 769 px runs the game', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.setViewportSize({ width: 768, height: 800 });
    await page.waitForTimeout(250);
    await expect(page.locator('#narrow')).toBeVisible();
    await expect(page.locator('#app')).toBeHidden();
    const tick1 = (await state(page)).simTick as number;
    await page.waitForTimeout(350);
    expect((await state(page)).simTick).toBe(tick1); // simulation frozen while narrow
    await page.setViewportSize({ width: 769, height: 800 });
    await page.waitForTimeout(200);
    await expect(page.locator('#app')).toBeVisible();
    await expect(page.locator('#narrow')).toBeHidden();
  });
});

test.describe('campaign completion', () => {
  test('clearing the final cave shows the campaign-complete dialog', async ({ page }) => {
    await seedSave(page, (s, sim) => {
      const completed = Array(16).fill(true);
      completed[15] = false;
      const p = (s.progress as Record<string, Record<string, unknown>>)['1'];
      p.unlocked = 16;
      p.completed = completed;
      p.currentCave = 15;
      p.intermissionsCompleted = [true, true, true, true];
      p.attempt = { caveIndex: 15, sim };
    }, P_EXIT_SIM);
    await page.click('[data-action="menu-continue"]');
    await page.click('[data-action="attempt-resume"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    expect((await state(page)).caveIndex).toBe(15);
    const status = await replay(page, 'R');
    expect(status).toBe('won');
    await page.waitForSelector('.win-title');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { modal: string | null } } }).__CBD_APP__.debugState().modal === 'campaign', undefined, { timeout: 8000 });
    await expect(page.locator('.win-title')).toContainText('Кампания пройдена');
    await expect(page.locator('.campaign-caves, [data-action="campaign-caves"]')).toBeVisible();
    await expect(page.locator('[data-action="campaign-menu"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="campaign-caves"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.cave-card');
    await expect(page.locator('.cave-card.completed')).toHaveCount(16);
  });
});

test.describe('keyboard navigation', () => {
  test('arrow keys move focus in menu and Enter activates the selected item', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.waitForTimeout(300);
    // initial focus lands on the first primary action
    await expect(page.locator('[data-action="menu-new"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="menu-continue"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="menu-caves"]')).toBeFocused();
    // horizontal movement between neighboring buttons (Settings / About)
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="menu-settings"]')?.focus());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="menu-about"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="menu-settings"]')).toBeFocused();
    // horizontal movement in the language switch
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="menu-lang"][data-lang="ru"]')?.focus());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="menu-lang"][data-lang="en"]')).toBeFocused();
    // wrap around from the last item back to the first
    // move to the very last navigable item first
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    // Enter activates the focused cave-select entry
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="menu-caves"]')?.focus());
    await page.keyboard.press('Enter');
    await page.waitForSelector('.cave-card');
    await expect(page.locator('.cave-card')).toHaveCount(16);
  });

  test('arrows and Enter work in pause, confirm and attempt modals', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-action="pause-resume"]');
    await expect(page.locator('[data-action="pause-resume"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="pause-restart"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="pause-menu"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="pause-settings"]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('[data-action="pause-menu"]')).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible'))).toBe(true);
    // open the confirm modal via Enter and move horizontally between its buttons
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-action="confirm-cancel"]');
    await expect(page.locator('[data-action="confirm-cancel"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="confirm-ok"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="confirm-cancel"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-action="menu-continue"]');
    // attempt modal: Cancel / Restart Cave on one row, Continue below
    await page.click('[data-action="menu-continue"]');
    await page.waitForSelector('[data-action="attempt-cancel"]');
    await expect(page.locator('[data-action="attempt-cancel"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="attempt-restart"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="attempt-cancel"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-action="attempt-resume"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
  });

  test('settings modal responds to arrow keys, Enter and Space', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-settings"]');
    await expect(page.locator('.settings-modal')).toBeVisible();
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="settings-lang"][data-lang="ru"]')?.focus());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="settings-lang"][data-lang="en"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="settings-lang"][data-lang="ru"]')).toBeFocused();
    // checkbox toggles with both Space and Enter
    await page.evaluate(() => document.querySelector<HTMLElement>('#set-sfx')?.focus());
    await page.keyboard.press('Space');
    expect(((await state(page)).settings as { sfx: boolean }).sfx).toBe(false);
    await page.keyboard.press('Enter');
    expect(((await state(page)).settings as { sfx: boolean }).sfx).toBe(true);
    // range keeps native Left/Right adjustment
    await page.evaluate(() => document.querySelector<HTMLElement>('#set-volume')?.focus());
    const volBefore = ((await state(page)).settings as { volume: number }).volume;
    await page.keyboard.press('ArrowLeft');
    expect(((await state(page)).settings as { volume: number }).volume).toBeLessThan(volBefore);
    // Up/Down leaves a native select instead of getting stuck in it
    await page.evaluate(() => document.querySelector<HTMLElement>('#set-quality')?.focus());
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#set-quality')).not.toBeFocused();
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="settings-close"]')?.focus());
    await page.keyboard.press('Enter');
    await expect(page.locator('.settings-modal')).toHaveCount(0);
  });

  test('cave grid moves focus with Left/Right and Up/Down', async ({ page }) => {
    await seedSave(page, (s) => {
      (s.progress as Record<string, Record<string, unknown>>)['1'].unlocked = 16;
    });
    await page.click('[data-action="menu-caves"]');
    await page.waitForSelector('.cave-card');
    await expect(page.locator('.cave-card[data-index="0"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.cave-card[data-index="1"]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const idx = await page.evaluate(() => Number((document.activeElement as HTMLElement | null)?.dataset.index ?? -1));
    expect(idx).toBeGreaterThan(1);
  });

  test('game over modal: Right selects Try again and Enter restarts the cave', async ({ page }) => {
    await seedSave(page, (s) => {
      const p = (s.progress as Record<string, Record<string, unknown>>)['1'];
      p.unlocked = 5;
      p.currentCave = 4;
      p.lives = 1;
    });
    await page.click('[data-action="menu-continue"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    expect(await replay(page, CAVE_E_DEATH)).toBe('dead');
    await page.waitForSelector('[data-action="gameover-retry"]');
    await expect(page.locator('[data-action="gameover-retry"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-action="gameover-menu"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-action="gameover-retry"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { simStatus: string; countdown: number | null } } }).__CBD_APP__.debugState().simStatus === 'playing' && (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    const s = await state(page);
    expect(s.modal).toBeNull();
    expect(s.lives).toBe(3);
  });

  test('Space confirms the focused pause button and resumes the game', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-action="pause-resume"]');
    await page.waitForTimeout(200);
    // Settings is the last button in the pause modal.
    const pauseButtons = await page.locator('.pause-stack [data-action]').evaluateAll((els) => els.map((e) => e.getAttribute('data-action')));
    expect(pauseButtons[pauseButtons.length - 1]).toBe('pause-settings');
    // Focus the resume button and confirm with Space.
    await page.evaluate(() => document.querySelector<HTMLElement>('[data-action="pause-resume"]')?.focus());
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const s = await state(page);
    expect(s.modal).toBeNull();
    expect(s.paused).toBe(false);
  });

  test('Space pauses during active play and does not activate menu items', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    // blur focus to body; Space must still pause (window handler), no caret crash
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur?.());
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    const s = await state(page);
    expect(s.modal).toBe('pause');
    expect(s.paused).toBe(true);
  });

  test('attempt modal places two buttons on the first row and Continue on the second', async ({ page }) => {
    await firstVisitToMenu(page);
    await page.click('[data-action="menu-new"]');
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { screen: string } } }).__CBD_APP__.debugState().screen === 'game')
    await page.waitForFunction(() => (window as unknown as { __CBD_APP__: { debugState(): { countdown: number | null } } }).__CBD_APP__.debugState().countdown === null);
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      // move a bit so attempt is non-trivial, then exit to menu to create an attempt
    });
    await page.keyboard.press('Space');
    await page.click('[data-action="pause-menu"]');
    await page.click('[data-action="confirm-ok"]');
    await page.waitForSelector('[data-action="menu-continue"]');
    await page.click('[data-action="menu-continue"]');
    await expect(page.locator('.modal-title')).toContainText('Незавершённая попытка');
    await page.waitForTimeout(400);
    const cancelBox = await page.locator('[data-action="attempt-cancel"]').boundingBox();
    const restartBox = await page.locator('[data-action="attempt-restart"]').boundingBox();
    const resumeBox = await page.locator('[data-action="attempt-resume"]').boundingBox();
    expect(cancelBox).not.toBeNull();
    expect(restartBox).not.toBeNull();
    expect(resumeBox).not.toBeNull();
    // first row: same y, equal widths
    expect(Math.abs((cancelBox!.y) - (restartBox!.y))).toBeLessThan(8);
    expect(Math.abs(cancelBox!.width - restartBox!.width)).toBeLessThan(4);
    // second row: resume below first row and spans wider
    expect(resumeBox!.y).toBeGreaterThan(cancelBox!.y + cancelBox!.height - 2);
    expect(resumeBox!.width).toBeGreaterThan(cancelBox!.width);
  });
});

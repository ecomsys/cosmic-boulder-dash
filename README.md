# Cosmic Boulder Dash

Cosmic Boulder Dash is a browser-based desktop game: a visual reconstruction of classic 1984 cave-digging gameplay. All graphics, animations, sound effects, and cave layouts are original to this project. The game runs on Vite + TypeScript (strict) with no runtime dependencies, using one Canvas plus DOM overlays.

Published game: https://ecomsys.github.io/cosmic-boulder-dash/

## Features

- Campaign of 16 caves (A–P) and 5 difficulties with independent progress (unlocked and completed caves, current cave, attempt, score, lives).
- Cellular simulation with a base step of 100 ms (shorter on difficulties 2–5, following the original scan acceleration table), independent of frame rate. Rendering uses interpolation for visuals only. Enemies (Firefly/Butterfly) move only through empty passages, do not dig dirt, turn by the original 1984 rule, and explode in a 3×3 area (except steel). A falling boulder or diamond kills an enemy on impact; a stable one does not.
- Original procedural sprites and animations (dirt, boulders, diamonds, brick walls, steel, enchanted wall, exit, fireflies, butterflies, amoeba, explosions, Rockford), particles, and a star field outside the arena. Dirt edges next to empty space are slightly jagged with a shadow and crumbs; inner dirt boundaries are seamless.
- Camera with a dead zone and independent X/Y follow; field scale is adjustable in settings.
- Web Audio SFX synthesis (no recorded samples), volume 0–100%, SFX toggle. Rockford's step is a clear soft rustle at low pitch, synchronized with the walk animation (100 ms tick, 0.2 s cycle) and plays on movement and digging without masking other effects. Music is not connected (placeholder module `src/audio/music.ts` with an empty CDN URL).
- First launch: a modal with a single "OK" button, then a fullscreen request, then a themed loader with real progress, then the menu or a resumed saved game. Declining fullscreen does not block play.
- Menu: "Back to Universe" button at the top left (opens the Cosmic Games catalog in the interface language; hidden in installed standalone PWA), RU/EN switch at the top right, install button. Cave selection (statuses, real cave thumbnails, reset of current difficulty or whole campaign), settings, and "About".
- Pause on Space; auto-pause on tab hide or focus loss with the attempt saved.
- Keyboard navigation in menus, cave selection, and modals: arrows in all four directions, Enter/Space to confirm. In active play, arrows control Rockford and Space pauses.
- Save in `localStorage` (key `cosmic-boulder-dash-save`): schema version 3, validation, v1/v2 migrations, safe reset on corruption.
- RU/EN from JSON (`src/i18n/ru.json`, `src/i18n/en.json`), switching without reload or game reset. Language order: URL segment (`/ru/`, `/en/`) → shared key `cosmic-universe-lang` (with migration of old keys and `settings.lang` from the save) → browser language → EN. `?lang=` is ignored. The build generates static localized pages `dist/index.html` (x-default EN), `dist/en/index.html`, and `dist/ru/index.html` with title, description, canonical, hreflang, JSON-LD, Open Graph, and translated indexable text.
- PWA (vite-plugin-pwa, Workbox): manifest (`id`/`start_url`/`scope: './'`, standalone, icons 192/512/maskable/apple-touch), service worker with precaching of all pages and assets, offline reload, update banner with a "Reload" button, offline-ready notice, app install (native prompt in Chromium, instructions for Safari/no prompt), install button and "Back to Universe" hidden in standalone mode.

## Controls

- **Arrow keys** and **WASD** — movement (remappable in settings: 4 directions + reset).
- **Space** — pause / resume (only pause key).
- **Escape** — not captured by the game: the browser exits fullscreen, the game continues in the window.
- HUD buttons: pause and Fullscreen.
- Desktop only: on window width 768 px or less, a message is shown instead of the game.

## Project structure

```
index.html             single application template; build creates dist/en/ and dist/ru/ with SEO blocks
public/                PWA icons, OG images, robots.txt, sitemap.xml, .nojekyll
src/
  main.ts            app startup, service worker registration, update banner
  app.ts             screens, modals, flows, HUD, settings, attempt save, menu
  pwa/               service worker registration and install logic
  input.ts           keyboard, remapping, reserved-key protection
  save.ts            save schema, migrations, sanitize
  styles.css         interface styling
  game/
    tiles.ts         tile codes and legend
    simulation.ts    cellular simulation and serialization
  render/
    sprites.ts       procedural sprites
    renderer.ts      Canvas rendering, camera, particles, thumbnails
  audio/
    sfx.ts           SFX synthesis (Web Audio)
    music.ts         disabled music placeholder
    cdnTracks.ts     CDN track loader
  i18n/              dictionaries, shared Cosmic Games language choice, SEO metadata, Universe link
  data/caves.ts      16 caves A–P (decoded from cave-data.txt)
  data/intermissions.ts  4 intermissions
tools/
  import_cave_data.mjs  generates src/data/caves.ts and src/data/intermissions.ts from cave-data.txt
  verify_original.mjs  compares decoded maps with reference data
  solver.ts          macro-bot solver and independent replay
  validate.ts        static validator and CLI
tests/               Vitest: simulation, save, i18n, input, replay
tests/e2e/app.spec.ts  Playwright E2E
docs/                research, mechanics, assumptions, QA report
reports/             solver reports, solutions.json
```

## Caves and difficulties

Caves A–P are decoded from the original Boulder Dash C64 data in `cave-data.txt` using `tools/import_cave_data.mjs`, not hand-drawn copies. Difficulties 1–5 set the required crystal count and time limit from the original C64 data. Higher difficulties also speed up the cave scan like the original: row delay 12/6/3/1/0 corresponds to about 100/93/90/87/86 ms per tick, while the timer runs in real seconds. All 80 configurations are statically checked with `npm run validate`; 8 routes are confirmed by replay through the real simulation (`reports/level-verification.md`).

## Development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev          # dev server: http://localhost:5173/
```

Production build and preview:

```bash
npm run build        # tsc --noEmit + vite build -> dist/
npm run preview      # http://localhost:4173/
```

Routes: `/` (language by saved choice or browser, no redirect), `/ru/`, `/en/`. Language switches without reload and is saved in the shared key `cosmic-universe-lang`; the URL changes through the History API (`/ru/` ↔ `/en/`).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type check and production build into `dist/` |
| `npm run preview` | Static preview of the build on port 4173 |
| `npm run typecheck` | `tsc --noEmit` (src, tools, tests, configs) |
| `npm test` | Vitest: unit/integration (106 tests in 6 files) |
| `npm run validate` | Static validation of the 16 caves |
| `npm run solve` | Validation + solver for all 16×5 configurations; writes `reports/level-verification.*` and `reports/solutions.json` |
| `npm run e2e` | Playwright E2E against the preview server (needs `npm run build`; 38 tests) |

E2E uses the local Chrome at `/usr/bin/google-chrome`. Set `CHROME_PATH` to override.

## Supported browsers and platforms

Desktop only. The game shows a notice instead of the game on viewports 768 px or narrower. It needs a modern desktop browser with Canvas 2D and Web Audio API support.

## Deployment

GitHub Pages: the workflow in `.github/workflows/deploy.yml` runs on push to `main` or `master` and on manual dispatch. It installs dependencies, type checks, tests, builds, and deploys `dist/`. The base path and origin are derived from `GITHUB_REPOSITORY` inside GitHub Actions (default `https://ecomsys.github.io/cosmic-boulder-dash/`); override with `BASE_PATH` and `SITE_ORIGIN`. `public/.nojekyll` is included. Enable Pages with Source: GitHub Actions in the repository settings.

## Technologies

- Vite 7
- TypeScript 5 (strict)
- vite-plugin-pwa (Workbox)
- Vitest 3
- Playwright 1 (Chromium)
- No runtime dependencies

## Authorship and license

All graphics, animations, sound effects, and cave layouts are created in this project; original sprites, maps, ROMs, texts, and recordings are not used. "Boulder Dash" is a trademark of First Star Software; this project is not affiliated with the rights holders and does not claim authorship or a license for the original. No `LICENSE` file is present in the repository. Comparative tests against the original ROM were not performed (no rights to ROM or materials). Details, sources, and assumptions are in `docs/RESEARCH.md`, `docs/ASSUMPTIONS.md`, `docs/MECHANICS.md`, and `docs/QA-REPORT.md`.

## SEO, PWA, and domain

The build plugin `cosmicLocalizedPages` in `vite.config.ts` writes `canonical`, `hreflang` (en/ru/x-default), Open Graph, Twitter Card, JSON-LD, and translated `#seo-content` text into `dist/index.html` (x-default EN), `dist/en/index.html`, and `dist/ru/index.html`. The PWA manifest and service worker are generated by vite-plugin-pwa; the offline cache includes all three HTML pages, JS/CSS, icons, and images. `public/robots.txt` and `public/sitemap.xml` reference the production URL.
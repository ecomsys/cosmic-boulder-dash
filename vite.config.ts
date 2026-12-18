import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * GitHub Pages serves the app from a sub-path (https://user.github.io/<repo>/).
 * GITHUB_REPOSITORY is set automatically inside GitHub Actions, so the base
 * path is derived from it. BASE_PATH can override it (e.g. for a user site).
 * Local development keeps the root base '/'.
 */
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1];
const repoOwner = process.env.GITHUB_REPOSITORY?.split('/')[0];
const base = process.env.BASE_PATH ?? (repoName ? `/${repoName}/` : '/');

/* ------------------------------------------------------------------ SEO */
/**
 * Production origin derived from the GitHub repository (same source as the
 * base path above). SITE_ORIGIN can override it for a custom domain.
 * The app is a single-page app with a client-side language switch; for
 * search engines and social previews the build emits static copies with
 * language-specific <head> metadata at /en/ and /ru/ (plus the root copy,
 * which is the x-default English version). Visible body text in those
 * copies is translated from the same dictionaries the UI uses, so no
 * second translation source exists. The runtime language detection
 * (src/i18n/index.ts) reads the /en/ or /ru/ path segment first.
 */
const origin =
  process.env.SITE_ORIGIN ??
  (repoOwner && repoName ? `https://${repoOwner.toLowerCase()}.github.io` : 'https://ecomsys.github.io');
const siteRoot = process.env.SITE_ORIGIN
  ? `${origin}${base.endsWith('/') ? base : `${base}/`}`
  : repoName
    ? `${origin}/${repoName}/`
    : 'https://ecomsys.github.io/cosmic-boulder-dash/';
const pageUrl = (locale: string): string => (locale ? `${siteRoot}${locale}/` : siteRoot);

type Dict = Record<string, unknown>;
const readDict = (file: string): Dict =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'src/i18n', file), 'utf8')) as Dict;
const DICTS: Record<'en' | 'ru', Dict> = { en: readDict('en.json'), ru: readDict('ru.json') };

function dictText(dict: Dict, key: string): string | undefined {
  let cur: unknown = dict;
  for (const part of key.split('.')) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

function escAttr(value: string): string {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function escText(value: string): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function seoBlock(locale: 'en' | 'ru'): string {
  const dict = DICTS[locale];
  const title = dictText(dict, 'meta.title') ?? 'Cosmic Boulder Dash';
  const description = dictText(dict, 'meta.description') ?? '';
  const url = pageUrl(locale);
  const image = `${siteRoot}images/${locale === 'ru' ? 'og-image-ru.png' : 'og-image.png'}`;
  const localeTag = locale === 'ru' ? 'ru_RU' : 'en_US';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${pageUrl('en')}#website`,
        url: pageUrl('en'),
        name: 'COSMIC BOULDER DASH',
        inLanguage: ['en', 'ru'],
      },
      {
        '@type': 'WebApplication',
        '@id': `${pageUrl('en')}#app`,
        url: pageUrl('en'),
        name: 'COSMIC BOULDER DASH',
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any',
        inLanguage: locale === 'ru' ? 'ru' : 'en',
        description,
        isPartOf: { '@id': `${pageUrl('en')}#website` },
      },
    ],
  };
  return [
    '<!--seo:start-->',
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="en" href="${pageUrl('en')}" />`,
    `<link rel="alternate" hreflang="ru" href="${pageUrl('ru')}" />`,
    `<link rel="alternate" hreflang="x-default" href="${pageUrl('')}" />`,
    `<meta property="og:title" content="${escAttr(title)}" />`,
    `<meta property="og:description" content="${escAttr(description)}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:site_name" content="COSMIC BOULDER DASH" />',
    `<meta property="og:locale" content="${localeTag}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escAttr(title)}" />`,
    `<meta name="twitter:description" content="${escAttr(description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`,
    '<!--seo:end-->',
  ].join('\n    ');
}

/** Translate visible body text from the UI dictionary (no-JS SEO copies). */
function translateBody(html: string, locale: 'en' | 'ru'): string {
  const dict = DICTS[locale];
  const text = (key: string): string | undefined => dictText(dict, key);
  html = html.replace(/<[^>]*data-i18n-aria-label="([^"]+)"[^>]*>/g, (tag, key: string) => {
    const value = text(key);
    return value ? tag.replace(/aria-label="[^"]*"/, `aria-label="${escAttr(value)}"`) : tag;
  });
  html = html.replace(/<[^>]*data-i18n-title="([^"]+)"[^>]*>/g, (tag, key: string) => {
    const value = text(key);
    return value ? tag.replace(/title="[^"]*"/, `title="${escAttr(value)}"`) : tag;
  });
  html = html.replace(
    /(<[^>]*\bdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/)/g,
    (m, open: string, key: string, _old: string, close: string) => {
      const value = text(key);
      return value ? `${open}${escText(value)}${close}` : m;
    },
  );
  return html;
}

function applySeo(html: string, locale: 'en' | 'ru', { root = false } = {}): string {
  const dict = DICTS[locale];
  const title = dictText(dict, 'meta.title') ?? 'Cosmic Boulder Dash';
  const description = dictText(dict, 'meta.description') ?? '';
  html = html.replace(/<html lang="[^"]*">/, `<html lang="${locale}">`);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escText(title)}</title>`);
  // Drop any previous SEO block / description (including multi-line tags) so
  // rebuilds and the closeBundle pass never duplicate them.
  html = html.replace(/\s*<!--seo:start-->[\s\S]*?<!--seo:end-->/, '');
  html = html.replace(/\s*<meta\s+name="description"[\s\S]*?\/>/g, '');
  let block = seoBlock(locale);
  if (root) {
    // The root page is the x-default target, so its own canonical/og:url
    // must point at the root URL, not at /en/.
    block = block
      .replace(`<link rel="canonical" href="${pageUrl('en')}" />`, `<link rel="canonical" href="${pageUrl('')}" />`)
      .replace(`<meta property="og:url" content="${pageUrl('en')}" />`, `<meta property="og:url" content="${pageUrl('')}" />`);
  }
  html = html.replace('</head>', `    ${block}\n    <meta name="description" content="${escAttr(description)}" />\n  </head>`);
  html = translateBody(html, locale);
  // The no-JS language link points to the other language page.
  const other = locale === 'ru' ? 'en' : 'ru';
  html = html.replace(/<a([^>]*data-other-lang-link[^>]*)>/g, (tag) => {
    const cleaned = tag.replace(/\shref="[^"]*"/, '');
    return cleaned.replace('<a', `<a href="${base}${other}/"`);
  });
  return html;
}

/**
 * Localizes the built index.html (root copy = x-default English) and writes
 * dist/en/index.html + dist/ru/index.html with localized heads and translated
 * visible text, matching Cosmic Chess and Cosmic Draughts. The plugin order
 * matters: generateBundle (enforce pre, before VitePWA) rewrites the root HTML
 * in the bundle and adds the two locale copies, so Workbox precaches all three
 * from the same pass; closeBundle writes the identical copies to disk.
 */
function cosmicLocalizedPages() {
  return {
    name: 'cosmic-localized-pages',
    apply: 'build' as const,
    enforce: 'pre' as const,
    generateBundle(_options: unknown, bundle: Record<string, { type: string; source?: unknown; fileName?: string }>) {
      const entry = bundle['index.html'];
      if (!entry) return;
      const html = String(entry.source ?? '');
      entry.source = applySeo(html, 'en', { root: true });
      for (const locale of ['en', 'ru'] as const) {
        bundle[`${locale}/index.html`] = {
          type: 'asset',
          fileName: `${locale}/index.html`,
          source: applySeo(html, locale),
        };
      }
    },
    closeBundle() {
      const distDir = resolve(process.cwd(), 'dist');
      const rootPath = resolve(distDir, 'index.html');
      let html: string;
      try {
        html = readFileSync(rootPath, 'utf8');
      } catch {
        return;
      }
      writeFileSync(rootPath, applySeo(html, 'en', { root: true }));
      for (const locale of ['en', 'ru'] as const) {
        const dir = resolve(distDir, locale);
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, 'index.html'), applySeo(html, locale));
      }
    },
  };
}

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    assetsInlineLimit: 2048,
  },
  plugins: [
    // Writes the localized copies after VitePWA has generated sw.js, so the
    // copies contain final asset hashes; they are served as static files.
    cosmicLocalizedPages(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        // Stable identity across deploys, same convention as Cosmic Chess and
        // Cosmic Draughts (start_url/scope relative to the base path).
        id: './',
        start_url: './',
        scope: './',
        name: 'Boulder Dash — Cosmic',
        short_name: 'Boulder Dash',
        description: 'Cosmic Boulder Dash — classic cave arcade',
        lang: 'en',
        display: 'standalone',
        orientation: 'any',
        display_override: ['standalone', 'minimal-ui'],
        theme_color: '#070810',
        background_color: '#05060f',
        categories: ['games', 'entertainment'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,json,woff2}'],
        // The plugin adds the manifest and its icons to the precache itself;
        // excluding them from the glob avoids duplicate entries.
        globIgnores: [
          'manifest.webmanifest',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/icon-512-maskable.png',
          'icons/apple-touch-icon.png',
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) =>
              url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/tracks/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'cosmic-music',
              expiration: { maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 30 },
              rangeRequests: true,
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
  },
  test: {
    // unit/integration tests only; browser tests live in tests/e2e and run via Playwright
    include: ['tests/**/*.test.ts'],
  },
});

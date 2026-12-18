import { defineConfig } from '@playwright/test';

// E2E tests run against the production preview server (`npm run build` first).
// Uses the locally installed Chrome/Chromium; override with CHROME_PATH if needed.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  expect: { timeout: 8000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    launchOptions: {
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173/ru/',
    reuseExistingServer: true,
    timeout: 30000,
  },
});

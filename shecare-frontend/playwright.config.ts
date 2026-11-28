import { defineConfig, devices } from '@playwright/test';
import { E2E, apiEnv } from './e2e/env';

/**
 * Full-stack E2E (§22.3): the real NestJS API + BullMQ worker against an isolated PostgreSQL database and Redis
 * DB, and a production build of the web app. Nothing is mocked. Run with `pnpm test:e2e` (builds first).
 */
const backend = '../shecare-backend';

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  outputDir: 'test-results/e2e',
  use: {
    baseURL: E2E.webUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Europe/London',
    locale: 'en-GB',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /responsive\.spec\.ts/ },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: [
    {
      name: 'api',
      command: `node e2e/prepare.cjs && node ${backend}/dist.nosync/main.js`,
      url: `${E2E.apiUrl}/health/live`,
      env: apiEnv(),
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'worker',
      // No HTTP port of its own: start only once the API (and the freshly reset database) is ready.
      command: `node e2e/wait-ready.cjs && node ${backend}/dist.nosync/worker.js`,
      env: apiEnv(),
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'web',
      command: `node_modules/.bin/next start -p ${E2E.webPort}`,
      url: E2E.webUrl,
      env: { NEXT_DIST_DIR: E2E.distDir, API_INTERNAL_URL: E2E.apiUrl, NEXT_PUBLIC_SITE_URL: E2E.webUrl, NEXT_TELEMETRY_DISABLED: '1' },
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});

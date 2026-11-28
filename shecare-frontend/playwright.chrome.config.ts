import { defineConfig } from '@playwright/test';

/**
 * Real Google Chrome against the running development stack (qa/env.sh: web :3300, API :4300).
 * No web servers are started here and nothing is mocked: start the stack first (docs/CHROME_BROWSER_TESTING_REPORT.md).
 */
export default defineConfig({
  testDir: './qa-chrome',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['json', { outputFile: '../qa/results/chrome-results.json' }]],
  outputDir: '../qa/results/chrome-artifacts',
  use: {
    channel: 'chrome',
    baseURL: process.env.QA_WEB_URL ?? 'http://localhost:3300',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1366, height: 900 },
    timezoneId: 'Europe/London',
    locale: 'en-GB',
  },
  projects: [
    { name: 'auth-setup', testMatch: /setup\.chrome\.ts/ },
    { name: 'chrome', dependencies: ['auth-setup'], testMatch: /.*\.chrome\.spec\.ts/ },
  ],
});

import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { shot, watch } from './qa';

/**
 * Signed-out journeys in Google Chrome: public site, registration through the UI, email verification from the real
 * development mail outbox (MAIL_OUTBOX_DIR, written by the worker), sign-in, forgot/reset password, protected routes.
 * Every account here is new and synthetic (`@example.test`).
 */
test.use({ storageState: { cookies: [], origins: [] } });

const OUTBOX = process.env.MAIL_OUTBOX_DIR ?? '';
const PASSWORD = 'Chrome journey passphrase 2026';
const NEW_PASSWORD = 'A different long passphrase 2026';

async function linkFromEmail(to: string, pattern: RegExp, after = 0, timeoutMs = 30_000): Promise<string> {
  expect(OUTBOX, 'MAIL_OUTBOX_DIR must be set (source qa/env.sh)').not.toBe('');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = (await fs.readdir(OUTBOX).catch(() => [] as string[])).sort().reverse();
    for (const f of files) {
      const p = join(OUTBOX, f);
      if ((await fs.stat(p)).mtimeMs < after) continue;
      const eml = await fs.readFile(p, 'utf8');
      if (!eml.includes(`To: ${to}\r\n`)) continue;
      const m = eml.match(pattern);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email to ${to} matching ${pattern}`);
}
const pathOf = (link: string) => new URL(link).pathname + new URL(link).search;

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('public site: every page renders with a heading, working navigation and no errors', async ({ page }) => {
  const problems = watch(page);
  for (const path of ['/', '/features', '/how-it-works', '/life-stages', '/pcos', '/fertility', '/pregnancy', '/postpartum', '/menopause', '/pricing', '/privacy-security', '/resources', '/help', '/about', '/contact', '/medical-disclaimer']) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
  }
  await page.goto('/');
  await page.getByRole('link', { name: /create.*account|get started|sign up|try it free/i }).first().click();
  await expect(page).toHaveURL(/\/register/);
  expect(problems).toEqual([]);
});

test('register in the UI → verify from the real email → sign in → onboarding → dashboard; logout protects pages', async ({ page }) => {
  const problems = watch(page);
  const email = `chrome-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto('/register');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible(); // validation before anything is sent
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I am 18 or over.').check();
  await page.getByRole('checkbox', { name: /privacy notice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

  await page.goto(pathOf(await linkFromEmail(email, /http:\/\/[^\s]+\/verify-email\?token=[^\s]+/)));
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();

  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole('button', { name: 'Continue' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await shot(page, 'journey-new-member-dashboard');

  // Logout, then private pages redirect to sign-in and the API refuses the old session.
  await page.goto('/settings?tab=account');
  await page.getByRole('button', { name: /sign out/i }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/timeline');
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  expect(problems).toEqual([]);
});

test('forgot password → real reset email → new password works, old one does not; reset link is single-use', async ({ page }) => {
  const problems = watch(page);
  const email = `chrome-reset-${randomUUID().slice(0, 8)}@example.test`;
  // Create and verify the account through the public API (as the browser would), then reset entirely in the UI.
  const csrf = async () => (await (await page.request.get('/api/v1/auth/csrf')).json()).data.csrfToken as string;
  await page.goto('/login');
  expect((await page.request.post('/api/v1/auth/register', { headers: { 'X-CSRF-Token': await csrf() }, data: { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: 'Europe/London' } })).status()).toBe(202);
  await page.goto(pathOf(await linkFromEmail(email, /http:\/\/[^\s]+\/verify-email\?token=[^\s]+/)));
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();

  const before = Date.now();
  await page.goto('/forgot-password');
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  // Same neutral notice whether or not the account exists (no enumeration).
  await expect(page.getByText('If an account exists for that email, a reset link is on its way.')).toBeVisible();

  const reset = pathOf(await linkFromEmail(email, /http:\/\/[^\s]+\/reset-password\?token=[^\s]+/, before - 1000));
  await page.goto(reset);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page).toHaveURL(/\/login/);

  await signIn(page, email, PASSWORD);
  await expect(page.getByText(/incorrect|didn.t match|not recognised/i)).toBeVisible();
  await signIn(page, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/(onboarding|dashboard)$/);

  // Reusing the same reset link fails.
  await page.context().clearCookies();
  await page.goto(reset);
  await page.getByLabel('New password', { exact: true }).fill('Yet another passphrase 2026');
  await page.getByLabel('Confirm new password').fill('Yet another passphrase 2026');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('unknown account: sign-in error is generic; forgot-password gives the same answer (no account enumeration)', async ({ page }) => {
  await signIn(page, `nobody-${randomUUID().slice(0, 6)}@example.test`, 'not the right passphrase at all');
  await expect(page.getByText(/incorrect|didn.t match|not recognised/i)).toBeVisible();
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(`nobody-${randomUUID().slice(0, 6)}@example.test`);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  // Same neutral notice whether or not the account exists (no enumeration).
  await expect(page.getByText('If an account exists for that email, a reset link is on its way.')).toBeVisible();
});

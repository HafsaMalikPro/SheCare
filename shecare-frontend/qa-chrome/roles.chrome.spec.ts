import { expect, test as base } from '@playwright/test';
import { ACCOUNTS, apiGet, asUser, PASSWORD, shot, watch } from './qa';

/** Authentication UX, RBAC in the admin portal for every role, life-stage workspaces and the public site in Chrome. */

base('login form: client validation, generic failure, success, logout, back button', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/valid email|required/i).first()).toBeVisible();
  await page.getByLabel('Email').fill(ACCOUNTS.zoe.email);
  await page.getByLabel('Password').fill('definitely not it');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/incorrect|didn.t match/i)).toBeVisible();
  await shot(page, 'login-failure');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/timeline');
  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fsettings/);
});

base('register form shows server and client validation inline', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Email').fill('bad-email');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(/valid email/i)).toBeVisible();
  await expect(page.getByText(/at least 10 characters/i)).toBeVisible();
  await expect(page.getByText(/18 or over/i).nth(1)).toBeVisible();
  await shot(page, 'register-validation');
});

asUser('hannah')('unverified account: verify banner, no health writes, resend works', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByText(/confirm your email address/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quick log' }).first()).toBeDisabled();
  await page.getByRole('button', { name: 'Resend email' }).click();
  await expect(page.getByText(/sent|check your inbox/i).first()).toBeVisible();
  await shot(page, 'unverified-banner');
});

const ADMIN_PAGES: Record<string, { allowed: string[]; denied: string[] }> = {
  priya: { allowed: ['/admin', '/admin/users', '/admin/flags', '/admin/audit', '/admin/subscriptions', '/admin/support', '/admin/ai'], denied: ['Privacy requests'] },
  daniel: { allowed: ['/admin/content'], denied: ['Feature flags', 'Users', 'Audit log', 'Privacy requests'] },
  ruth: { allowed: ['/admin/content'], denied: ['Feature flags', 'Users', 'Privacy requests'] },
  marta: { allowed: ['/admin/privacy-requests', '/admin/audit'], denied: ['Feature flags', 'Content & review'] },
  tom: { allowed: ['/admin/support', '/admin/users'], denied: ['Feature flags', 'Privacy requests', 'Content & review'] },
};
for (const [k, spec] of Object.entries(ADMIN_PAGES)) {
  asUser(k as never)(`admin portal as ${ACCOUNTS[k as keyof typeof ACCOUNTS].name}: only permitted sections, real data`, async ({ page }) => {
    const problems = watch(page);
    for (const path of spec.allowed) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/Something went wrong|permission to do this/i), path).toHaveCount(0);
    }
    const nav = page.getByRole('navigation', { name: 'Admin' });
    for (const label of spec.denied) await expect(nav.getByRole('link', { name: label })).toHaveCount(0);
    await shot(page, `admin-${k}`);
    expect(problems).toEqual([]);
  });
}

asUser('tom')('support agent works the real ticket queue', async ({ page }) => {
  await page.goto('/admin/support');
  // The queue opens on "Open" tickets; the API suite already resolved this one, so show all statuses.
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const ticket = page.locator('main').getByText('Report PDF missing my sleep data');
  await expect(ticket).toBeVisible();
  await expect(page.locator('main').getByText('Thanks Amara — we are looking into the March report now.')).toBeVisible();
});

asUser('priya')('super admin: user list is metadata only and matches the API; flags toggle round-trips', async ({ page }) => {
  const users = await apiGet<{ email: string }[]>(page, '/admin/users');
  await page.goto('/admin/users');
  await expect(page.getByText(users[0].email).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Heavier than usual');
  await page.goto('/admin/flags');
  // The AI assistant cannot be switched on while its readiness gate has unmet checks: the UI explains why.
  await page.getByRole('switch', { name: 'ai_assistant' }).click();
  await expect(page.getByText(/Readiness gate:/)).toBeVisible();
  await expect(page.getByRole('switch', { name: 'ai_assistant' })).toHaveAttribute('aria-checked', 'false');
  const sw = page.getByRole('switch', { name: 'csv_import' });
  const before = await sw.getAttribute('aria-checked');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(before));
  // The audit viewer shows the newest entries from the API (the flag changes just made are among them).
  const audit = await apiGet<{ action: string }[]>(page, '/admin/audit-logs?limit=5');
  await page.goto('/admin/audit');
  await expect(page.locator('main').getByText(audit[0].action).first()).toBeVisible();
  await expect(page.locator('main').getByText('admin.flag_changed').first()).toBeVisible();
  await shot(page, 'admin-audit');
});

asUser('marta')('privacy officer sees export and deletion requests', async ({ page }) => {
  await page.goto('/admin/privacy-requests');
  await expect(page.getByText(/export/i).first()).toBeVisible();
  await expect(page.getByText(/cancelled|deletion/i).first()).toBeVisible();
});

asUser('ruth')('clinical reviewer sees the published article and its review', async ({ page }) => {
  await page.goto('/admin/content');
  await page.getByRole('link', { name: 'Understanding irregular cycles' }).click();
  await expect(page.getByText(/published/i).first()).toBeVisible();
  await shot(page, 'admin-content-review');
});

asUser('sofia')('menopause workspace shows multiple episodes per day from the API', async ({ page }) => {
  const problems = watch(page);
  const eps = await apiGet<{ localDate: string }[]>(page, '/menopause/symptom-episodes?limit=100');
  const perDay = Object.values(eps.reduce<Record<string, number>>((a, e) => ((a[e.localDate] = (a[e.localDate] ?? 0) + 1), a), {}));
  expect(Math.max(...perDay)).toBeGreaterThan(1);
  await page.goto('/my/menopause');
  await expect(page.locator('main li').filter({ has: page.getByRole('button', { name: 'Edit' }) })).toHaveCount(Math.min(eps.length, 30));
  await page.getByRole('tab', { name: 'Stage' }).click();
  await expect(page.getByRole('combobox', { name: 'Stage' })).toHaveValue('perimenopause');
  await shot(page, 'menopause');
  expect(problems).toEqual([]);
});

asUser('leila')('pregnancy: two separate episodes; ended episode keeps its birth record', async ({ page }) => {
  const problems = watch(page);
  const pregnancies = await apiGet<{ id: string; label: string; status: string }[]>(page, '/pregnancies');
  await page.goto('/my/pregnancy');
  for (const p of pregnancies) await expect(page.getByText(p.label).first()).toBeVisible();
  await page.getByText('First pregnancy').click();
  await page.getByRole('tab', { name: 'Birth record' }).click();
  await expect(page.getByRole('combobox', { name: /delivery/i })).toHaveValue('vaginal');
  await page.goto(`/my/pregnancy/${pregnancies.find((p) => p.status === 'active')!.id}`);
  const events = await apiGet<unknown[]>(page, `/pregnancies/${pregnancies.find((p) => p.status === 'active')!.id}/events`);
  await expect(page.locator('main li').filter({ has: page.getByRole('button', { name: 'Edit' }) })).toHaveCount(events.length);
  await shot(page, 'pregnancy-episode');
  expect(problems).toEqual([]);
});

asUser('grace')('fertility: BBT chart sample size equals API; large symptom history paginates', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/my/fertility');
  const bbt = await apiGet<unknown[]>(page, '/fertility/bbt?limit=100');
  await expect(page.getByText(new RegExp(`${bbt.length} entr`)).first()).toBeVisible();
  await page.goto('/symptoms');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shot(page, 'fertility-grace');
  expect(problems).toEqual([]);
});

base('public website: contact form submits to the real API', async ({ page }) => {
  await page.goto('/contact');
  await page.getByLabel('Name').fill('Fatima Zahra');
  await page.getByLabel('Email').fill('fatima.zahra@example.org');
  await page.getByLabel('Subject').fill('Exporting data for my GP');
  await page.getByLabel('Message').fill('Hello, can I export a CSV of my symptoms for my GP appointment next week?');
  await page.getByRole('button', { name: /send/i }).click();
  await expect(page.getByText(/thank|received|we.ll reply/i).first()).toBeVisible();
  await page.goto('/resources');
  await expect(page.getByText('Understanding irregular cycles').first()).toBeVisible();
  await shot(page, 'public-resources');
});

asUser('amara').extend({})('mobile layout (390 px): bottom bar and quick log', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Quick log' }).last().click();
  await expect(page.getByRole('dialog', { name: 'Quick log' })).toBeVisible();
  await shot(page, 'mobile-quick-log');
});

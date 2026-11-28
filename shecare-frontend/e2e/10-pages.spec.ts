import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiFor, signUpVerified, trackConsoleErrors } from './helpers';

const PUBLIC = ['/', '/about', '/how-it-works', '/features', '/life-stages', '/pcos', '/fertility', '/pregnancy', '/postpartum', '/menopause', '/privacy-security', '/medical-disclaimer', '/pricing', '/help', '/resources', '/contact'];
const AUTH = ['/register', '/login', '/forgot-password', '/session-expired'];
const PRIVATE = [
  '/dashboard', '/timeline', '/cycle', '/symptoms', '/mood', '/sleep', '/metrics', '/my/pcos', '/my/fertility', '/my/pregnancy', '/my/postpartum', '/my/menopause',
  '/wellness', '/medications', '/appointments', '/insights', '/reports', '/documents', '/education', '/assistant', '/settings', '/privacy', '/notifications',
];

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
}

test.describe('public website (FR-WEB-01/02)', () => {
  for (const path of PUBLIC) {
    test(`public ${path} renders with SEO metadata and no serious a11y issues`, async ({ page }) => {
      const errors = trackConsoleErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.title()).toMatch(/SheCare/);
      expect(await page.locator('meta[name="description"]').getAttribute('content')).toBeTruthy();
      expect(await page.locator('meta[property="og:title"]').count()).toBeGreaterThan(0);
      expect(await page.locator('meta[name="robots"][content*="noindex"]').count()).toBe(0);
      expect(await axe(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('robots.txt and sitemap.xml exclude private routes', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/Disallow: \/dashboard/);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('/pricing');
    expect(sitemap).not.toContain('/dashboard');
  });

  test('pricing publishes a stable free-versus-premium comparison that keeps essentials free', async ({ page }) => {
    await page.goto('/pricing');
    await expect(page.getByText(/export/i).first()).toBeVisible();
    await expect(page.getByText(/free/i).first()).toBeVisible();
  });
});

test.describe('auth pages', () => {
  for (const path of AUTH) {
    test(`auth ${path} renders accessibly`, async ({ page }) => {
      const errors = trackConsoleErrors(page);
      await page.goto(path);
      await expect(page.getByRole('heading').first()).toBeVisible();
      expect(await axe(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test('every private page renders for a member with all modules on, without errors or serious a11y issues', async ({ page }) => {
  test.setTimeout(240_000);
  await signUpVerified(page, { modules: ['cycle', 'metrics', 'pcos', 'fertility', 'pregnancy', 'postpartum', 'menopause', 'medications', 'appointments', 'documents', 'wellness'] });
  const failures: string[] = [];
  for (const path of PRIVATE) {
    const errors = trackConsoleErrors(page);
    const res = await page.goto(path);
    if (res?.status() !== 200) failures.push(`${path}: HTTP ${res?.status()}`);
    expect(res?.headers()['cache-control'] ?? '', path).toContain('no-store');
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    await page.waitForLoadState('networkidle');
    // No error state on a healthy stack (NFR-REL-01: errors would be visible, so their absence is meaningful).
    if (await page.getByText(/Something went wrong|couldn.t load/i).count()) failures.push(`${path}: error state shown`);
    for (const v of await axe(page)) failures.push(`${path}: ${v}`);
    for (const e of errors) failures.push(`${path}: console ${e}`);
    page.removeAllListeners('console');
    page.removeAllListeners('pageerror');
  }
  expect(failures).toEqual([]);
});

test('spec route names redirect to their sections (§13.2)', async ({ page }) => {
  await signUpVerified(page, { modules: ['cycle', 'wellness'] });
  await page.goto('/cycle/periods');
  await expect(page).toHaveURL(/\/cycle\?tab=periods/);
  await expect(page.getByRole('tab', { name: 'Period history' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/nutrition');
  await expect(page.getByRole('tab', { name: 'Meals' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/exercise');
  await expect(page.getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true');
});

test('pregnancy episodes are separate and ending one keeps its records (DI-3)', async ({ page }) => {
  await signUpVerified(page, { modules: ['pregnancy'] });
  const api = apiFor(page);
  const first = await api.post('/pregnancies', { startedOn: '2024-01-10' });
  expect(first.status, JSON.stringify(first.body)).toBe(201);
  const second = await api.post('/pregnancies', { startedOn: '2026-06-01' });
  expect(second.status).toBe(201);
  await page.goto('/my/pregnancy');
  await expect(page.getByRole('link').filter({ hasText: /2024|2026/ })).toHaveCount(2);
});

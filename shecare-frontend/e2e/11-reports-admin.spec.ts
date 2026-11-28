import { expect, test } from '@playwright/test';
import { execFileSync } from 'child_process';
import { resolve } from 'path';
import { apiFor, daysAgo, signInUi, signUpVerified, trackConsoleErrors } from './helpers';
import { apiEnv } from './env';

/** FR-RPT-*: choose range + categories → preview → async generation → private download. Free (NN-3). */
test('doctor-ready report: preview, generate PDF and CSV, download', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await signUpVerified(page, { modules: ['cycle'] });
  const api = apiFor(page);
  expect((await api.post('/period-entries', { startDate: daysAgo(20), endDate: daysAgo(16) })).status).toBe(201);
  expect((await api.post('/mood-logs', { localDate: daysAgo(3), mood: 2 })).status).toBe(201);

  await page.goto('/reports');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Preview before generating.
  const preview = await api.get(`/reports/preview?from=${daysAgo(30)}&to=${daysAgo(0)}&categories=period,mood`);
  expect(preview.status, JSON.stringify(preview.body)).toBe(200);

  for (const format of ['pdf', 'csv'] as const) {
    const created = await api.post('/reports', { from: daysAgo(30), to: daysAgo(0), categories: ['period', 'mood'], format });
    expect(created.status, JSON.stringify(created.body)).toBe(202); // accepted: generated asynchronously by the worker
    await expect(async () => {
      const r = await api.get(`/reports/${created.body.data.id}`);
      expect(r.body.data.status).toBe('ready');
      expect(r.body.data.download).toBeTruthy();
    }).toPass({ timeout: 30_000 });
  }
  await page.reload();
  const download = page.getByRole('button', { name: /Download/ }).first();
  await expect(download).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.(pdf|csv)$/);
  expect(errors).toEqual([]);
});

function grant(email: string, role: string) {
  execFileSync(process.execPath, [resolve(__dirname, '../../shecare-backend/dist.nosync/cli/grant-role.js'), email, role], { env: { ...process.env, ...apiEnv() }, stdio: 'pipe' });
}

test('super admin: system health, users (metadata only), flags and audit log', async ({ page }) => {
  const user = await signUpVerified(page);
  grant(user.email, 'super_admin');
  // The role change signed out existing sessions.
  expect((await page.context().request.get('/api/v1/me')).status()).toBe(401);
  await page.context().clearCookies();
  await signInUi(page, user);
  await expect(page).toHaveURL(/dashboard/);

  for (const path of ['/admin', '/admin/users', '/admin/flags', '/admin/audit', '/admin/subscriptions', '/admin/support']) {
    const errors = trackConsoleErrors(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors, path).toEqual([]);
    page.removeAllListeners('console');
  }
  const api = apiFor(page);
  const users = await api.get('/admin/users');
  expect(users.status).toBe(200);
  // Metadata only: no health-record fields leak into the admin user list.
  expect(JSON.stringify(users.body)).not.toMatch(/periodEntries|moodLogs|notes/);
  // Separation of duties: a super admin cannot publish clinical content.
  expect((await api.get('/admin/privacy-requests')).status).toBe(403);
  const audit = await api.get('/admin/audit-logs');
  expect(audit.status).toBe(200);
  expect(JSON.stringify(audit.body)).toContain('admin.role_granted');
});

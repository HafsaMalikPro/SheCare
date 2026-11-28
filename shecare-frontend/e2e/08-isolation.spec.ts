import { expect, test } from '@playwright/test';
import { apiFor, daysAgo, signUpVerified } from './helpers';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

/** Journey 8 (§22.3, NN-12): User B can never reach User A's records, files or reports; members cannot use admin. */
test("user B cannot read, change or delete user A's resources", async ({ browser, baseURL }) => {
  const a = await (await browser.newContext({ baseURL })).newPage();
  await signUpVerified(a, { modules: ['cycle', 'documents'] });
  const apiA = apiFor(a);
  const period = (await apiA.post('/period-entries', { startDate: daysAgo(12) })).body.data;
  const mood = (await apiA.post('/mood-logs', { localDate: daysAgo(1), mood: 2, notes: 'A only' })).body.data;
  const up = (await apiA.post('/documents/upload-url', { fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: PDF.length, category: 'other' })).body.data;
  const report = (await apiA.post('/reports', { from: daysAgo(30), to: daysAgo(0), categories: ['period', 'mood'], format: 'csv' })).body.data;
  expect(period?.id && mood?.id && up?.documentId && report?.id).toBeTruthy();

  const b = await (await browser.newContext({ baseURL })).newPage();
  await signUpVerified(b, { modules: ['cycle', 'documents'] });
  const apiB = apiFor(b);

  // Every read, write and delete is a 404 (never revealing that the record exists).
  const probes: [string, Promise<{ status: number }>][] = [
    ['GET period', apiB.get(`/period-entries/${period.id}`)],
    ['PATCH period', apiB.patch(`/period-entries/${period.id}`, { notes: 'x', version: 1 })],
    ['DELETE period', apiB.delete(`/period-entries/${period.id}`)],
    ['period history', apiB.get(`/period-entries/${period.id}/history`)],
    ['GET mood', apiB.get(`/mood-logs/${mood.id}`)],
    ['PATCH mood', apiB.patch(`/mood-logs/${mood.id}`, { mood: 5, version: 1 })],
    ['DELETE mood', apiB.delete(`/mood-logs/${mood.id}`)],
    ['document complete', apiB.post('/documents/complete', { documentId: up.documentId })],
    ['document download', apiB.get(`/documents/${up.documentId}/download-url`)],
    ['document delete', apiB.delete(`/documents/${up.documentId}`)],
    ['report', apiB.get(`/reports/${report.id}`)],
    ['report delete', apiB.delete(`/reports/${report.id}`)],
  ];
  for (const [name, p] of probes) expect((await p).status, name).toBe(404);

  // Lists and the timeline only ever show B's own data.
  expect((await apiB.get('/period-entries')).body.data).toHaveLength(0);
  expect(JSON.stringify((await apiB.get('/timeline')).body)).not.toContain('A only');

  // A's data is unchanged.
  expect((await apiA.get(`/mood-logs/${mood.id}`)).body.data.notes).toBe('A only');
});

test('a member cannot use admin APIs or see admin pages', async ({ page }) => {
  await signUpVerified(page);
  const api = apiFor(page);
  for (const path of ['/admin/users', '/admin/audit-logs', '/admin/feature-flags', '/admin/privacy-requests', '/admin/content', '/admin/system/health']) {
    expect((await api.get(path)).status, path).toBe(403);
  }
  expect((await api.patch('/admin/feature-flags/ai_assistant', { enabled: true })).status).toBe(403);
  await page.goto('/admin');
  await expect(page.getByText('No admin access')).toBeVisible();
});

test('unverified accounts cannot write health records', async ({ page }) => {
  const api = apiFor(page);
  const email = `unverified-${Date.now()}@example.test`;
  expect((await api.post('/auth/register', { email, password: 'a long and memorable passphrase', ageConfirmed: true, acceptTerms: true, timezone: 'Europe/London' })).status).toBe(202);
  expect((await api.post('/auth/login', { email, password: 'a long and memorable passphrase' })).status).toBe(200);
  const r = await api.post('/mood-logs', { localDate: daysAgo(0), mood: 3 });
  expect(r.status).toBe(403);
  expect(r.body.error.code).toBe('EMAIL_NOT_VERIFIED');
});

test('cross-origin state-changing requests are rejected (CSRF)', async ({ page }) => {
  await signUpVerified(page);
  const res = await page.context().request.post('/api/v1/mood-logs', { data: { localDate: daysAgo(0), mood: 3 }, headers: { Origin: 'https://evil.example' } });
  expect(res.status()).toBe(403);
  const noToken = await page.context().request.post('/api/v1/mood-logs', { data: { localDate: daysAgo(0), mood: 3 } });
  expect(noToken.status()).toBe(403);
});

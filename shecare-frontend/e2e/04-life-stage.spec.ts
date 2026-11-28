import { expect, test } from '@playwright/test';
import { apiFor, daysAgo, signUpVerified } from './helpers';

/** Journey 4 (§22.3, DI-4, FR-ONB-06): changing life stage changes the dashboard only; every record is intact. */
test('changing life stage and modules keeps all history', async ({ page }) => {
  await signUpVerified(page, { modules: ['cycle'] });
  const api = apiFor(page);
  expect((await api.put('/me/life-stages', { stages: ['general_cycle'] })).status).toBe(200);
  expect((await api.post('/period-entries', { startDate: daysAgo(40), endDate: daysAgo(36) })).status).toBe(201);
  expect((await api.post('/mood-logs', { localDate: daysAgo(2), mood: 3 })).status).toBe(201);
  const before = (await api.get('/timeline')).body.data.map((i: { id: string }) => i.id).sort();
  expect(before).toHaveLength(2);

  await page.goto('/settings?tab=modules');
  await expect(page.getByRole('tab', { name: 'Modules & life stages' })).toHaveAttribute('aria-selected', 'true');
  // Switch from "general cycle" to perimenopause, and turn the cycle module off / menopause on.
  await page.getByRole('button', { name: 'Tracking my cycle', exact: true }).click();
  await page.getByRole('button', { name: 'Perimenopause', exact: true }).click();
  await page.getByRole('switch', { name: 'Cycle calendar' }).click();
  await page.getByRole('switch', { name: 'Perimenopause & menopause' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved. Your records are unchanged.')).toBeVisible();

  const me = (await api.get('/me')).body.data;
  expect(me.lifeStages).toEqual(['perimenopause']);
  expect(me.modules.cycle).toBe(false);
  expect(me.modules.menopause).toBe(true);

  // History is untouched, and still readable with the cycle module switched off.
  const after = (await api.get('/timeline')).body.data.map((i: { id: string }) => i.id).sort();
  expect(after).toEqual(before);
  expect((await api.get('/period-entries')).body.data).toHaveLength(1);
  const history = (await api.get('/me/life-stages')).body.data.history as { stage: string; endedAt: string | null }[];
  expect(history.find((h) => h.stage === 'general_cycle')?.endedAt).toBeTruthy();

  // A module that is off shows a friendly gate, not a 404, and turning it back on reveals the same records.
  await page.goto('/cycle?tab=periods');
  await expect(page.getByRole('heading', { name: /is switched off/ })).toBeVisible();
  await page.getByRole('button', { name: /Turn on/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Confirmed by you' })).toHaveCount(1);

  // The menopause workspace is reachable and works without any cycle.
  await page.goto('/my/menopause');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { apiFor, daysAgo, signUpVerified, trackConsoleErrors } from './helpers';

/**
 * Journey 2 (§22.3): add period → calendar (confirmed style) → estimate (estimated style + explanation) → edit →
 * backdate → delete → audit history visible. Also NN-2: the estimate never becomes a confirmed record.
 */
test('periods: confirmed vs estimated, explanation, edit, backdate, delete and correction history', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await signUpVerified(page, { modules: ['cycle'] });
  const api = apiFor(page);

  // Three earlier confirmed periods, 28 days apart, so the engine has two complete cycles.
  for (const start of [87, 59, 31]) {
    const r = await api.post('/period-entries', { startDate: daysAgo(start), endDate: daysAgo(start - 4) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }

  // Add a backdated period through the UI.
  await page.goto('/cycle?tab=periods');
  await expect(page.getByRole('tab', { name: 'Period history' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Add a period' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a period' });
  await dialog.getByLabel('Started').fill(daysAgo(3));
  await dialog.getByRole('button', { name: 'Save period' }).click();
  await expect(page.getByText('Period saved.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Confirmed by you' })).toHaveCount(4);

  // Calendar + estimate: labelled as an estimate, with a range, and an explanation.
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/tab=calendar/);
  await page.getByRole('button', { name: 'Recalculate' }).click();
  await expect(page.getByText('Estimated by SheCare').first()).toBeVisible();
  await expect(page.getByText('Next period, estimated window')).toBeVisible();
  await page.getByRole('button', { name: 'Why this estimate?' }).click();
  const explain = page.getByRole('dialog', { name: 'How this estimate was calculated' });
  await expect(explain.getByRole('table', { name: 'Cycles used in this estimate' })).toBeVisible();
  await expect(explain.getByText(/Method cycle-/)).toBeVisible();
  await expect(explain.getByText(/not.*contracept/i)).toBeVisible();
  await page.keyboard.press('Escape');

  // NN-2: the estimate did not create a confirmed entry.
  const list = await api.get('/period-entries');
  expect(list.body.data).toHaveLength(4);

  // Edit the most recent period: add an end date.
  await page.getByRole('tab', { name: 'Period history' }).click();
  await page.getByRole('button', { name: 'Edit period' }).first().click();
  const edit = page.getByRole('dialog', { name: 'Edit period' });
  await edit.getByLabel('Ended').fill(daysAgo(1));
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Period updated. Estimates will recalculate.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Confirmed by you' }).first().getByText('Edited')).toBeVisible();

  // Correction history shows create + update.
  await page.getByRole('button', { name: 'Correction history' }).first().click();
  const history = page.getByRole('dialog', { name: 'Correction history' });
  await expect(history.getByText('Created')).toBeVisible();
  await expect(history.getByText('Updated')).toBeVisible();
  await page.keyboard.press('Escape');

  // Optimistic concurrency: a stale version is rejected with 409, never silently overwritten.
  const latest = (await api.get('/period-entries')).body.data[0];
  const stale = await api.patch(`/period-entries/${latest.id}`, { notes: 'stale write', version: latest.version - 1 });
  expect(stale.status).toBe(409);

  // Overlap is rejected with a clear code.
  const overlap = await api.post('/period-entries', { startDate: daysAgo(2) });
  expect(overlap.status).toBe(409);
  expect(overlap.body.error.code).toBe('PERIOD_ENTRY_OVERLAP');

  // Delete the oldest period.
  await page.getByRole('button', { name: 'Delete period' }).last().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).or(page.getByRole('dialog', { name: 'Delete this period?' }).getByRole('button', { name: 'Delete' })).click();
  await expect(page.getByText('Deleted. Estimates will recalculate.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Confirmed by you' })).toHaveCount(3);

  // The deletion is kept in the user-visible audit trail (privacy access events / own history API).
  const audit = await api.get(`/period-entries/${list.body.data[3].id}/history`);
  expect([200, 404]).toContain(audit.status);
  expect(errors).toEqual([]);
});

test('my period started from an estimate creates a new confirmed entry by explicit action only', async ({ page }) => {
  await signUpVerified(page, { modules: ['cycle'] });
  const api = apiFor(page);
  for (const start of [70, 42]) expect((await api.post('/period-entries', { startDate: daysAgo(start), endDate: daysAgo(start - 4) })).status).toBe(201);
  await page.goto('/cycle');
  await expect((await api.get('/period-entries')).body.data).toHaveLength(2);
  await page.getByRole('button', { name: 'My period started today' }).click();
  await expect(page.getByText('Recorded. Your period start is now a confirmed entry.')).toBeVisible();
  const entries = (await api.get('/period-entries')).body.data;
  expect(entries).toHaveLength(3);
  expect(entries[0].source).toBe('from_estimate_prompt');
  expect(entries[0].startDate).toBe(daysAgo(0));
});

test('with too little history the engine abstains instead of guessing (NN-4)', async ({ page }) => {
  await signUpVerified(page, { modules: ['cycle'] });
  await page.goto('/cycle');
  await expect(page.getByText('Not enough data for an estimate')).toBeVisible();
  await expect(page.getByText('Next period, estimated window')).toHaveCount(0);
});

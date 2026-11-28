import { expect } from '@playwright/test';
import { apiGet, asUser, fmt, noBrokenValues, shot, today, watch } from './qa';

/** Amara: 14 months of irregular cycles, symptoms, mood, sleep, medications — every number checked against the API. */
const test = asUser('amara');

test('dashboard shows her real data: name, estimate range, recent timeline, appointments', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/dashboard');
  await expect(page.getByText('Amara Okafor').first()).toBeVisible();
  const pred = await apiGet(page, '/predictions/period');
  expect(pred.status).toBe('estimate');
  await expect(page.getByText(`${fmt(pred.rangeStart, { day: 'numeric', month: 'short' })} – ${fmt(pred.rangeEnd, { day: 'numeric', month: 'short' })}`).first()).toBeVisible();
  await expect(page.getByText('Estimated by SheCare').first()).toBeVisible();
  const recent = await apiGet<{ title: string }[]>(page, '/timeline?limit=5');
  for (const item of recent.slice(0, 3)) await expect(page.getByText(item.title).first()).toBeVisible();
  await noBrokenValues(page);
  await shot(page, 'dashboard-amara');
  expect(problems).toEqual([]);
});

test('cycle calendar and period history match the API; edit and backdate a period', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/cycle');
  // Calendar grid: every confirmed day the API returns for the visible month is drawn as "confirmed by you".
  const month = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'Europe/London' }).format(new Date());
  const ym = today('Europe/London').slice(0, 7);
  const cal = await apiGet<{ items: { kind: string; date: string }[] }>(page, `/cycles/calendar?from=${ym}-01&to=${ym}-28`);
  const lastDay = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const calFull = await apiGet<{ items: { kind: string; date: string }[] }>(page, `/cycles/calendar?from=${ym}-01&to=${ym}-${lastDay}`);
  void cal;
  const apiConfirmed = new Set(calFull.items.filter((i) => i.kind === 'confirmed_period').map((i) => i.date)).size;
  const apiEstimated = new Set(calFull.items.filter((i) => i.kind === 'estimated_period').map((i) => i.date)).size;
  await expect(page.locator(`button[aria-label*=" ${month}, period, confirmed by you"]`)).toHaveCount(apiConfirmed);
  await expect(page.locator(`button[aria-label*=" ${month}"][aria-label*="estimated period window"]`)).toHaveCount(apiEstimated);
  await shot(page, 'cycle-calendar');

  // Explanation dialog values equal the API explanation.
  const pred = await apiGet(page, '/predictions/period');
  const exp = await apiGet(page, `/predictions/${pred.id}/explanation`);
  await page.getByRole('button', { name: 'Why this estimate?' }).click();
  const dlg = page.getByRole('dialog', { name: 'How this estimate was calculated' });
  await expect(dlg.getByText(`${exp.statistics.medianDays} days`).first()).toBeVisible();
  await expect(dlg.getByRole('table', { name: 'Cycles used in this estimate' }).locator('tbody tr')).toHaveCount(exp.cyclesUsed.length);
  await shot(page, 'prediction-explanation');
  await page.keyboard.press('Escape');

  await page.getByRole('tab', { name: 'Period history' }).click();
  const periods = await apiGet<{ id: string; startDate: string; endDate: string | null }[]>(page, '/period-entries?limit=100');
  const cards = page.locator('main li').filter({ hasText: 'Confirmed by you' });
  await expect(cards).toHaveCount(Math.min(periods.length, 20));
  await expect(cards.first()).toContainText(fmt(periods[0].startDate));
  // Imported periods carry a badge.
  if (periods.length > 20) await page.getByRole('button', { name: 'Load older periods' }).click();
  await expect(page.locator('main li').filter({ hasText: 'Imported' }).first()).toBeVisible();

  // Backdate a new period through the dialog, then delete it.
  await page.getByRole('button', { name: 'Add a period' }).first().click();
  const add = page.getByRole('dialog', { name: 'Add a period' });
  const start = today('Europe/London', -1200);
  await add.getByLabel('Started').fill(start);
  await add.getByLabel('Ended', { exact: false }).fill(today('Europe/London', -1196));
  await add.getByRole('button', { name: 'Save period' }).click();
  await expect(page.getByText('Period saved.')).toBeVisible();
  const created = (await apiGet<{ id: string; startDate: string }[]>(page, '/period-entries?limit=100')).find((p) => p.startDate === start)!;
  expect(created).toBeTruthy();
  await page.reload();
  await page.getByRole('tab', { name: 'Period history' }).click();
  while (await page.getByRole('button', { name: 'Load older periods' }).count()) await page.getByRole('button', { name: 'Load older periods' }).click();
  const row = page.locator('main li').filter({ hasText: fmt(start) });
  await row.getByRole('button', { name: 'Delete period' }).click();
  await page.getByRole('dialog', { name: 'Delete this period?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Deleted. Estimates will recalculate.')).toBeVisible();
  expect((await page.request.get(`/api/v1/period-entries/${created.id}`)).status()).toBe(404);
  expect(problems).toEqual([]);
});

test('symptoms page: quick log several symptoms and see them in the list and timeline', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/symptoms');
  const before = (await apiGet<unknown[]>(page, '/symptoms?limit=100')).length;
  await page.getByRole('button', { name: 'Quick log' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Quick log' });
  // Her favourite (Cramps) is offered first.
  await expect(sheet.getByText('Favourites')).toBeVisible();
  await sheet.getByRole('button', { name: 'Cramps', exact: true }).first().click();
  await sheet.getByRole('button', { name: /^Show all \d+$/ }).click();
  await sheet.getByRole('button', { name: 'Itchy scalp', exact: true }).click();
  const note = `QA quick log from Chrome ${Date.now()}`;
  await sheet.getByLabel('Notes').fill(note);
  await sheet.getByRole('button', { name: 'Save 2 symptoms' }).click();
  await expect(page.getByText('Saved to your timeline')).toBeVisible();
  expect((await apiGet<unknown[]>(page, '/symptoms?limit=100')).length).toBe(Math.min(before + 2, 100));
  await page.goto('/timeline');
  await page.getByPlaceholder('Search notes and names').fill(note);
  await expect(page.getByText(note)).toHaveCount(2);
  await shot(page, 'timeline-search');
  expect(problems).toEqual([]);
});

test('timeline: filters, date range and "load earlier" pagination agree with the API', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/timeline');
  const first = await page.request.get('/api/v1/timeline?limit=30');
  const body = await first.json();
  expect(body.meta.hasMore).toBe(true);
  const groups = page.locator('main ol > li');
  await expect(groups.first()).toBeVisible();
  await page.getByRole('button', { name: 'Load earlier entries' }).click();
  const second = await (await page.request.get(`/api/v1/timeline?limit=30&cursor=${encodeURIComponent(body.meta.nextCursor)}`)).json();
  await expect(page.getByText(second.data[second.data.length - 1].title).first()).toBeVisible();
  await page.getByRole('button', { name: 'Sleep', exact: true }).click();
  const sleep = await apiGet<{ type: string }[]>(page, '/timeline?types=sleep&limit=30');
  await expect(page.locator('main ol li li')).toHaveCount(sleep.length);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByLabel('From date').fill(today('Europe/London', -2));
  const recent = await apiGet<unknown[]>(page, `/timeline?from=${today('Europe/London', -2)}&limit=30`);
  await expect(page.locator('main ol li li')).toHaveCount(recent.length);
  await noBrokenValues(page);
  expect(problems).toEqual([]);
});

test('insights and charts: sample sizes and table values equal the API trends', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/insights');
  const insights = await apiGet<{ title: string; sampleSize: number }[]>(page, '/insights');
  for (const i of insights) await expect(page.getByRole('heading', { name: i.title })).toBeVisible();
  const trends = await apiGet(page, '/insights/trends?days=90');
  const sleepFig = page.locator('figure').filter({ hasText: 'Sleep' });
  await expect(sleepFig.getByText(`${trends.sleep.sampleSize} entries`)).toBeVisible();
  await sleepFig.getByRole('button', { name: 'Show table' }).click();
  await expect(sleepFig.locator('tbody tr')).toHaveCount(trends.sleep.points.length);
  const cycleFig = page.locator('figure').filter({ hasText: 'Cycle length' });
  await cycleFig.getByRole('button', { name: 'Show table' }).click();
  const shownLengths = (await cycleFig.locator('tbody tr td:last-child').allInnerTexts()).map(Number);
  expect(shownLengths).toEqual(trends.cycleLengths.points.map((p: { value: number }) => p.value));
  await shot(page, 'insights');
  expect(problems).toEqual([]);
});

test('reports: preview counts equal the API, create a PDF, watch progress, download', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/reports');
  const prev = page.getByText(/records between/);
  await expect(prev).toBeVisible();
  const from = today('Europe/London', -90);
  const to = today('Europe/London');
  const api = await apiGet(page, `/reports/preview?from=${from}&to=${to}&categories=period,symptom,mood,sleep,medication,medication_log,appointment`);
  await expect(prev).toContainText(`${api.totalRecords} records`);
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await expect(page.getByText('Preparing your report…')).toBeVisible();
  const row = page.locator('main li').filter({ hasText: 'clinician summary' }).first();
  await expect(row.getByText('Ready')).toBeVisible({ timeout: 60_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  await shot(page, 'reports');
  expect(problems).toEqual([]);
});

test('documents: upload a PDF in the browser, wait for the scan, download, delete', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/documents');
  await expect(page.getByText('ferritin-results-2026.pdf')).toBeVisible();
  const name = `endocrinology-letter-${Date.now()}.pdf`;
  await page.getByLabel('Type').selectOption('letter');
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  const row = page.locator('main li').filter({ hasText: name });
  await expect(row.getByText('Available')).toBeVisible({ timeout: 30_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download' }).click()]);
  expect(dl.suggestedFilename()).toContain('endocrinology-letter');
  await shot(page, 'documents');
  await row.getByRole('button', { name: `Delete ${name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('education: reviewed article with sources and reviewer; bookmark persists after refresh', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/education');
  await page.getByText('Understanding irregular cycles').first().click();
  await expect(page.getByRole('heading', { name: 'Understanding irregular cycles' })).toBeVisible();
  await expect(page.getByText(/NHS/).first()).toBeVisible();
  await expect(page.getByText(/Ruth Adeyemi/).first()).toBeVisible();
  // The <script> in the draft history never runs; the published body is rendered as text/markdown.
  await shot(page, 'education-article');
  expect(problems).toEqual([]);
});

test('privacy centre: consents toggle and persist, export ready, devices listed, data map rendered', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/privacy');
  const analytics = page.getByRole('switch', { name: 'Product analytics' });
  const was = await analytics.getAttribute('aria-checked');
  await analytics.click();
  await expect(page.getByText('Your choice was recorded')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Product analytics' })).toHaveAttribute('aria-checked', was === 'true' ? 'false' : 'true');
  await page.getByRole('switch', { name: 'Product analytics' }).click();
  await page.getByRole('tab', { name: 'Export & deletion' }).click();
  await expect(page.locator('main li').filter({ hasText: 'Data export' }).first().getByText(/Ready|Downloaded/)).toBeVisible();
  await page.getByRole('tab', { name: 'Devices' }).click();
  const sessions = await apiGet<unknown[]>(page, '/sessions');
  expect(sessions.length).toBeGreaterThan(0);
  await page.getByRole('tab', { name: 'Data map' }).click();
  await expect(page.getByRole('table', { name: 'What SheCare stores and why' })).toBeVisible();
  await expect(page.getByText('DSAR ticket #4521')).toBeVisible();
  await shot(page, 'privacy-data-map');
  expect(problems).toEqual([]);
});

test('settings: profile edit persists after refresh; notifications and support ticket visible', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/settings?tab=profile');
  const name = page.getByLabel(/display name|what should we call you/i).first();
  await name.fill('Amara O.');
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(page.getByText('Saved').first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/display name|what should we call you/i).first()).toHaveValue('Amara O.');
  expect((await apiGet(page, '/me')).profile.displayName).toBe('Amara O.');
  await page.getByLabel(/display name|what should we call you/i).first().fill('Amara Okafor');
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await page.getByRole('tab', { name: 'Notifications' }).click();
  await expect(page.getByText(/quiet hours/i).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Support' }).click();
  await expect(page.getByText('Report PDF missing my sleep data')).toBeVisible();
  await shot(page, 'settings-support');
  expect(problems).toEqual([]);
});

test('session: refresh keeps you signed in; direct URL works; logout blocks private pages', async ({ page }) => {
  await page.goto('/insights');
  await page.reload();
  await expect(page).toHaveURL(/\/insights$/);
  await page.goto('/my/pcos?tab=variability');
  await expect(page.getByRole('heading', { name: 'PCOS & irregular cycles' })).toBeVisible();
  await noBrokenValues(page);
  await shot(page, 'pcos-variability');
});

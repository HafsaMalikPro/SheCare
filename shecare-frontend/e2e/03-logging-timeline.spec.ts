import { expect, test } from '@playwright/test';
import { apiFor, daysAgo, signUpVerified, trackConsoleErrors } from './helpers';

/** Journey 3 (§22.3): quick-log multiple symptoms, mood and sleep → timeline filter and search. */
test('quick log several symptoms, mood and sleep, then filter and search the timeline', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await signUpVerified(page);
  await page.goto('/dashboard');

  // Symptoms: multi-select, optional severity, notes. Only date + symptom are required.
  await page.getByRole('button', { name: 'Quick log' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Quick log' });
  await expect(sheet.getByRole('button', { name: /Save symptom/ })).toBeDisabled();
  await sheet.getByRole('button', { name: /^Show all \d+$/ }).click();
  await sheet.getByRole('button', { name: 'Headache', exact: true }).click();
  await sheet.getByRole('button', { name: 'Bloating', exact: true }).click();
  await sheet.getByRole('radiogroup', { name: 'Severity for Headache' }).getByRole('radio').nth(2).click();
  await sheet.getByLabel('Notes').fill('after a long screen day');
  await sheet.getByRole('button', { name: 'Save 2 symptoms' }).click();
  await expect(page.getByText('Saved to your timeline')).toBeVisible();

  // Mood.
  await page.getByRole('button', { name: 'Quick log' }).first().click();
  await sheet.getByRole('tab', { name: 'Mood' }).click();
  await sheet.getByRole('radiogroup', { name: 'Mood' }).getByRole('radio').nth(3).click();
  await sheet.getByRole('button', { name: 'Save mood' }).click();
  await expect(page.getByText(/saved/i).first()).toBeVisible();

  // Sleep.
  await page.getByRole('button', { name: 'Quick log' }).first().click();
  await sheet.getByRole('tab', { name: 'Sleep' }).click();
  await sheet.getByLabel('Hours slept last night').fill('7.5');
  await sheet.getByRole('button', { name: 'Save sleep' }).click();
  await expect(page.getByText(/saved/i).first()).toBeVisible();

  // A backdated symptom via the API, to test the date filter.
  const api = apiFor(page);
  const defs = (await api.get('/symptom-definitions')).body.data as { id: string; code: string }[];
  const cramps = defs.find((d) => d.code === 'cramps')!;
  expect((await api.post('/symptoms', { symptomDefinitionId: cramps.id, localDate: daysAgo(20) })).status).toBe(201);

  await page.goto('/timeline');
  await expect(page.getByText('Headache')).toBeVisible();
  await expect(page.getByText('Bloating')).toBeVisible();
  await expect(page.getByText(/Mood 4\/5/)).toBeVisible();
  await expect(page.getByText(/Slept 7 h 30 min/)).toBeVisible();
  await expect(page.getByText('Cramps')).toBeVisible();

  // Type filter: only mood.
  await page.getByRole('button', { name: 'Mood', exact: true }).click();
  await expect(page.getByText(/Mood 4\/5/)).toBeVisible();
  await expect(page.getByText('Headache')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();

  // Date filter: the backdated entry falls outside the last week.
  await page.getByLabel('From date').fill(daysAgo(7));
  await expect(page.getByText('Headache')).toBeVisible();
  await expect(page.getByText('Cramps')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();

  // Search the notes.
  await page.getByPlaceholder('Search notes and names').fill('screen day');
  await expect(page.getByText('after a long screen day').first()).toBeVisible();
  await expect(page.getByText(/Slept 7 h/)).toHaveCount(0);

  // Timeline lists history only: nothing estimated appears here.
  await expect(page.getByText('Estimated by SheCare')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('batch create is idempotent on retry (duplicate submission)', async ({ page }) => {
  await signUpVerified(page);
  const api = apiFor(page);
  const defs = (await api.get('/symptom-definitions')).body.data as { id: string }[];
  const body = { localDate: daysAgo(0), items: [{ symptomDefinitionId: defs[0].id }, { symptomDefinitionId: defs[1].id }] };
  const headers = { 'Idempotency-Key': `e2e-${Date.now()}` };
  const first = await api.post('/symptoms/batch', body, headers);
  const retry = await api.post('/symptoms/batch', body, headers);
  expect(first.status).toBe(201);
  expect(retry.status).toBe(201);
  expect(retry.headers['idempotent-replay']).toBe('true');
  expect((await api.get('/symptoms')).body.data).toHaveLength(2);
});

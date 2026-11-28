import { expect } from '@playwright/test';
import { apiGet, asUser, shot, watch } from './qa';

/** Complaint-driven user controls in Google Chrome (docs/USER_ISSUES_AND_SOLUTIONS.md UC-01…UC-05). */
const test = asUser('amara');

test('UC-01: switching estimates off in Settings removes the estimate everywhere, and back on restores it', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/settings?tab=profile');
  const sw = page.getByRole('switch', { name: 'Show estimates' });
  if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
  await sw.click();
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(page.getByText('Saved').first()).toBeVisible();
  expect((await apiGet(page, '/predictions/period')).status).toBe('off');
  await page.goto('/dashboard');
  await expect(page.getByText('Estimates are off')).toBeVisible();
  await expect(page.getByText('Estimated by SheCare')).toHaveCount(0);
  await shot(page, 'uc01-estimates-off');
  await page.goto('/settings?tab=profile');
  await page.getByRole('switch', { name: 'Show estimates' }).click();
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(page.getByText('Saved').first()).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByText('Estimated by SheCare').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('UC-02: hiding pregnancy and fertility topics is saved once and remembered', async ({ page }) => {
  await page.goto('/settings?tab=profile');
  for (const t of ['pregnancy', 'fertility']) {
    const sw = page.getByRole('switch', { name: `Hide ${t} articles` });
    if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
  }
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(page.getByText('Saved').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Hide pregnancy articles' })).toHaveAttribute('aria-checked', 'true');
  expect((await apiGet(page, '/me')).preferences.hiddenContentTopics).toEqual(expect.arrayContaining(['pregnancy', 'fertility']));
  await shot(page, 'uc02-hidden-topics');
  // Reset for other tests.
  for (const t of ['pregnancy', 'fertility']) await page.getByRole('switch', { name: `Hide ${t} articles` }).click();
  await page.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(page.getByText('Saved').first()).toBeVisible();
});

test('UC-03: a deleted entry can be undone from the toast, and restored from Recently deleted', async ({ page }) => {
  const problems = watch(page);
  const marker = `QA undo ${Date.now()}`;
  await page.goto('/mood');
  await page.locator('main').getByRole('button', { name: 'Add mood entry', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('radiogroup', { name: 'Mood (1 very low – 5 very good)' }).getByRole('radio').nth(2).click();
  await page.getByRole('dialog').getByLabel(/^Notes/).fill(marker);
  await page.getByRole('dialog').getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/mood');
  const card = page.locator('main li').filter({ hasText: marker });
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Delete' }).click();
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/mood-logs/')),
    page.getByRole('dialog', { name: 'Delete this entry?' }).getByRole('button', { name: 'Delete' }).click(),
  ]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Restored').first()).toBeVisible();
  await expect(page.locator('main li').filter({ hasText: marker })).toHaveCount(1);

  // Delete again, then restore from the Privacy Control Center.
  await page.locator('main li').filter({ hasText: marker }).getByRole('button', { name: 'Delete' }).click();
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/mood-logs/')),
    page.getByRole('dialog', { name: 'Delete this entry?' }).getByRole('button', { name: 'Delete' }).click(),
  ]);
  await page.goto('/privacy?tab=deleted');
  const item = page.locator('main li').filter({ hasText: 'Mood 3/5' }).first();
  await expect(item).toBeVisible();
  await shot(page, 'uc03-recently-deleted');
  await item.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Restored to your records')).toBeVisible();
  await page.goto('/mood');
  await expect(page.locator('main li').filter({ hasText: marker })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('UC-05: no upgrade prompts, premium pop-ups or locked core features anywhere in the member area', async ({ page }) => {
  for (const path of ['/dashboard', '/cycle', '/symptoms', '/mood', '/sleep', '/timeline', '/insights', '/reports', '/privacy', '/my/pcos', '/my/menopause']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const text = await page.locator('main').innerText();
    expect(text, path).not.toMatch(/upgrade|go premium|unlock with|subscribe now|free trial|start your trial/i);
  }
});

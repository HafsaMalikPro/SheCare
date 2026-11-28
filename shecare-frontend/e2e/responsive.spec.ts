import { expect, test } from '@playwright/test';
import { signUpVerified } from './helpers';

/** §11.2 / §13.4: mobile layout is designed separately (bottom bar) and quick log works on a 360 px viewport. */
test.use({ viewport: { width: 360, height: 740 } });

test('mobile: bottom navigation and quick log fit a 360 px viewport', async ({ page }) => {
  await signUpVerified(page);
  await page.goto('/dashboard');
  const fab = page.getByRole('button', { name: 'Quick log' }).last();
  await expect(fab).toBeVisible();
  // No horizontal overflow.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await fab.click();
  const sheet = page.getByRole('dialog', { name: 'Quick log' });
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(360);
  await sheet.getByRole('tab', { name: 'Mood' }).click();
  await sheet.getByRole('radiogroup', { name: 'Mood' }).getByRole('radio').first().click();
  await sheet.getByRole('button', { name: 'Save mood' }).click();
  await expect(page.getByText(/saved/i).first()).toBeVisible();
});

test('mobile: public home has no horizontal overflow and an accessible menu', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button', { name: /menu/i }).click();
  await expect(page.getByRole('link', { name: 'Pricing' }).first()).toBeVisible();
});

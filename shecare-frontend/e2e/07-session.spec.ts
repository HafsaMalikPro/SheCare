import { expect, test } from '@playwright/test';
import { apiFor, signInUi, signUpVerified } from './helpers';

/** Journey 7 (§22.3, FR-AUTH-09): session expiry mid-form → re-login → draft restored → back on the same page. */
test('an expired session keeps the unsaved draft and returns to the page after sign-in', async ({ page, browser }) => {
  const user = await signUpVerified(page);
  await page.goto('/symptoms');

  await page.getByRole('button', { name: 'Quick log' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Quick log' });
  await sheet.getByRole('button', { name: /^Show all \d+$/ }).click();
  await sheet.getByRole('button', { name: 'Fatigue', exact: true }).click();
  await sheet.getByLabel('Notes').fill('draft I must not lose');

  // The session ends elsewhere ("sign out everywhere" from another device).
  const other = await browser.newContext({ baseURL: page.url().replace(/\/symptoms.*/, '') });
  const otherPage = await other.newPage();
  await signInUi(otherPage, user);
  await expect(otherPage).toHaveURL(/dashboard/);
  expect((await apiFor(otherPage).delete('/sessions', { exceptCurrent: true })).status).toBe(200);
  await other.close();

  // The next save hits a 401 → session recovery page, draft kept in sessionStorage.
  await sheet.getByRole('button', { name: 'Save symptom' }).click();
  await expect(page).toHaveURL(/\/session-expired\?returnTo=%2Fsymptoms/);
  await expect(page.getByRole('heading', { name: 'Your session ended' })).toBeVisible();
  const saved = await page.evaluate(() => sessionStorage.getItem('sc_draft:quick-symptoms'));
  expect(saved).toContain('draft I must not lose');
  // Drafts never go to localStorage (G-10).
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('draft I must not lose');

  await page.getByRole('link', { name: 'Sign in again' }).click();
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/symptoms$/);

  await page.getByRole('button', { name: 'Quick log' }).first().click();
  await expect(sheet.getByLabel('Notes')).toHaveValue('draft I must not lose');
  await sheet.getByRole('button', { name: 'Save symptom' }).click();
  await expect(page.getByText('Saved to your timeline')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('sc_draft:quick-symptoms'))).toBeNull();
});

test('signed-out visitors are sent to sign in with a safe return path', async ({ page }) => {
  await page.goto('/timeline?types=mood');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftimeline%3Ftypes%3Dmood/);
  // Open redirects are refused.
  await page.goto('/login?returnTo=https://evil.example/');
  const user = await signUpVerified(page, { onboard: true });
  await page.context().clearCookies();
  await signInUi(page, user, 'https://evil.example/');
  await expect(page).toHaveURL(/localhost:\d+\/dashboard/);
});

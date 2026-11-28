import { expect, test } from '@playwright/test';
import { apiFor, daysAgo, signUpVerified } from './helpers';

/** Journey 9 (§22.3): logout → the back button shows no cached private data. */
test('after logout, going back does not reveal private data', async ({ page }) => {
  await signUpVerified(page);
  expect((await apiFor(page).post('/mood-logs', { localDate: daysAgo(0), mood: 4, notes: 'very private words' })).status).toBe(201);

  await page.goto('/dashboard');
  await page.goto('/timeline');
  await expect(page.getByText('very private words')).toBeVisible();

  // Private routes are never cached or indexed.
  const res = await page.request.get('/timeline');
  expect(res.headers()['cache-control']).toContain('no-store');
  expect(res.headers()['x-robots-tag']).toContain('noindex');

  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('sc_draft:')))).toEqual([]);

  // Logout replaced the timeline entry; going back lands on a private route, which now redirects to sign-in.
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('very private words')).toHaveCount(0);

  // The server session is gone too: the old cookie jar cannot read data.
  expect((await page.context().request.get('/api/v1/timeline')).status()).toBe(401);
});

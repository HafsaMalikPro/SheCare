import { expect, test as setup } from '@playwright/test';
import { ACCOUNTS, PASSWORD, stateFile } from './qa';

/**
 * Signs every QA account in through the real login form in Google Chrome and saves the session, so later specs
 * reuse it instead of logging in again (the login rate limit of 10/min per IP stays enforced and honoured).
 */
for (const [key, a] of Object.entries(ACCOUNTS)) {
  setup(`sign in as ${a.name} (${key})`, async ({ page }) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.goto('/login');
      await page.getByLabel('Email').fill(a.email);
      await page.getByLabel('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      const outcome = await Promise.race([
        page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 15_000 }).then(() => 'ok'),
        page.getByText(/Too many requests/i).waitFor({ timeout: 15_000 }).then(() => 'throttled'),
      ]);
      if (outcome === 'ok') break;
      await page.waitForTimeout(61_000); // rate limited: wait for the window, never bypass it
    }
    await expect(page).toHaveURL(/\/(dashboard|onboarding)/);
    await page.context().storageState({ path: stateFile(key) });
  });
}

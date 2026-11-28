import { expect, test } from '@playwright/test';
import { readFileSync } from 'fs';
import { apiFor, daysAgo, emailSubjects, signInUi, signUpVerified } from './helpers';

/** Journey 5 (§22.3): consent withdraw and grant → export → download → deletion request → completion. */
test('consents, data export and download, then account deletion to completion', async ({ page }) => {
  const user = await signUpVerified(page, { modules: ['cycle'] });
  const api = apiFor(page);
  expect((await api.post('/period-entries', { startDate: daysAgo(10), endDate: daysAgo(6), notes: 'private note' })).status).toBe(201);

  // Consent: grant then withdraw research; each change is appended to the ledger.
  await page.goto('/privacy');
  const research = page.getByRole('switch', { name: 'Research' });
  await expect(research).toHaveAttribute('aria-checked', 'false');
  await research.click();
  await expect(page.getByText('Your choice was recorded')).toBeVisible();
  await expect(research).toHaveAttribute('aria-checked', 'true');
  await research.click();
  await expect(research).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText(/Research\s+granted/)).toBeVisible();
  await expect(page.getByText(/Research\s+withdrawn/)).toBeVisible();
  // Essential processing cannot be switched off here.
  await expect(page.getByRole('switch', { name: 'Essential processing' })).toBeDisabled();

  // Export → worker builds the bundle → status Ready → download through a short-lived signed URL.
  await page.getByRole('tab', { name: 'Export & deletion' }).click();
  await page.getByRole('button', { name: 'Request my data' }).click();
  await expect(page.getByText('Export requested.', { exact: false })).toBeVisible();
  const downloadButton = page.getByRole('button', { name: 'Download' });
  await expect(downloadButton).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  const file = await download.path();
  const bytes = readFileSync(file!);
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK'); // zip
  expect(bytes.length).toBeGreaterThan(200);
  // Health details never appear in email subjects (FR-NOTIF-04).
  for (const s of await emailSubjects(user.email)) expect(s).not.toMatch(/period|symptom|pregnan|private note/i);

  // Deletion requires password + typed confirmation.
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dlg = page.getByRole('dialog', { name: 'Delete your account?' });
  const confirm = dlg.getByRole('button', { name: 'Schedule deletion' });
  await expect(confirm).toBeDisabled();
  await dlg.getByLabel('Your password').fill(user.password);
  await dlg.getByLabel('Type DELETE to confirm').fill('DELETE');
  await confirm.click();
  // E2E runs with a zero-day grace period, so the worker purges immediately and the session ends.
  await expect(async () => {
    const r = await page.context().request.get('/api/v1/me');
    expect(r.status()).toBe(401);
  }).toPass({ timeout: 30_000 });

  // The account no longer exists: sign-in fails with the generic message.
  await page.context().clearCookies();
  await signInUi(page, user);
  await expect(page.getByText(/incorrect|didn.t match|not recognised/i)).toBeVisible();
});

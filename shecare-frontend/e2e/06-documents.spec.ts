import { expect, test } from '@playwright/test';
import { apiFor, signUpVerified } from './helpers';

// A minimal valid PDF (magic bytes %PDF-).
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

/** Journey 6 (§22.3, §11.6): upload → scan → download via signed URL → delete. */
test('document upload, scan, signed download and delete', async ({ page }) => {
  await signUpVerified(page, { modules: ['documents'] });
  await page.goto('/documents');
  await page.getByLabel('Type').selectOption('letter');
  await page.locator('input[type=file]').setInputFiles({ name: 'clinic-letter.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByText('Uploaded. We’re checking the file')).toBeVisible();

  // pending_scan → available, by the worker.
  const row = page.getByRole('listitem').filter({ hasText: 'clinic-letter.pdf' });
  await expect(row.getByText('Available')).toBeVisible({ timeout: 30_000 });

  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toContain('clinic-letter');

  // The signed URL is short-lived and bound to the object: a tampered signature is refused.
  const api = apiFor(page);
  const doc = (await api.get('/documents')).body.data[0];
  const signed = (await api.get(`/documents/${doc.id}/download-url`)).body.data.url as string;
  // Token format: <payload>.<signature>. Flip the signature.
  const tampered = signed.replace(/\.([\w-]+)$/, (_m, sig: string) => `.${sig.startsWith('A') ? 'B' : 'A'}${sig.slice(1)}`);
  expect(tampered).not.toBe(signed);
  expect((await page.context().request.get(tampered)).status()).toBeGreaterThanOrEqual(400);

  await row.getByRole('button', { name: 'Delete clinic-letter.pdf' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No documents yet')).toBeVisible();
  // The old signed URL no longer serves the deleted object.
  expect((await page.context().request.get(signed)).status()).toBeGreaterThanOrEqual(400);
});

test('a disguised executable is rejected (malicious upload)', async ({ page }) => {
  await signUpVerified(page, { modules: ['documents'] });
  await page.goto('/documents');
  // Claims to be a PDF but starts with the Windows executable header "MZ".
  await page.locator('input[type=file]').setInputFiles({ name: 'results.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('MZ\x90\x00'), Buffer.alloc(512, 1)]) });
  const row = page.getByRole('listitem').filter({ hasText: 'results.pdf' });
  await expect(row.getByText('Rejected')).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole('button', { name: 'Download' })).toHaveCount(0);
});

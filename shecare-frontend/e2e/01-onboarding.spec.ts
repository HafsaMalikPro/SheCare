import { expect, test } from '@playwright/test';
import { linkFromEmail, PASSWORD, signUpVerified, trackConsoleErrors, uniqueEmail } from './helpers';

/** Journey 1 (§22.3): register → verify email → login → onboarding (skip all optional) → dashboard. */
test('register, verify, sign in, skip optional onboarding, land on the dashboard', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  const email = uniqueEmail('j1');

  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create your free account' })).toBeVisible();
  // Validation: nothing submitted without the required confirmations.
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I am 18 or over.').check();
  await page.getByRole('checkbox', { name: /privacy notice/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

  const link = await linkFromEmail(email, /http:\/\/[^\s]+\/verify-email\?token=[^\s]+/);
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  // Verified + not onboarded → onboarding. Every optional step can be skipped.
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('heading', { name: 'Welcome to SheCare' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  for (const heading of [/What would you like SheCare to help with/, /Optional cycle details/, /Your privacy choices/, /Reminders, only if you want them/]) {
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
  }

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('main')).toBeVisible();
  // Nothing optional was granted by skipping.
  const consents = await page.request.get('/api/v1/privacy/consents');
  const body = await consents.json();
  for (const c of body.data.current.filter((x: { required: boolean }) => !x.required)) expect(c.granted).toBe(false);
  expect(errors).toEqual([]);
});

test('sign-in failure is generic and does not reveal whether the account exists', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(uniqueEmail('nobody'));
  await page.getByLabel('Password').fill('wrong password entirely');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/incorrect|didn.t match|not recognised/i)).toBeVisible();
});

test('onboarding asks once whether to show period estimates; "off" is saved and respected (UC-01)', async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await signUpVerified(page, { onboard: false, modules: ['cycle'] });
  await page.goto('/onboarding');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip' }).click(); // goals
  await expect(page.getByRole('heading', { name: /Optional cycle details/ })).toBeVisible();
  const sw = page.getByRole('switch', { name: 'Show period estimates' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: /Your privacy choices/ })).toBeVisible();
  const me = await (await page.request.get('/api/v1/me')).json();
  expect(me.data.preferences.showEstimates).toBe(false);
  expect((await (await page.request.get('/api/v1/predictions/period')).json()).data.status).toBe('off');
  expect(errors).toEqual([]);
});

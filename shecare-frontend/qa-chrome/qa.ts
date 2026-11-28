import { expect, type Page, test as base } from '@playwright/test';
import { resolve } from 'path';

export const PASSWORD = 'Sage-and-ivory 2026 passphrase';
export const ACCOUNTS = {
  amara: { email: 'amara.okafor@qa.shecare.test', name: 'Amara Okafor' },
  sofia: { email: 'sofia.martinez@qa.shecare.test', name: 'Sofia Martinez' },
  leila: { email: 'leila.haddad@qa.shecare.test', name: 'Leila Haddad' },
  grace: { email: 'grace.chen@qa.shecare.test', name: 'Grace Chen' },
  hannah: { email: 'hannah.brooks@qa.shecare.test', name: 'Hannah Brooks' },
  zoe: { email: 'zoe.park@qa.shecare.test', name: 'Zoe Park' },
  priya: { email: 'priya.nair@qa.shecare.test', name: 'Priya Nair' },
  daniel: { email: 'daniel.reyes@qa.shecare.test', name: 'Daniel Reyes' },
  ruth: { email: 'ruth.adeyemi@qa.shecare.test', name: 'Dr. Ruth Adeyemi' },
  marta: { email: 'marta.kowalski@qa.shecare.test', name: 'Marta Kowalski' },
  tom: { email: 'tom.fischer@qa.shecare.test', name: 'Tom Fischer' },
} as const;
export type AccountKey = keyof typeof ACCOUNTS;

export const stateFile = (k: string) => resolve(__dirname, `../../qa/results/.auth/${k}.json`);
const SHOTS = resolve(__dirname, '../../docs/evidence/chrome');
export const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

/** Same-origin API reads with the page's own session, to compare what the UI shows against the backend. */
export async function apiGet<T = any>(page: Page, path: string): Promise<T> {
  const r = await page.request.get(`/api/v1${path}`);
  expect(r.status(), `GET ${path}`).toBe(200);
  return (await r.json()).data as T;
}

/** Console errors and failed API calls observed while the page is used. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 4\d\d|Download the React DevTools|\[HMR\]|Fast Refresh/.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/') && r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return problems;
}

/** Visible text must never show raw undefined/null/NaN or "[object Object]". */
export async function noBrokenValues(page: Page) {
  const text = await page.locator('main').innerText();
  for (const bad of ['undefined', 'NaN', '[object Object]', 'Invalid Date']) expect(text, `"${bad}" rendered`).not.toContain(bad);
  expect(text).not.toMatch(/\bnull\b/);
}

export const asUser = (k: AccountKey) => base.extend({ storageState: stateFile(k) });

export function today(tz = 'Europe/London', offset = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offset * 86_400_000));
}
export function fmt(d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
}

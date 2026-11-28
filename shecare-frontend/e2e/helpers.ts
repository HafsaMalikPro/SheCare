import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';
import { E2E } from './env';

export const PASSWORD = 'a long and memorable passphrase';

export function uniqueEmail(prefix = 'e2e') {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
}

/** Local YYYY-MM-DD n days before today in Europe/London (the browser timezone used by every test). */
export function daysAgo(n: number) {
  const d = new Date(Date.now() - n * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Wait for an email to `to` in the outbox (written by the worker) and return the first link matching `pattern`. */
export async function linkFromEmail(to: string, pattern: RegExp, timeoutMs = 20_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = (await fs.readdir(E2E.outboxDir).catch(() => [] as string[])).sort().reverse();
    for (const f of files) {
      const eml = await fs.readFile(join(E2E.outboxDir, f), 'utf8');
      if (!eml.includes(`To: ${to}\r\n`)) continue;
      const m = eml.match(pattern);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`No email to ${to} matching ${pattern} within ${timeoutMs} ms`);
}

export async function emailSubjects(to: string): Promise<string[]> {
  const files = await fs.readdir(E2E.outboxDir).catch(() => [] as string[]);
  const out: string[] = [];
  for (const f of files) {
    const eml = await fs.readFile(join(E2E.outboxDir, f), 'utf8');
    if (eml.includes(`To: ${to}\r\n`)) out.push(/Subject: (.*)\r\n/.exec(eml)?.[1] ?? '');
  }
  return out;
}

async function csrf(ctx: BrowserContext, request: APIRequestContext) {
  let token = (await ctx.cookies()).find((c) => c.name === 'sc_csrf')?.value;
  if (!token) {
    await request.get('/api/v1/auth/csrf');
    token = (await ctx.cookies()).find((c) => c.name === 'sc_csrf')?.value;
  }
  return { 'X-CSRF-Token': token ?? '', Origin: E2E.webUrl };
}

/** A same-origin API client that shares the page's cookies (session + CSRF), for fast setup and assertions. */
export function apiFor(page: Page) {
  const ctx = page.context();
  const request = ctx.request;
  const call = async (method: 'post' | 'patch' | 'put' | 'delete', path: string, data?: unknown, headers: Record<string, string> = {}) => {
    const res = await request[method](`/api/v1${path}`, { data: data ?? {}, headers: { ...(await csrf(ctx, request)), ...headers } });
    return { status: res.status(), body: await res.json().catch(() => null), headers: res.headers() };
  };
  return {
    get: async (path: string) => {
      const res = await request.get(`/api/v1${path}`);
      return { status: res.status(), body: await res.json().catch(() => null) };
    },
    post: (path: string, data?: unknown, headers?: Record<string, string>) => call('post', path, data, headers),
    patch: (path: string, data?: unknown) => call('patch', path, data),
    put: (path: string, data?: unknown) => call('put', path, data),
    delete: (path: string, data?: unknown) => call('delete', path, data),
  };
}

export interface TestUser {
  email: string;
  password: string;
}

/**
 * Register → verify (via the real email link) → sign in, all through the API and the worker's outbox, then
 * mark onboarding complete. Journey 1 covers the same flow through the UI; other journeys start here.
 */
export async function signUpVerified(page: Page, opts: { onboard?: boolean; modules?: string[] } = {}): Promise<TestUser> {
  const api = apiFor(page);
  const email = uniqueEmail();
  const reg = await api.post('/auth/register', { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: 'Europe/London' });
  expect(reg.status, JSON.stringify(reg.body)).toBe(202);
  const link = await linkFromEmail(email, /http:\/\/[^\s]+\/verify-email\?token=[^\s]+/);
  const token = decodeURIComponent(new URL(link).searchParams.get('token') ?? '');
  expect((await api.post('/auth/verify-email', { token })).status).toBe(200);
  const login = await api.post('/auth/login', { email, password: PASSWORD });
  expect(login.status, JSON.stringify(login.body)).toBe(200);
  if (opts.modules?.length) {
    const r = await api.put('/me/modules', { modules: opts.modules.map((module) => ({ module, enabled: true })) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  if (opts.onboard !== false) expect((await api.post('/onboarding/complete')).status).toBe(200);
  return { email, password: PASSWORD };
}

export async function signInUi(page: Page, user: TestUser, returnTo?: string) {
  await page.goto(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Collect console errors and failed same-origin requests so tests can assert "no critical console errors" (§22.4). */
export function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Expected 4xx responses (e.g. probing as signed-out) are logged by the browser as resource errors.
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return;
    errors.push(text);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

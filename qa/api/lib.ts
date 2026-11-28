/**
 * Minimal browser-like API client and result recorder for the live API test run (docs/API_TEST_REPORT.md).
 * The client keeps cookies, fetches and echoes the CSRF token, and sends the web Origin exactly like the browser.
 * It honours rate limits: on an unexpected 429 it waits for the window to pass (never spoofs IPs or skips limits).
 */
import { execFileSync } from 'child_process';
import { promises as fs } from 'fs';
import { join, resolve } from 'path';

export const API = process.env.QA_API_URL ?? 'http://localhost:4300';
export const ORIGIN = process.env.QA_WEB_URL ?? 'http://localhost:3300';
export const OUTBOX = process.env.MAIL_OUTBOX_DIR ?? join(process.env.HOME!, '.shecare/qa/mail');
export const PASSWORD = 'Sage-and-ivory 2026 passphrase';

export interface Res {
  status: number;
  body: any;
  headers: Headers;
  ms: number;
}

let throttledWaits = 0;
export const stats = { get throttledWaits() { return throttledWaits; } };

export class Client {
  cookies = new Map<string, string>();
  userId = '';
  email = '';
  constructor(public readonly name: string) {}

  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  private store(h: Headers) {
    for (const c of h.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i).trim();
      const v = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /max-age=0|expires=thu, 01 jan 1970/i.test(a.trim()));
      if (!v || expired) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }
  get csrf() {
    return decodeURIComponent(this.cookies.get('sc_csrf') ?? '');
  }

  async req(method: string, path: string, opts: { body?: unknown; raw?: BodyInit; headers?: Record<string, string>; csrf?: boolean; origin?: string | null; expect429?: boolean } = {}): Promise<Res> {
    if (method !== 'GET' && opts.csrf !== false && !this.cookies.has('sc_csrf')) await this.req('GET', '/api/v1/auth/csrf');
    const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
    if (this.cookies.size) headers.Cookie = this.cookieHeader();
    if (opts.origin !== null) headers.Origin = opts.origin ?? ORIGIN;
    if (method !== 'GET' && opts.csrf !== false) headers['X-CSRF-Token'] = this.csrf;
    let body: BodyInit | undefined = opts.raw;
    if (opts.body !== undefined) {
      body = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json';
    }
    const t0 = Date.now();
    let r: Response;
    try {
      r = await fetch(`${API}${path}`, { method, headers, body, redirect: 'manual' });
    } catch (e) {
      // A pooled keep-alive socket closed before any response (ECONNRESET / EPIPE; no request was processed): retry once.
      if (!['ECONNRESET', 'EPIPE'].includes((e as { cause?: { code?: string } }).cause?.code ?? '')) throw e;
      r = await fetch(`${API}${path}`, { method, headers: { ...headers, Connection: 'close' }, body, redirect: 'manual' });
    }
    this.store(r.headers);
    const text = await r.text();
    let parsed: any = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* binary or text body */
    }
    if (r.status === 429 && !opts.expect429) {
      throttledWaits++;
      const wait = Number(r.headers.get('retry-after') ?? '60');
      await new Promise((res) => setTimeout(res, (Math.min(Math.max(wait, 1), 120) + 1) * 1000));
      return this.req(method, path, opts);
    }
    return { status: r.status, body: parsed, headers: r.headers, ms: Date.now() - t0 };
  }
  get = (p: string, o?: Parameters<Client['req']>[2]) => this.req('GET', `/api/v1${p}`, o);
  post = (p: string, body?: unknown, o?: Parameters<Client['req']>[2]) => this.req('POST', `/api/v1${p}`, { ...o, body: body ?? {} });
  patch = (p: string, body?: unknown, o?: Parameters<Client['req']>[2]) => this.req('PATCH', `/api/v1${p}`, { ...o, body: body ?? {} });
  put = (p: string, body?: unknown, o?: Parameters<Client['req']>[2]) => this.req('PUT', `/api/v1${p}`, { ...o, body: body ?? {} });
  del = (p: string, body?: unknown, o?: Parameters<Client['req']>[2]) => this.req('DELETE', `/api/v1${p}`, { ...o, ...(body !== undefined ? { body } : {}) });
}

/* ─────────────── results ─────────────── */

export interface Result {
  op: string;
  module: string;
  scenario: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
}
export const results: Result[] = [];

export class Check extends Error {}
export function expectEq(actual: unknown, expected: unknown, label = 'value') {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Check(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)?.slice(0, 200)}`);
}
export function expectTrue(cond: unknown, msg: string) {
  if (!cond) throw new Check(msg);
}
export function status(r: Res, code: number, label = '') {
  if (r.status !== code) throw new Check(`${label}HTTP ${r.status} (expected ${code}) ${JSON.stringify(r.body)?.slice(0, 300)}`);
}
export function errorCode(r: Res, http: number, code?: string) {
  status(r, http);
  expectTrue(r.body?.error?.requestId, 'error envelope has requestId');
  if (code) expectEq(r.body.error.code, code, 'error.code');
  expectTrue(!/\n\s+at [\w.<>]+ \(|\.ts:\d+:\d+/.test(JSON.stringify(r.body?.error ?? {})), 'no stack trace in error');
}

/** Run one scenario for one operation and record the outcome. `fn` returns a short description of what happened. */
export async function t(op: string, module: string, scenario: string, expected: string, fn: () => Promise<string | void>) {
  try {
    const actual = (await fn()) || expected;
    results.push({ op, module, scenario, expected, actual, status: 'PASS' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    results.push({ op, module, scenario, expected, actual: msg.replace(/\s+/g, ' ').slice(0, 400), status: 'FAIL' });
    if (!(e instanceof Check)) console.error(`[${op}] ${scenario}:`, e);
  }
}
export function blocked(op: string, module: string, scenario: string, reason: string) {
  results.push({ op, module, scenario, expected: '—', actual: reason, status: 'BLOCKED' });
}

/* ─────────────── helpers ─────────────── */

export function localDay(offsetDays = 0, tz = 'Europe/London') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offsetDays * 86_400_000));
}
export const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export const isLocalDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isInstant = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && /T/.test(v);

export async function mailLink(to: string, pattern: RegExp, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = (await fs.readdir(OUTBOX).catch(() => [] as string[])).sort().reverse();
    for (const f of files) {
      const eml = await fs.readFile(join(OUTBOX, f), 'utf8');
      if (!eml.includes(`To: ${to}\r\n`)) continue;
      const m = eml.match(pattern);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Check(`no email to ${to} matching ${pattern}`);
}
export async function mailSubjects(to: string) {
  const files = await fs.readdir(OUTBOX).catch(() => [] as string[]);
  const out: string[] = [];
  for (const f of files) {
    const eml = await fs.readFile(join(OUTBOX, f), 'utf8');
    if (eml.includes(`To: ${to}\r\n`)) out.push(/Subject: (.*)\r\n/.exec(eml)?.[1] ?? '');
  }
  return out;
}
export const tokenFrom = (link: string) => decodeURIComponent(new URL(link).searchParams.get('token') ?? '');

/** Operator CLI (bootstraps admin roles). Runs against the QA database from qa/env.sh. */
export function grantRole(email: string, role: string) {
  execFileSync(process.execPath, [resolve(__dirname, '../../shecare-backend/dist.nosync/cli/grant-role.js'), email, role], { env: process.env, stdio: 'pipe' });
}

/**
 * Direct read-only checks against the QA database through the backend's Prisma client (no child processes).
 * Returns the first column of the first row as text, like `psql -At`.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient } = require(resolve(__dirname, '../../shecare-backend/node_modules/@prisma/client'));
let prisma: { $queryRawUnsafe(sql: string): Promise<Record<string, unknown>[]>; $disconnect(): Promise<void> } | null = null;
export async function db(sql: string): Promise<string> {
  prisma ??= new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const rows = await prisma!.$queryRawUnsafe(sql);
  const v = rows[0] ? Object.values(rows[0])[0] : '';
  return v === true ? 't' : v === false ? 'f' : String(v ?? '');
}
export async function closeDb() {
  await prisma?.$disconnect();
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(fn: () => Promise<T | null | undefined | false>, timeoutMs = 30_000, label = 'condition'): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Check(`timed out waiting for ${label}`);
    await sleep(500);
  }
}

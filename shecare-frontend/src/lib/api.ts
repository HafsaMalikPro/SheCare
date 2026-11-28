/**
 * The single SheCare API client (§13.1). Always `credentials: 'include'` plus the CSRF header; maps the error
 * envelope to ApiError (with requestId for support); on 401 it clears cached data, saves the current form draft
 * to sessionStorage and sends the user to sign in with a return path (§13.6). Typed by shecare-shared contracts.
 */
import type { ApiErrorBody, CursorPage } from 'shecare-shared';
import { saveActiveDraft } from './drafts';

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get fieldErrors(): { field: string; issue: string }[] {
    return Array.isArray(this.details) ? (this.details as { field: string; issue: string }[]) : [];
  }
}

export function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.split('=').slice(1).join('=')) : undefined;
}

type Query = Record<string, string | number | boolean | undefined | null | string[]>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  idempotencyKey?: string;
  /** Internal: retries after IDEMPOTENCY_REQUEST_IN_PROGRESS. */
  inProgressRetries?: number;
  signal?: AbortSignal;
  /** Do not redirect to /login on 401 (used by the session probe and auth pages). */
  quiet401?: boolean;
}

export function buildUrl(path: string, query?: Query) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    qs.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = qs.toString();
  return `${API_BASE}${path}${s ? `?${s}` : ''}`;
}

let onUnauthorized: (() => void) | null = null;
/** Registered by the app providers: clears the query cache. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

let signingOut = false;
/**
 * Called by logout: queries that refetch while the session is being revoked must not trigger session recovery
 * (which would land the user on "Your session ended" instead of the sign-in page).
 */
export function markSigningOut() {
  signingOut = true;
}

let csrfPromise: Promise<void> | null = null;
async function ensureCsrf() {
  if (readCookie('sc_csrf')) return;
  csrfPromise ??= fetch(`${API_BASE}/auth/csrf`, { credentials: 'include' }).then(() => undefined).catch(() => undefined).finally(() => (csrfPromise = null));
  await csrfPromise;
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    await ensureCsrf();
    headers['X-CSRF-Token'] = readCookie('sc_csrf') ?? '';
  }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, credentials: 'include', signal: opts.signal, cache: 'no-store' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', 'You appear to be offline or SheCare can’t be reached. Your changes were not saved — please try again.');
  }
  if (res.status === 401 && !opts.quiet401 && typeof window !== 'undefined') handleExpiredSession();
  // The same keyed request is already being processed (e.g. a double-click): wait briefly and ask again; the server then
  // replays the first result. The create never runs twice (server-side reservation).
  if (res.status === 409 && opts.idempotencyKey && (opts.inProgressRetries ?? 0) < 5) {
    const code = ((await res.clone().json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    if (code === 'IDEMPOTENCY_REQUEST_IN_PROGRESS') {
      const attempt = (opts.inProgressRetries ?? 0) + 1;
      await new Promise((r) => setTimeout(r, 250 * attempt));
      return send(path, { ...opts, inProgressRetries: attempt });
    }
  }
  return res;
}

function handleExpiredSession() {
  if (signingOut) return;
  saveActiveDraft();
  onUnauthorized?.();
  const here = window.location.pathname + window.location.search;
  if (!/^\/(login|register|session-expired)/.test(window.location.pathname)) {
    // A hard navigation (not router.push) is deliberate: it drops all in-memory private data (journey 9).
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/session-expired?returnTo=${encodeURIComponent(here)}`);
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    const e = body?.error;
    throw new ApiError(res.status, e?.code ?? 'ERROR', e?.message ?? `Request failed (${res.status})`, e?.details, e?.requestId ?? res.headers.get('x-request-id') ?? undefined);
  }
  return body as T;
}

export const api = {
  async get<T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await parse<{ data: T }>(await send(path, opts))).data;
  },
  async page<T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<CursorPage<T>> {
    return parse<CursorPage<T>>(await send(path, opts));
  },
  async post<T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await parse<{ data: T }>(await send(path, { ...opts, method: 'POST', body: body ?? {} }))).data;
  },
  async patch<T>(path: string, body: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await parse<{ data: T }>(await send(path, { ...opts, method: 'PATCH', body }))).data;
  },
  async put<T>(path: string, body: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await parse<{ data: T }>(await send(path, { ...opts, method: 'PUT', body }))).data;
  },
  async delete<T = void>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    const r = await parse<{ data: T } | undefined>(await send(path, { ...opts, method: 'DELETE', body }));
    return (r as { data: T } | undefined)?.data as T;
  },
};

export const newIdempotencyKey = () => (typeof globalThis.crypto?.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** User-facing message for any error, mapped from the envelope (§13.1). */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'VALIDATION_FAILED' && e.fieldErrors.length) return e.fieldErrors.map((f) => (f.field && f.field !== '(body)' ? `${humanField(f.field)}: ${f.issue}` : f.issue)).join(' · ');
    return e.message;
  }
  if (e instanceof Error && e.name === 'AbortError') return 'Request cancelled.';
  return 'Something went wrong. Please try again.';
}

function humanField(f: string) {
  return f.replace(/([A-Z])/g, ' $1').replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** Upload a file to a signed URL (R2 presigned PUT or the local signed endpoint). */
export function uploadToSignedUrl(upload: { url: string; headers: Record<string, string> }, file: Blob, onProgress?: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', upload.url);
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress?.(Math.round((ev.loaded / ev.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}

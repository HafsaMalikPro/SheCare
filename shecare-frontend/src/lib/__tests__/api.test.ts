import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, buildUrl, errorMessage, markSigningOut, setUnauthorizedHandler } from '../api';
import { registerActiveDraft } from '../drafts';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

describe('api client (§13.1)', () => {
  const fetchMock = vi.fn();
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, pathname: '/symptoms', search: '?tab=log', assign, replace: vi.fn() } });
    document.cookie = 'sc_csrf=tok123; path=/';
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    setUnauthorizedHandler(null);
  });

  // A request ID that de-duplicates a double-click, not a credential (named so secret scanners don't misread it).
  const sameRequest = 'double-click-request';

  it('a keyed request that is still in progress (double-click) waits and receives the replayed result', async () => {
    fetchMock
      .mockResolvedValueOnce(json(409, { error: { code: 'IDEMPOTENCY_REQUEST_IN_PROGRESS', message: 'busy', requestId: 'r1' } }))
      .mockResolvedValueOnce(json(201, { data: { id: 'same' } }, { 'Idempotent-Replay': 'true' }));
    await expect(api.post('/mood-logs', { mood: 3 }, { idempotencyKey: sameRequest })).resolves.toEqual({ id: 'same' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers['Idempotency-Key']).toBe(sameRequest);
  });

  it('a reused key with a different body is NOT retried (it is a real conflict)', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'reused', requestId: 'r2' } }));
    await expect(api.post('/mood-logs', { mood: 3 }, { idempotencyKey: sameRequest })).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('builds query strings, joining arrays and skipping empty values', () => {
    expect(buildUrl('/timeline', { types: ['mood', 'sleep'], q: '', from: undefined, limit: 30 })).toBe('/api/v1/timeline?types=mood%2Csleep&limit=30');
  });

  it('unwraps the success envelope and always sends credentials', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { id: 'x' }, meta: { requestId: 'r1' } }));
    await expect(api.get('/me')).resolves.toEqual({ id: 'x' });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });

  it('sends the CSRF token and Idempotency-Key on writes', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: { ok: true } }));
    await api.post('/period-entries', { startDate: '2026-11-01' }, { idempotencyKey: 'k1' });
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers['X-CSRF-Token']).toBe('tok123');
    expect(headers['Idempotency-Key']).toBe('k1');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('maps the error envelope, keeping code, details and requestId for support', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: 'PERIOD_ENTRY_OVERLAP', message: 'This period overlaps.', requestId: 'req_9' } }));
    const e = await api.post('/period-entries', {}).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: 'PERIOD_ENTRY_OVERLAP', requestId: 'req_9' });
    expect(errorMessage(e)).toBe('This period overlaps.');
  });

  it('turns validation details into a readable message', () => {
    const e = new ApiError(400, 'VALIDATION_FAILED', 'Invalid', [{ field: 'endDate', issue: 'must be after the start' }]);
    expect(errorMessage(e)).toBe('End Date: must be after the start');
  });

  it('reports offline / network failures without pretending the save happened', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const e = (await api.post('/mood-logs', {}).catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('NETWORK_ERROR');
    expect(e.message).toMatch(/not saved/);
  });

  it('on 401: saves the active draft to sessionStorage, clears the cache and redirects with a return path', async () => {
    const clear = vi.fn();
    setUnauthorizedHandler(clear);
    const unregister = registerActiveDraft('sc_draft:test', () => ({ notes: 'keep me' }));
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'SESSION_EXPIRED', message: 'ended' } }));
    await api.get('/me').catch(() => undefined);
    expect(JSON.parse(sessionStorage.getItem('sc_draft:test')!).values).toEqual({ notes: 'keep me' });
    expect(localStorage.length).toBe(0);
    expect(clear).toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith('/session-expired?returnTo=%2Fsymptoms%3Ftab%3Dlog');
    unregister();
  });

  it('quiet401 requests (login) do not redirect', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'no' } }));
    await api.post('/auth/login', {}, { quiet401: true }).catch(() => undefined);
    expect(assign).not.toHaveBeenCalled();
  });

  it('does not start session recovery while signing out', async () => {
    markSigningOut();
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }));
    await api.get('/me').catch(() => undefined);
    expect(assign).not.toHaveBeenCalled();
  });
});

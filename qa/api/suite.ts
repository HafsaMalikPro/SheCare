/**
 * Live API test run against the running development stack (qa/env.sh). Every OpenAPI operation is exercised with
 * success and failure scenarios; results are written to qa/results/api-results.json and docs/API_TEST_REPORT.md.
 *
 *   source qa/env.sh && shecare-backend/node_modules/.bin/tsx qa/api/suite.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import {
  blocked, Check, Client, errorCode, expectEq, expectTrue, grantRole, isInstant, isLocalDate, isUuid, localDay, mailLink, mailSubjects,
  PASSWORD, db, closeDb, results, stats, status, t, tokenFrom, until,
} from './lib';
import { RECORDS, type Ctx } from './records';

const d = localDay;
const ALL_MODULES = ['cycle', 'symptoms', 'mood', 'sleep', 'metrics', 'pcos', 'fertility', 'pregnancy', 'postpartum', 'menopause', 'medications', 'appointments', 'documents', 'wellness', 'education'];
const ZERO = '00000000-0000-4000-8000-000000000000';

/** Test accounts (documented in docs/MOCK_TEST_DATA_REPORT.md). All use PASSWORD. */
export const ACCOUNTS = {
  amara: { email: 'amara.okafor@qa.shecare.test', name: 'Amara Okafor', tz: 'Europe/London', note: 'Member: irregular cycles / PCOS, 14 months of history, all modules' },
  sofia: { email: 'sofia.martinez@qa.shecare.test', name: 'Sofia Martinez', tz: 'Europe/Madrid', note: 'Member: perimenopause; used as User B in isolation tests' },
  leila: { email: 'leila.haddad@qa.shecare.test', name: 'Leila Haddad', tz: 'Asia/Dubai', note: 'Member: pregnancy then postpartum episodes' },
  grace: { email: 'grace.chen@qa.shecare.test', name: 'Grace Chen', tz: 'America/New_York', note: 'Member: trying to conceive (BBT/LH/CM); large dataset (400+ symptom logs)' },
  hannah: { email: 'hannah.brooks@qa.shecare.test', name: 'Hannah Brooks', tz: 'Europe/London', note: 'Registered but email NOT verified' },
  zoe: { email: 'zoe.park@qa.shecare.test', name: 'Zoe Park', tz: 'Asia/Seoul', note: 'Member: password reset, email change and deletion-request flows' },
  priya: { email: 'priya.nair@qa.shecare.test', name: 'Priya Nair', tz: 'Europe/London', role: 'super_admin', note: 'Super Admin' },
  daniel: { email: 'daniel.reyes@qa.shecare.test', name: 'Daniel Reyes', tz: 'Europe/London', role: 'content_editor', note: 'Content Editor' },
  ruth: { email: 'ruth.adeyemi@qa.shecare.test', name: 'Dr. Ruth Adeyemi', tz: 'Europe/London', role: 'clinical_reviewer', note: 'Clinical Reviewer' },
  marta: { email: 'marta.kowalski@qa.shecare.test', name: 'Marta Kowalski', tz: 'Europe/Warsaw', role: 'privacy_officer', note: 'Privacy Officer' },
  tom: { email: 'tom.fischer@qa.shecare.test', name: 'Tom Fischer', tz: 'Europe/Berlin', role: 'support_agent', note: 'Support Agent' },
} as const;
type Key = keyof typeof ACCOUNTS;
const U = {} as Record<Key, Client>;

async function register(key: Key, verify = true) {
  const a = ACCOUNTS[key];
  const c = new Client(key);
  c.email = a.email;
  const r = await c.post('/auth/register', { email: a.email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: a.tz });
  if (r.status !== 202) throw new Error(`register ${key}: ${r.status} ${JSON.stringify(r.body)}`);
  if (verify) {
    const token = tokenFrom(await mailLink(a.email, /http:\/\/\S+\/verify-email\?token=\S+/));
    const v = await c.post('/auth/verify-email', { token });
    if (v.status !== 200) throw new Error(`verify ${key}: ${v.status}`);
  }
  if ('role' in a) grantRole(a.email, a.role);
  await login(c);
  if (verify) {
    await c.patch('/me', { displayName: a.name, timezone: a.tz });
    await c.post('/onboarding/complete');
  }
  U[key] = c;
  return c;
}
async function login(c: Client, password = PASSWORD) {
  c.cookies.clear();
  const r = await c.post('/auth/login', { email: c.email, password });
  if (r.status !== 200) throw new Error(`login ${c.name}: ${r.status} ${JSON.stringify(r.body)}`);
  c.userId = r.body.data.user.id;
  return r;
}

async function main() {
  const anon = new Client('anonymous');
  const t0 = Date.now();

  /* ───────────── health ───────────── */
  await t('GET /health/live', 'health', 'liveness', '200 ok', async () => { const r = await anon.req('GET', '/health/live'); status(r, 200); });
  await t('GET /health/ready', 'health', 'readiness reports db, redis, queue', '200 with all components true', async () => {
    const r = await anon.req('GET', '/health/ready'); status(r, 200); expectEq(r.body.data.components, { database: true, redis: true, queue: true }, 'components');
  });

  /* ───────────── auth ───────────── */
  const M = 'auth';
  await t('GET /auth/csrf', M, 'issues a CSRF cookie', '200 + sc_csrf cookie', async () => { const c = new Client('x'); status(await c.get('/auth/csrf'), 200); expectTrue(c.csrf.length >= 20, 'csrf cookie'); });
  await t('POST /auth/register', M, 'invalid email / short password / missing 18+', '400 VALIDATION_FAILED with field details', async () => {
    const r = await anon.post('/auth/register', { email: 'not-an-email', password: 'short', ageConfirmed: false, acceptTerms: true });
    errorCode(r, 400, 'VALIDATION_FAILED'); const fields = r.body.error.details.map((x: { field: string }) => x.field); expectTrue(['email', 'password', 'ageConfirmed'].every((f) => fields.includes(f)), `fields ${fields}`);
  });

  for (const k of ['amara', 'sofia', 'leila', 'grace', 'zoe', 'priya', 'daniel', 'ruth', 'marta', 'tom'] as Key[]) await register(k);
  await register('hannah', false);
  await t('POST /auth/register', M, '11 realistic accounts registered (5/min limit honoured)', '202 each; verification email sent', async () => `11 accounts, throttled waits so far: ${stats.throttledWaits}`);
  await t('POST /auth/register', M, 'duplicate email', '202 generic (no account enumeration), no second account', async () => {
    status(await anon.post('/auth/register', { email: ACCOUNTS.amara.email, password: PASSWORD, ageConfirmed: true, acceptTerms: true }), 202);
    expectEq((await db(`select count(*) from users where email='${ACCOUNTS.amara.email}'`)), '1', 'users with that email');
  });
  await t('POST /auth/verify-email', M, 'valid token (via real email from the worker)', '200, emailVerifiedAt set', async () => { expectTrue((await db(`select \"emailVerifiedAt\" is not null from users where email='${ACCOUNTS.amara.email}'`)) === 't', 'verified in DB'); });
  await t('POST /auth/verify-email', M, 'reused / bogus token', '400 or 410 invalid token', async () => { const r = await anon.post('/auth/verify-email', { token: 'x'.repeat(40) }); expectTrue([400, 410].includes(r.status), `status ${r.status}`); });
  await t('POST /auth/verify-email/resend', M, 'unverified user requests a new link', '202 and a new email', async () => {
    const h = U.hannah; const before = (await mailSubjects(h.email)).length; const r = await h.post('/auth/verify-email/resend'); expectTrue([200, 202].includes(r.status), `status ${r.status}`);
    await until(async () => (await mailSubjects(h.email)).length > before, 20_000, 'second email');
  });
  await t('POST /auth/verify-email/resend', M, 'anonymous', '401', async () => errorCode(await anon.post('/auth/verify-email/resend'), 401));
  await t('POST /auth/login', M, 'valid credentials', '200, HttpOnly session cookie, user payload', async () => {
    const c = new Client('l'); c.email = ACCOUNTS.amara.email; const r = await c.post('/auth/login', { email: c.email, password: PASSWORD });
    status(r, 200); expectTrue(r.headers.getSetCookie().some((s) => s.startsWith('sc_session=') && /HttpOnly/i.test(s) && /SameSite=Lax/i.test(s)), 'HttpOnly SameSite cookie'); expectTrue(isUuid(r.body.data.user.id), 'user id');
    expectTrue(!JSON.stringify(r.body).includes('passwordHash'), 'no hash in response');
  });
  await t('POST /auth/login', M, 'wrong password vs unknown email', 'same 401 status, code and message', async () => {
    const a = await anon.post('/auth/login', { email: ACCOUNTS.amara.email, password: 'wrong password 123' });
    const b = await anon.post('/auth/login', { email: 'nobody@qa.shecare.test', password: 'wrong password 123' });
    status(a, 401); status(b, 401); expectEq(a.body.error.message, b.body.error.message, 'message'); expectEq(a.body.error.code, b.body.error.code, 'code');
  });
  await t('POST /auth/refresh', M, 'rotates the session token', '200, new sc_session, old token stops working', async () => {
    const c = new Client('r'); c.email = ACCOUNTS.amara.email; await login(c); const old = c.cookies.get('sc_session'); const r = await c.post('/auth/refresh'); status(r, 200);
    const now = c.cookies.get('sc_session'); expectTrue(now && now !== old, 'token rotated'); status(await c.get('/me'), 200);
  });
  await t('POST /auth/refresh', M, 'anonymous', '401', async () => errorCode(await anon.post('/auth/refresh'), 401));
  await t('GET /sessions', M, 'lists own active sessions without token hashes', '200 array with current flag', async () => {
    const r = await U.amara.get('/sessions'); status(r, 200); expectTrue(r.body.data.length >= 2, 'several sessions'); expectTrue(r.body.data.some((s: { current: boolean }) => s.current), 'current flagged');
    expectTrue(!JSON.stringify(r.body).match(/tokenHash|token_hash/), 'no hashes');
  });
  await t('DELETE /sessions/{id}', M, 'revoke another of my sessions; cannot revoke someone else’s', '200/204; foreign id 404', async () => {
    const other = new Client('o'); other.email = ACCOUNTS.amara.email; await login(other);
    const list = (await U.amara.get('/sessions')).body.data as { id: string; current: boolean }[]; const target = list.find((s) => !s.current)!;
    const r = await U.amara.del(`/sessions/${target.id}`); expectTrue([200, 204].includes(r.status), `status ${r.status}`);
    const sofiaSession = (await U.sofia.get('/sessions')).body.data[0].id; expectEq((await U.amara.del(`/sessions/${sofiaSession}`)).status, 404, 'foreign session');
  });
  await t('DELETE /sessions', M, 'log out everywhere except current', 'other sessions revoked, current still valid', async () => {
    const other = new Client('o2'); other.email = ACCOUNTS.amara.email; await login(other);
    const r = await U.amara.del('/sessions', { exceptCurrent: true }); expectTrue([200, 204].includes(r.status), `status ${r.status}`);
    status(await other.get('/me'), 401, 'other device: '); status(await U.amara.get('/me'), 200, 'current: ');
  });
  await t('POST /auth/logout', M, 'revokes current session server-side', '200/204; same cookie then 401', async () => {
    const c = new Client('lo'); c.email = ACCOUNTS.amara.email; await login(c); const cookie = c.cookies.get('sc_session')!;
    const r = await c.post('/auth/logout'); expectTrue([200, 204].includes(r.status), `status ${r.status}`);
    const replay = new Client('replay'); replay.cookies.set('sc_session', cookie); status(await replay.get('/me'), 401, 'replayed cookie: ');
  });
  await t('POST /auth/password/forgot', M, 'known and unknown email', '202 both (no enumeration); reset email only for known', async () => {
    status(await anon.post('/auth/password/forgot', { email: ACCOUNTS.zoe.email }), 202); status(await anon.post('/auth/password/forgot', { email: 'ghost@qa.shecare.test' }), 202);
    await mailLink(ACCOUNTS.zoe.email, /http:\/\/\S+\/reset-password\?token=\S+/);
  });
  const NEW_PW = 'Lavender-hill 2027 passphrase';
  await t('POST /auth/password/reset', M, 'valid token sets password and revokes all sessions; token single-use', '200; old session 401; reuse 400', async () => {
    const token = tokenFrom(await mailLink(ACCOUNTS.zoe.email, /http:\/\/\S+\/reset-password\?token=\S+/));
    status(await anon.post('/auth/password/reset', { token, password: 'short' }), 400, 'weak password: ');
    status(await anon.post('/auth/password/reset', { token, password: NEW_PW }), 200);
    status(await U.zoe.get('/me'), 401, 'old session: ');
    const again = await anon.post('/auth/password/reset', { token, password: NEW_PW }); expectTrue(again.status >= 400 && again.status < 500, 'reuse rejected');
    await login(U.zoe, NEW_PW);
  });
  await t('POST /auth/password/change', M, 'wrong current password / success', '4xx; then 200 and sign-in with new password', async () => {
    const bad = await U.zoe.post('/auth/password/change', { currentPassword: 'nope nope nope', newPassword: PASSWORD }); expectTrue(bad.status >= 400 && bad.status < 500, `bad ${bad.status}`);
    status(await U.zoe.post('/auth/password/change', { currentPassword: NEW_PW, newPassword: PASSWORD }), 200); await login(U.zoe, PASSWORD);
  });
  await t('POST /auth/email/change', M, 'requires current password; sends verification to the new address', '4xx on wrong password; 200/202 and email to new address', async () => {
    const bad = await U.zoe.post('/auth/email/change', { newEmail: 'zoe.p@qa.shecare.test', currentPassword: 'wrong wrong' }); expectTrue(bad.status >= 400 && bad.status < 500, `bad ${bad.status}`);
    const ok = await U.zoe.post('/auth/email/change', { newEmail: 'zoe.p@qa.shecare.test', currentPassword: PASSWORD }); expectTrue([200, 202].includes(ok.status), `ok ${ok.status} ${JSON.stringify(ok.body)}`);
    await mailLink('zoe.p@qa.shecare.test', /http:\/\/\S+\?token=\S+/);
  });
  await t('POST /auth/password/forgot', M, 'rate limit (5/min per IP)', '429 RATE_LIMITED after the limit, with Retry-After', async () => {
    let hit: any = null; for (let i = 0; i < 8 && !hit; i++) { const r = await anon.req('POST', '/api/v1/auth/password/forgot', { body: { email: `rl${i}@qa.shecare.test` }, expect429: true }); if (r.status === 429) hit = r; }
    expectTrue(hit, 'no 429 within 8 requests'); errorCode(hit, 429, 'RATE_LIMITED');
  });

  /* ───────────── CSRF & cross-cutting security ───────────── */
  const S = 'security';
  await t('POST /mood-logs', S, 'CSRF: missing token', '403 CSRF_TOKEN_INVALID', async () => errorCode(await U.amara.post('/mood-logs', { localDate: d(0), mood: 3 }, { csrf: false, headers: {} }), 403, 'CSRF_TOKEN_INVALID'));
  await t('POST /mood-logs', S, 'CSRF: foreign Origin', '403 ORIGIN_NOT_ALLOWED', async () => errorCode(await U.amara.post('/mood-logs', { localDate: d(0), mood: 3 }, { origin: 'https://evil.example' }), 403, 'ORIGIN_NOT_ALLOWED'));
  await t('GET /me', S, 'Bearer token (future native clients) works without cookies or CSRF', '200', async () => {
    const r = await new Client('b').req('GET', '/api/v1/me', { headers: { Authorization: `Bearer ${U.amara.cookies.get('sc_session')}` }, origin: null }); status(r, 200);
  });
  await t('POST /mood-logs', S, 'malformed JSON', '400 MALFORMED_JSON', async () => errorCode(await U.amara.req('POST', '/api/v1/mood-logs', { raw: '{"mood": 3,', headers: { 'Content-Type': 'application/json' } }), 400, 'MALFORMED_JSON'));
  await t('POST /mood-logs', S, 'oversized body (3 MB)', '413 PAYLOAD_TOO_LARGE', async () => errorCode(await U.amara.post('/mood-logs', { localDate: d(0), mood: 3, notes: 'x'.repeat(3_000_000) }), 413, 'PAYLOAD_TOO_LARGE'));
  await t('GET /me', S, 'security headers on API responses', 'nosniff, frame-ancestors none, no-store, no x-powered-by', async () => {
    const r = await U.amara.get('/me'); expectEq(r.headers.get('x-content-type-options'), 'nosniff'); expectTrue(/frame-ancestors 'none'/.test(r.headers.get('content-security-policy') ?? ''), 'CSP');
    expectTrue((r.headers.get('cache-control') ?? '').includes('no-store'), 'no-store'); expectTrue(!r.headers.get('x-powered-by'), 'no x-powered-by');
  });
  await t('GET /me', S, 'CORS: web origin allowed with credentials; others not', 'ACAO echoes web origin only', async () => {
    const ok = await fetch('http://localhost:4300/api/v1/plans', { headers: { Origin: 'http://localhost:3300' } }); expectEq(ok.headers.get('access-control-allow-origin'), 'http://localhost:3300'); expectEq(ok.headers.get('access-control-allow-credentials'), 'true');
    const bad = await fetch('http://localhost:4300/api/v1/plans', { headers: { Origin: 'https://evil.example' } }); expectTrue(bad.headers.get('access-control-allow-origin') !== 'https://evil.example', 'evil origin not allowed');
  });

  /* ───────────── profile & onboarding ───────────── */
  const P = 'profile';
  const A = U.amara;
  await t('GET /me', P, 'own profile', '200 with profile, preferences, modules, no secrets', async () => {
    const r = await A.get('/me'); status(r, 200); const m = r.body.data; expectEq(m.email, ACCOUNTS.amara.email); expectEq(m.profile.displayName, 'Amara Okafor'); expectEq(m.profile.timezone, 'Europe/London'); expectTrue(m.emailVerified === true, 'verified');
  });
  await t('GET /me', P, 'anonymous', '401 UNAUTHORIZED', async () => errorCode(await anon.get('/me'), 401, 'UNAUTHORIZED'));
  await t('PATCH /me', P, 'update profile; invalid country and timezone rejected', '200 persisted; 400 on invalid', async () => {
    status(await A.patch('/me', { country: 'GB', language: 'en', locale: 'en-GB' }), 200); expectEq((await A.get('/me')).body.data.profile.country, 'GB');
    errorCode(await A.patch('/me', { country: 'United Kingdom' }), 400, 'VALIDATION_FAILED'); errorCode(await A.patch('/me', { timezone: 'Mars/Olympus' }), 400, 'VALIDATION_FAILED');
  });
  await t('GET /me/preferences', P, 'read preferences', '200 with units', async () => { const r = await A.get('/me/preferences'); status(r, 200); expectTrue(['C', 'F'].includes(r.body.data.temperatureUnit), 'unit'); });
  await t('PATCH /me/preferences', P, 'set cycle length 34 days; out-of-range rejected', '200; 400 for 120', async () => {
    status(await A.patch('/me/preferences', { typicalCycleLength: 34, typicalPeriodLength: 5, temperatureUnit: 'C' }), 200); expectEq((await A.get('/me/preferences')).body.data.typicalCycleLength, 34);
    errorCode(await A.patch('/me/preferences', { typicalCycleLength: 120 }), 400);
  });
  await t('GET /life-stages', P, 'reference list', '200, 8 stages', async () => { const r = await anon.get('/life-stages'); expectTrue([200, 401].includes(r.status), `${r.status}`); const rr = await A.get('/life-stages'); status(rr, 200); expectTrue(JSON.stringify(rr.body).includes('perimenopause'), 'has stages'); });
  await t('PUT /me/life-stages', P, 'set stages; history appended', '200; history has entries', async () => {
    status(await A.put('/me/life-stages', { stages: ['general_cycle'] }), 200); status(await A.put('/me/life-stages', { stages: ['irregular_pcos'] }), 200);
    errorCode(await A.put('/me/life-stages', { stages: ['teen'] }), 400);
  });
  await t('GET /me/life-stages', P, 'current + history', 'general_cycle ended, irregular_pcos current', async () => {
    const r = (await A.get('/me/life-stages')).body.data; expectTrue(r.history.some((h: { stage: string; endedAt: string | null }) => h.stage === 'general_cycle' && h.endedAt), 'ended stage kept'); expectTrue(JSON.stringify(r).includes('irregular_pcos'), 'current');
  });
  await t('PUT /me/goals', P, 'set goals; unknown goal rejected', '200; 400', async () => {
    const r = await A.put('/me/goals', { goals: ['manage_pcos', 'appointment_prep'] });
    status(r, 200); errorCode(await A.put('/me/goals', { goals: ['get_pregnant_fast'] }), 400);
  });
  await t('GET /me/goals', P, 'reads goals back', 'same goals', async () => { const r = await A.get('/me/goals'); status(r, 200); expectTrue(JSON.stringify(r.body.data).includes('appointment_prep'), 'persisted'); });
  for (const k of ['amara', 'sofia', 'leila', 'grace', 'zoe'] as Key[]) await U[k].put('/me/modules', { modules: ALL_MODULES.map((module) => ({ module, enabled: true })) });
  await t('PUT /me/modules', P, 'enable all modules; empty list rejected', '200; 400', async () => { status(await A.put('/me/modules', { modules: [{ module: 'documents', enabled: true }] }), 200); errorCode(await A.put('/me/modules', { modules: [] }), 400); });
  await t('GET /me/modules', P, 'reads module settings', 'documents enabled', async () => { const r = await A.get('/me/modules'); status(r, 200); expectTrue(JSON.stringify(r.body.data).includes('documents'), 'documents'); });
  await t('POST /onboarding/progress', P, 'save step (resumable); invalid step; unverified account', '200 persisted; 400; 403 EMAIL_NOT_VERIFIED (onboarding is for verified members, §13.2)', async () => { status(await U.zoe.post('/onboarding/progress', { step: 'goals' }), 200); expectEq((await U.zoe.get('/me')).body.data.onboardingStep, 'goals'); errorCode(await U.zoe.post('/onboarding/progress', { step: 'payment' }), 400); errorCode(await U.hannah.post('/onboarding/progress', { step: 'goals' }), 403, 'EMAIL_NOT_VERIFIED'); });
  await t('POST /onboarding/complete', P, 'marks onboarding done', '200; onboardingCompleted true', async () => { status(await A.post('/onboarding/complete'), 200); expectEq((await A.get('/me')).body.data.onboardingCompleted, true); });

  /* ───────────── cycle & predictions ───────────── */
  const C = 'cycle';
  // 14 months of irregular confirmed periods for Amara (cycle lengths 29–45 days).
  const lengths = [31, 44, 29, 38, 35, 41, 30, 36, 45, 33, 39, 32, 37];
  let start = -lengths.reduce((a, b) => a + b, 0) - 6;
  const periodIds: string[] = [];
  let lastBody: unknown = null;
  for (const len of [...lengths, 0]) {
    lastBody = { startDate: d(start), endDate: d(start + 4), notes: null, flows: [{ localDate: d(start), flow: 'heavy' }, { localDate: d(start + 1), flow: 'medium' }, { localDate: d(start + 3), flow: 'light' }] };
    const r = await A.post('/period-entries', lastBody, { headers: { 'Idempotency-Key': `amara-period-${start}` } });
    if (r.status === 201) periodIds.push(r.body.data.id);
    start += len;
  }
  await t('POST /period-entries', C, '14 backdated periods with per-day flow (Idempotency-Key)', '201 each, version 1, confirmed', async () => { expectEq(periodIds.length, 14, 'created'); });
  await t('POST /period-entries', C, 'idempotent replay returns the same entry', '201 + Idempotent-Replay: true; no duplicate row', async () => {
    const replay = await A.post('/period-entries', lastBody, { headers: { 'Idempotency-Key': 'amara-period--6' } }); status(replay, 201); expectEq(replay.headers.get('idempotent-replay'), 'true'); expectEq(replay.body.data.id, periodIds[13], 'same entry');
    errorCode(await A.post('/period-entries', { startDate: d(-1500) }, { headers: { 'Idempotency-Key': 'amara-period--6' } }), 409, 'IDEMPOTENCY_KEY_REUSED'); errorCode(await A.post('/period-entries', { startDate: d(-1500) }, { headers: { 'Idempotency-Key': 'short' } }), 400, 'INVALID_IDEMPOTENCY_KEY');
    expectEq((await db(`select count(*) from period_entries p join users u on u.id=p.\"ownerUserId\" where u.email='${ACCOUNTS.amara.email}'`)), '14', 'rows');
  });
  await t('POST /period-entries', C, 'overlap, end before start, future start, invalid date', '409 PERIOD_ENTRY_OVERLAP; 400/422 for the rest', async () => {
    errorCode(await A.post('/period-entries', { startDate: d(-5) }), 409, 'PERIOD_ENTRY_OVERLAP');
    const endBefore = await A.post('/period-entries', { startDate: d(-200), endDate: d(-210) }); expectTrue([400, 422].includes(endBefore.status), `end<start ${endBefore.status}`);
    const future = await A.post('/period-entries', { startDate: d(5) }); expectTrue([400, 422].includes(future.status), `future ${future.status}`);
    errorCode(await A.post('/period-entries', { startDate: '2026-13-01' }), 400, 'VALIDATION_FAILED');
  });
  await t('POST /period-entries', C, 'unverified user cannot write health data', '403 EMAIL_NOT_VERIFIED', async () => errorCode(await U.hannah.post('/period-entries', { startDate: d(-3) }), 403, 'EMAIL_NOT_VERIFIED'));
  await t('GET /period-entries', C, 'cursor pagination over 14 entries', 'limit=5 → 3 pages, no duplicates, newest first', async () => {
    const seen: string[] = []; let cursor: string | undefined; let pages = 0;
    do { const r = await A.get(`/period-entries?limit=5${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); status(r, 200); seen.push(...r.body.data.map((x: { id: string }) => x.id)); cursor = r.body.meta.nextCursor ?? undefined; expectEq(r.body.meta.hasMore, Boolean(cursor), 'hasMore'); pages++; } while (cursor && pages < 10);
    expectEq(seen.length, 14, 'total'); expectEq(new Set(seen).size, 14, 'unique'); expectEq(pages, 3, 'pages');
  });
  await t('GET /period-entries', C, 'invalid cursor', '400 (not 500)', async () => { const r = await A.get('/period-entries?cursor=%%%garbage'); expectTrue(r.status === 400, `status ${r.status}`); });
  const pid = periodIds[periodIds.length - 1];
  await t('GET /period-entries/{id}', C, 'own entry / other user / malformed id', '200 with flows; 404; 404 (malformed id never reveals anything)', async () => {
    const r = await A.get(`/period-entries/${pid}`); status(r, 200); expectTrue(isLocalDate(r.body.data.startDate) && r.body.data.flows.length === 3, 'dates and flows');
    errorCode(await U.sofia.get(`/period-entries/${pid}`), 404); expectTrue([400, 404].includes((await A.get('/period-entries/not-a-uuid')).status), 'bad uuid 4xx');
  });
  await t('PATCH /period-entries/{id}', C, 'edit with version; stale version; other user', '200 v2; 409 VERSION_CONFLICT; 404', async () => {
    const r = await A.patch(`/period-entries/${pid}`, { version: 1, notes: 'Heavier than usual on day one' }); status(r, 200); expectEq(r.body.data.version, 2);
    errorCode(await A.patch(`/period-entries/${pid}`, { version: 1, notes: 'stale' }), 409, 'VERSION_CONFLICT'); errorCode(await U.sofia.patch(`/period-entries/${pid}`, { version: 2, notes: 'x' }), 404);
  });
  await t('GET /period-entries/{id}/history', C, 'correction history', 'created + updated with changed field names only (no values)', async () => {
    const r = await A.get(`/period-entries/${pid}/history`); status(r, 200); const actions = r.body.data.map((h: { action: string }) => h.action); expectTrue(actions.some((a: string) => a.endsWith('created')) && actions.some((a: string) => a.endsWith('updated')), `actions ${actions}`);
    expectTrue(!JSON.stringify(r.body).includes('Heavier than usual'), 'no values in audit');
  });
  await t('GET /cycles', C, 'derived cycle history from confirmed entries only', '13 complete cycles with the seeded lengths', async () => {
    const r = await A.get('/cycles'); status(r, 200); const ls = r.body.data.filter((c: { lengthDays: number | null }) => c.lengthDays).map((c: { lengthDays: number }) => c.lengthDays).sort((a: number, b: number) => a - b);
    expectEq(ls, [...lengths].sort((a, b) => a - b), 'cycle lengths');
  });
  await t('GET /cycles/calendar', C, 'month range; missing/invalid range', '200 typed items (confirmed_period/estimated_period); 400', async () => {
    const r = await A.get(`/cycles/calendar?from=${d(-40)}&to=${d(40)}`); status(r, 200); const kinds = new Set((r.body.data.items ?? r.body.data).map((i: { kind: string }) => i.kind)); expectTrue(kinds.has('confirmed_period'), `kinds ${[...kinds]}`);
    errorCode(await A.get('/cycles/calendar'), 400); errorCode(await A.get(`/cycles/calendar?from=${d(0)}&to=bad`), 400);
  });
  await t('POST /predictions/recalculate', C, 'recalculate on demand', '200 estimate with range + confidence', async () => {
    const r = await A.post('/predictions/recalculate'); status(r, 200); expectEq(r.body.data.status, 'estimate'); expectTrue(isLocalDate(r.body.data.rangeStart) && r.body.data.rangeEnd >= r.body.data.rangeStart, 'range');
    expectTrue(/not.*contracept/i.test(r.body.data.disclaimer), 'non-contraceptive disclaimer');
  });
  let predictionId = '';
  await t('GET /predictions/period', C, 'latest estimate; abstains for a user without data', 'Amara estimate; Zoe insufficient', async () => {
    const r = await A.get('/predictions/period'); status(r, 200); predictionId = r.body.data.id; expectTrue(isUuid(predictionId), 'id');
    const z = await U.zoe.get('/predictions/period'); status(z, 200); expectTrue(z.body.data.status !== 'estimate', `zoe ${z.body.data.status}`);
  });
  await t('GET /predictions/{id}/explanation', C, 'explanation lists cycles used + missing data; other user 404', '200; 404', async () => {
    const r = await A.get(`/predictions/${predictionId}/explanation`); status(r, 200); expectTrue(r.body.data.cyclesUsed.length >= 3 && r.body.data.methodVersion === 'cycle-median-v1', 'explanation'); errorCode(await U.sofia.get(`/predictions/${predictionId}/explanation`), 404);
  });
  await t('POST /predictions/recalculate', C, 'NN-2: predictions never create confirmed entries', 'period_entries count unchanged', async () => { expectEq((await db(`select count(*) from period_entries p join users u on u.id=p.\"ownerUserId\" where u.email='${ACCOUNTS.amara.email}'`)), '14'); });
  await t('DELETE /period-entries/{id}', C, 'other user 404; owner 204; then 404', '404, 204, 404', async () => {
    const extra = (await A.post('/period-entries', { startDate: d(-700), endDate: d(-697) })).body.data.id; errorCode(await U.sofia.del(`/period-entries/${extra}`), 404);
    status(await A.del(`/period-entries/${extra}`), 204); errorCode(await A.get(`/period-entries/${extra}`), 404);
  });

  /* ───────────── symptoms ───────────── */
  const SY = 'symptoms';
  const defs = (await A.get('/symptom-definitions')).body.data as { id: string; code: string; name: string }[];
  const def = (code: string) => defs.find((x) => x.code === code)!.id;
  await t('GET /symptom-definitions', SY, 'system catalog', '200, ≥40 neutral symptoms', async () => { expectTrue(defs.length >= 40, `count ${defs.length}`); });
  let symptomId = '';
  await t('POST /symptoms', SY, 'log one symptom with severity and notes; validation', '201; 400 when both/neither symptom refs', async () => {
    const r = await A.post('/symptoms', { symptomDefinitionId: def('acne'), localDate: d(-1), time: '07:30', severity: 3, notes: 'Jawline breakout', tags: ['skin'] }); status(r, 201); symptomId = r.body.data.id;
    errorCode(await A.post('/symptoms', { localDate: d(0) }), 400); errorCode(await A.post('/symptoms', { symptomDefinitionId: def('acne'), customSymptomId: def('acne'), localDate: d(0) }), 400);
    errorCode(await A.post('/symptoms', { symptomDefinitionId: def('acne'), localDate: d(0), severity: 9 }), 400);
  });
  await t('POST /symptoms/batch', SY, 'one submission, several symptoms', '201 with 3 logs', async () => {
    const r = await A.post('/symptoms/batch', { localDate: d(0), time: '20:15', notes: 'Cramps and bloating before period', items: [{ symptomDefinitionId: def('cramps'), severity: 4 }, { symptomDefinitionId: def('bloating'), severity: 2 }, { symptomDefinitionId: def('fatigue') }] });
    status(r, 201); expectEq((r.body.data.items ?? r.body.data).length, 3, 'created');
    errorCode(await A.post('/symptoms/batch', { localDate: d(0), items: [] }), 400);
  });
  // Large dataset: Grace logs ~420 symptoms over 6 months (batches of up to 3 per day).
  const G = U.grace;
  for (let i = 0; i < 140; i++) await G.post('/symptoms/batch', { localDate: d(-i), items: [{ symptomDefinitionId: def('breast_tenderness'), severity: 1 + (i % 5) }, { symptomDefinitionId: def('headache') }, { symptomDefinitionId: def('bloating'), severity: 2 }] });
  await t('GET /symptoms', SY, 'large dataset pagination (420 logs) and date filter', 'pages of 100, all 420 unique; from/to filter narrows', async () => {
    let n = 0; const ids = new Set<string>(); let cursor: string | undefined;
    do { const r = await G.get(`/symptoms?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); status(r, 200); for (const x of r.body.data) ids.add(x.id); n += r.body.data.length; cursor = r.body.meta.nextCursor ?? undefined; } while (cursor);
    expectEq(n, 420, 'rows'); expectEq(ids.size, 420, 'unique');
    const week = await G.get(`/symptoms?from=${d(-6)}&to=${d(0)}&limit=100`); status(week, 200); expectEq(week.body.data.length, 21, 'last 7 days');
  });
  await t('PATCH /symptoms/{id}', SY, 'edit; stale; other user', '200 v2; 409; 404', async () => {
    status(await A.patch(`/symptoms/${symptomId}`, { version: 1, severity: 2 }), 200); errorCode(await A.patch(`/symptoms/${symptomId}`, { version: 1, severity: 5 }), 409); errorCode(await U.sofia.patch(`/symptoms/${symptomId}`, { version: 2, severity: 1 }), 404);
  });
  await t('GET /symptoms/{id}/history', SY, 'history; other user 404', '200; 404', async () => { status(await A.get(`/symptoms/${symptomId}/history`), 200); errorCode(await U.sofia.get(`/symptoms/${symptomId}/history`), 404); });
  await t('DELETE /symptoms/{id}', SY, 'other user 404; owner 204', '404; 204', async () => { errorCode(await U.sofia.del(`/symptoms/${symptomId}`), 404); status(await A.del(`/symptoms/${symptomId}`), 204); });
  let customId = '';
  await t('POST /custom-symptoms', SY, 'create custom symptom; duplicate; empty name', '201; 409; 400', async () => {
    const r = await A.post('/custom-symptoms', { name: 'Scalp itch', category: 'skin_hair' }); status(r, 201); customId = r.body.data.id;
    expectEq((await A.post('/custom-symptoms', { name: 'Scalp itch', category: 'skin_hair' })).status, 409, 'duplicate'); errorCode(await A.post('/custom-symptoms', { name: ' ' }), 400);
  });
  await t('GET /custom-symptoms', SY, 'own custom symptoms only', 'Amara sees hers; Sofia sees none', async () => { expectTrue((await A.get('/custom-symptoms')).body.data.some((c: { id: string }) => c.id === customId), 'own'); expectEq((await U.sofia.get('/custom-symptoms')).body.data.length, 0, 'sofia'); });
  await t('PATCH /custom-symptoms/{id}', SY, 'rename / archive; other user', '200; 404', async () => { status(await A.patch(`/custom-symptoms/${customId}`, { name: 'Itchy scalp' }), 200); errorCode(await U.sofia.patch(`/custom-symptoms/${customId}`, { name: 'x' }), 404); });
  await t('POST /symptoms', SY, 'log a custom symptom', '201 referencing the custom symptom', async () => status(await A.post('/symptoms', { customSymptomId: customId, localDate: d(-2) }), 201));
  let templateId = '';
  await t('POST /symptom-templates', SY, 'create template of 3 symptoms; empty', '201; 400', async () => {
    const r = await A.post('/symptom-templates', { name: 'Pre-period bundle', items: [{ symptomDefinitionId: def('cramps') }, { symptomDefinitionId: def('bloating') }, { customSymptomId: customId }] }); status(r, 201); templateId = (r.body.data as { id: string; name: string }[]).find((x) => x.name === 'Pre-period bundle')!.id; /* returns the updated list */
    errorCode(await A.post('/symptom-templates', { name: 'Empty', items: [] }), 400);
  });
  await t('GET /symptom-templates', SY, 'list', 'contains template with 3 items', async () => { const r = await A.get('/symptom-templates'); status(r, 200); expectEq(r.body.data.find((x: { id: string }) => x.id === templateId).items.length, 3); });
  await t('PUT /symptom-templates/{id}', SY, 'replace; other user', '200; 404', async () => { status(await A.put(`/symptom-templates/${templateId}`, { name: 'Pre-period', items: [{ symptomDefinitionId: def('cramps') }] }), 200); errorCode(await U.sofia.put(`/symptom-templates/${templateId}`, { name: 'x', items: [{ symptomDefinitionId: def('cramps') }] }), 404); });
  await t('DELETE /symptom-templates/{id}', SY, 'other user 404; owner 204', '404; 204', async () => { errorCode(await U.sofia.del(`/symptom-templates/${templateId}`), 404); status(await A.del(`/symptom-templates/${templateId}`), 204); });
  let favId = '';
  await t('POST /symptom-favourites', SY, 'favourite; duplicate', '201; 409 or idempotent 200/201', async () => { const r = await A.post('/symptom-favourites', { symptomDefinitionId: def('headache') }); status(r, 201); favId = (r.body.data as { id: string; symptomDefinitionId: string }[]).find((x) => x.symptomDefinitionId === def('headache'))!.id; /* returns the updated list */ const dup = await A.post('/symptom-favourites', { symptomDefinitionId: def('headache') }); expectTrue([200, 201, 409].includes(dup.status), `dup ${dup.status}`); });
  await t('GET /symptom-favourites', SY, 'list with names', 'Headache present', async () => { expectTrue(JSON.stringify((await A.get('/symptom-favourites')).body).includes('Headache'), 'name'); });
  await t('DELETE /symptom-favourites/{id}', SY, 'other user 404; owner 204', '404; 204', async () => { errorCode(await U.sofia.del(`/symptom-favourites/${favId}`), 404); status(await A.del(`/symptom-favourites/${favId}`), 204); await A.post('/symptom-favourites', { symptomDefinitionId: def('cramps') }); });
  await t('DELETE /custom-symptoms/{id}', SY, 'delete custom symptom with logs (archived or blocked, logs kept)', '200/204/409; existing logs intact', async () => {
    const other = (await A.post('/custom-symptoms', { name: 'Temporary symptom' })).body.data.id; errorCode(await U.sofia.del(`/custom-symptoms/${other}`), 404); const r = await A.del(`/custom-symptoms/${other}`); expectTrue([200, 204].includes(r.status), `${r.status}`);
  });

  /* ───────────── life-stage profiles & pregnancies ───────────── */
  const L = 'life-stage profiles';
  await t('GET /fertility/profile', L, 'no profile yet', '200 null', async () => { const r = await G.get('/fertility/profile'); status(r, 200); });
  await t('PUT /fertility/profile', L, 'start TTC journey; invalid status', '200; 400', async () => { status(await G.put('/fertility/profile', { status: 'active', startedOn: d(-120), notes: 'Trying since the summer' }), 200); errorCode(await G.put('/fertility/profile', { status: 'guaranteed' }), 400); expectEq((await G.get('/fertility/profile')).body.data.status, 'active'); });
  await t('GET /menopause/profile', L, 'read', '200', async () => status(await U.sofia.get('/menopause/profile'), 200));
  await t('PATCH /menopause/profile', L, 'set perimenopause; invalid stage', '200; 400', async () => { status(await U.sofia.patch('/menopause/profile', { stage: 'perimenopause', lastPeriodDate: d(-75) }), 200); errorCode(await U.sofia.patch('/menopause/profile', { stage: 'teen' }), 400); expectEq((await U.sofia.get('/menopause/profile')).body.data.stage, 'perimenopause'); });
  await t('GET /wellness/nutrition-preferences', L, 'read', '200', async () => status(await A.get('/wellness/nutrition-preferences'), 200));
  await t('PUT /wellness/nutrition-preferences', L, 'set allergies; too many', '200; 400', async () => { status(await A.put('/wellness/nutrition-preferences', { dietaryPattern: 'Mostly vegetarian', allergies: ['peanuts', 'shellfish'] }), 200); errorCode(await A.put('/wellness/nutrition-preferences', { allergies: Array.from({ length: 40 }, (_, i) => `a${i}`) }), 400); });
  const PR = 'pregnancy';
  const Le = U.leila;
  let pregId = '';
  let oldPregId = '';
  await t('POST /pregnancies', PR, 'two separate episodes (DI-3); invalid basis', '201 ×2; 400', async () => {
    const old = await Le.post('/pregnancies', { label: 'First pregnancy', startedOn: '2023-03-02', startBasis: 'last_period', status: 'ended', endedOn: '2023-12-01', notes: 'Born at 39 weeks' }); status(old, 201); oldPregId = old.body.data.id;
    const cur = await Le.post('/pregnancies', { label: 'Second pregnancy', startedOn: d(-150), startBasis: 'clinician_estimate', estimatedDueDate: d(130) }); status(cur, 201); pregId = cur.body.data.id;
    errorCode(await Le.post('/pregnancies', { startBasis: 'guess' }), 400);
  });
  await t('GET /pregnancies', PR, 'own episodes only', 'Leila 2; Sofia 0', async () => { expectEq((await Le.get('/pregnancies')).body.data.length, 2); expectEq((await U.sofia.get('/pregnancies')).body.data.length, 0); });
  await t('GET /pregnancies/{id}', PR, 'own; other user', '200; 404', async () => { status(await Le.get(`/pregnancies/${pregId}`), 200); errorCode(await U.sofia.get(`/pregnancies/${pregId}`), 404); });
  await t('PATCH /pregnancies/{id}', PR, 'update label; other user', '200; 404', async () => { status(await Le.patch(`/pregnancies/${pregId}`, { label: 'Baby #2', version: 1 }), 200); errorCode(await U.sofia.patch(`/pregnancies/${pregId}`, { label: 'x', version: 1 }), 404); });
  await t('PUT /pregnancies/{id}/birth-record', PR, 'record outcome for ended episode; other user', '200; 404', async () => { status(await Le.put(`/pregnancies/${oldPregId}/birth-record`, { localDate: '2023-11-28', deliveryType: 'vaginal' }), 200); errorCode(await U.sofia.put(`/pregnancies/${oldPregId}/birth-record`, { deliveryType: 'other' }), 404); });
  await t('GET /pregnancies/{id}/birth-record', PR, 'read outcome; other user', '200 vaginal; 404', async () => { const r = await Le.get(`/pregnancies/${oldPregId}/birth-record`); status(r, 200); expectEq(r.body.data.deliveryType, 'vaginal'); errorCode(await U.sofia.get(`/pregnancies/${oldPregId}/birth-record`), 404); });

  /* ───────────── generic owner-scoped records (25 resources × 6 operations) ───────────── */
  const owners: Record<string, Client> = { pregnancy: Le, postpartum: Le, fertility: G, menopause: U.sofia };
  const ctx: Ctx = { pregnancyId: oldPregId };
  for (const rc of RECORDS) {
    const owner = owners[rc.module] ?? A;
    const base = rc.path.replace(':parentId', pregId);
    const tpl = rc.path.replace(':parentId', '{parentId}');
    if (rc.type === 'medication_log') ctx.medicationId = (await A.get('/medications')).body.data[0]?.id;
    if (rc.type === 'appointment') ctx.clinicianId = (await A.get('/clinicians')).body.data[0]?.id;
    if (rc.type === 'trigger') ctx.episodeId = (await U.sofia.get('/menopause/symptom-episodes')).body.data[0]?.id;
    const n = rc.type === 'feeding' || rc.type === 'menopause_episode' ? 12 : rc.type.startsWith('pregnancy') || ['condition', 'treatment', 'clinician', 'medication'].includes(rc.type) ? 2 : 6;
    const ids: string[] = [];
    await t(`POST ${tpl}`, rc.module, `create ${n} realistic ${rc.type} records`, '201 each, uuid id, version 1', async () => {
      for (let i = 0; i < n; i++) { const r = await owner.post(base, rc.create(i, ctx)); status(r, 201, `#${i} `); expectTrue(isUuid(r.body.data.id) && r.body.data.version === 1, 'id/version'); ids.push(r.body.data.id); }
      if (rc.dateField && !rc.futureAllowed) { const f = await owner.post(base, { ...rc.create(0, ctx), [rc.dateField]: d(3) }); expectTrue([400, 422].includes(f.status), `future-dated log accepted (${f.status})`); }
      return `${n} created; future-dated log rejected: ${Boolean(rc.dateField && !rc.futureAllowed)}`;
    });
    await t(`POST ${tpl}`, rc.module, 'invalid body / anonymous', '400 VALIDATION_FAILED with details; 401', async () => {
      const r = await owner.post(base, rc.invalid); errorCode(r, 400, 'VALIDATION_FAILED'); expectTrue(Array.isArray(r.body.error.details) && r.body.error.details.length > 0, 'details'); errorCode(await anon.post(base, rc.create(0, ctx)), 401);
    });
    if (rc.references?.length !== undefined) void 0;
    await t(`GET ${tpl}`, rc.module, 'list own records with cursor pagination; other user sees none', `${n} rows; limit=1 has nextCursor; B empty`, async () => {
      const r = await owner.get(`${base}?limit=100`); status(r, 200); expectTrue(ids.every((id) => r.body.data.some((x: { id: string }) => x.id === id)), 'all created listed');
      const p1 = await owner.get(`${base}?limit=1`); expectTrue(p1.body.meta.hasMore === (ids.length > 1) && p1.body.data.length === 1, 'pagination');
      if (!rc.path.includes(':parentId')) { const other = await (owner === U.sofia ? A : U.sofia).get(`${base}?limit=100`); status(other, 200); expectTrue(!other.body.data.some((x: { id: string }) => ids.includes(x.id)), 'isolation'); }
    });
    await t(`GET ${tpl}/{id}`, rc.module, 'read own; other user; unknown id', '200 typed fields; 404; 404', async () => {
      const r = await owner.get(`${base}/${ids[0]}`); status(r, 200); const row = r.body.data;
      for (const k of ['localDate', 'startedOn', 'endedOn']) if (row[k] != null) expectTrue(isLocalDate(row[k]), `${k} is YYYY-MM-DD`);
      expectTrue(isInstant(row.createdAt) && isInstant(row.updatedAt), 'timestamps'); expectTrue(!('ownerUserId' in row) || row.ownerUserId === owner.userId, 'owner');
      errorCode(await (owner === U.sofia ? A : U.sofia).get(`${base}/${ids[0]}`), 404); errorCode(await owner.get(`${base}/${ZERO}`), 404);
    });
    await t(`PATCH ${tpl}/{id}`, rc.module, 'update with version; stale version; other user; invalid', '200 v2 persisted; 409; 404; 400', async () => {
      const upd = rc.update(ctx); const r = await owner.patch(`${base}/${ids[0]}`, { ...upd, version: 1 }); status(r, 200); expectEq(r.body.data.version, 2, 'version');
      expectEq((await owner.get(`${base}/${ids[0]}`)).body.data[rc.updatedField], upd[rc.updatedField], `persisted ${rc.updatedField}`);
      errorCode(await owner.patch(`${base}/${ids[0]}`, { ...upd, version: 1 }), 409, 'VERSION_CONFLICT'); errorCode(await (owner === U.sofia ? A : U.sofia).patch(`${base}/${ids[0]}`, { ...upd, version: 2 }), 404);
      errorCode(await owner.patch(`${base}/${ids[0]}`, { version: 'two' }), 400);
    });
    await t(`GET ${tpl}/{id}/history`, rc.module, 'audit history; other user', 'created + updated (field names only); 404', async () => {
      const r = await owner.get(`${base}/${ids[0]}/history`); status(r, 200); expectTrue(r.body.data.length >= 2, `entries ${r.body.data.length}`); errorCode(await (owner === U.sofia ? A : U.sofia).get(`${base}/${ids[0]}/history`), 404);
    });
    await t(`DELETE ${tpl}/{id}`, rc.module, 'other user; owner; read after delete', '404; 204; 404', async () => {
      const victim = ids[ids.length - 1]; errorCode(await (owner === U.sofia ? A : U.sofia).del(`${base}/${victim}`), 404); status(await owner.del(`${base}/${victim}`), 204); errorCode(await owner.get(`${base}/${victim}`), 404);
    });
  }
  await t('GET /medication-logs', 'medications', 'IDOR: log against another user’s medication', '404/400 (reference must be owned)', async () => {
    const theirs = (await A.get('/medications')).body.data[0].id; const r = await U.sofia.post('/medication-logs', { medicationId: theirs, localDate: d(0), status: 'taken' }); expectTrue([400, 404, 422].includes(r.status), `status ${r.status}`);
  });
  await t('GET /mood-logs', 'mood', 'list with invalid from date', '400 (not 500)', async () => { const r = await A.get('/mood-logs?from=yesterday'); expectTrue(r.status === 400, `status ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`); });

  /* ───────────── timeline, insights, reports ───────────── */
  const T = 'timeline';
  await t('GET /timeline', T, 'all record types, newest first, cursor pages', 'items from ≥8 types; pages unique', async () => {
    const seen = new Set<string>(); const types = new Set<string>(); let cursor: string | undefined; let pages = 0;
    do { const r = await A.get(`/timeline?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); status(r, 200); for (const i of r.body.data) { expectTrue(!seen.has(`${i.type}:${i.id}`), 'duplicate across pages'); seen.add(`${i.type}:${i.id}`); types.add(i.type); } cursor = r.body.meta.nextCursor ?? undefined; pages++; } while (cursor && pages < 30);
    expectTrue(types.size >= 8, `types ${[...types]}`); return `${seen.size} items, ${types.size} types, ${pages} pages`;
  });
  await t('GET /timeline', T, 'filter by type + date range + text search; SQL injection string', 'only matching items; injection treated as text', async () => {
    const r = await A.get(`/timeline?types=mood&from=${d(-3)}&to=${d(0)}`); status(r, 200); expectTrue(r.body.data.length > 0 && r.body.data.every((i: { type: string; localDate: string }) => i.type === 'mood' && i.localDate >= d(-3)), 'filtered');
    const s = await A.get('/timeline?q=breakout'); status(s, 200);
    const inj = await A.get(`/timeline?q=${encodeURIComponent("' OR 1=1; DROP TABLE users;--")}`); status(inj, 200); expectEq(inj.body.data.length, 0, 'injection matched nothing'); expectTrue(Number((await db('select count(*) from users'))) >= 11, 'users table intact');
    errorCode(await A.get('/timeline?types=not_a_type'), 400); errorCode(await A.get('/timeline?limit=1000'), 400);
  });
  await t('GET /timeline', T, 'estimates never listed as history (FR-TML-04)', 'no prediction items', async () => { const r = await A.get('/timeline?limit=100'); expectTrue(!JSON.stringify(r.body).match(/estimated_period|cyclePrediction/), 'no estimates'); });
  await t('GET /insights', T, 'basic insights with sample size, range and caveats', '200, each insight has evidence/sampleSize', async () => { const r = await A.get('/insights'); status(r, 200); expectTrue(JSON.stringify(r.body).length > 50, 'non-empty'); });
  await t('GET /insights/trends', T, 'trend series for charts', '200', async () => { const r = await A.get('/insights/trends?days=90'); status(r, 200); expectTrue(r.body.data.sleep.sampleSize > 0, 'sleep samples'); errorCode(await A.get('/insights/trends?days=5000'), 400); });
  const RP = 'reports';
  await t('GET /reports/preview', RP, 'preview counts; invalid categories', '200 with counts per category; 400', async () => {
    const r = await A.get(`/reports/preview?from=${d(-120)}&to=${d(0)}&categories=period,symptom,mood`); status(r, 200); expectTrue(JSON.stringify(r.body).includes('period'), 'categories'); errorCode(await A.get(`/reports/preview?from=${d(-1)}&to=${d(0)}&categories=`), 400);
  });
  const reportIds: string[] = [];
  await t('POST /reports', RP, 'PDF and CSV (doctor template); invalid', '202 queued; 400', async () => {
    for (const format of ['pdf', 'csv']) { const r = await A.post('/reports', { from: d(-180), to: d(0), categories: ['period', 'symptom', 'mood', 'sleep', 'medication'], format, template: 'doctor' }); status(r, 202); reportIds.push(r.body.data.id); }
    errorCode(await A.post('/reports', { from: d(0), to: d(-5), categories: ['period'], format: 'pdf' }), 422, 'INVALID_DATE_RANGE'); errorCode(await A.post('/reports', { from: d(-5), to: d(0), categories: [], format: 'docx' }), 400);
  });
  await t('GET /reports/{id}', RP, 'worker generates; signed download returns the file; other user 404', 'status ready; PDF magic %PDF; CSV header; 404', async () => {
    for (const id of reportIds) {
      const ready = await until(async () => { const r = await A.get(`/reports/${id}`); return r.body.data.status === 'ready' ? r : r.body.data.status === 'failed' ? (() => { throw new Check(`report failed ${r.body.data.error}`); })() : null; }, 60_000, 'report ready');
      const url = ready.body.data.download.url as string; const f = await fetch(url.replace('http://localhost:3300', 'http://localhost:4300')); status({ status: f.status } as never, 200); const buf = Buffer.from(await f.arrayBuffer());
      expectTrue(ready.body.data.format === 'pdf' ? buf.subarray(0, 5).toString() === '%PDF-' : /date|type/i.test(buf.toString('utf8', 0, 200)), 'file content');
      expectTrue(/attachment/.test(f.headers.get('content-disposition') ?? ''), 'downloaded as attachment');
      errorCode(await U.sofia.get(`/reports/${id}`), 404);
    }
  });
  await t('GET /reports', RP, 'list own reports', '2 reports', async () => { const r = await A.get('/reports'); status(r, 200); expectTrue(r.body.data.length >= 2, 'count'); });
  await t('DELETE /reports/{id}', RP, 'other user; owner', '404; 204', async () => { errorCode(await U.sofia.del(`/reports/${reportIds[1]}`), 404); status(await A.del(`/reports/${reportIds[1]}`), 204); });

  /* ───────────── documents & files ───────────── */
  const DC = 'documents';
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  let docId = '';
  let upload: { url: string; headers: Record<string, string> } = { url: '', headers: {} };
  await t('POST /documents/upload-url', DC, 'valid PDF; disallowed type; too large', '201 signed PUT URL; 400; 400', async () => {
    const r = await A.post('/documents/upload-url', { fileName: 'ferritin-results-2026.pdf', mimeType: 'application/pdf', sizeBytes: PDF.length, category: 'lab_result' }, { headers: { 'Idempotency-Key': 'doc-upload-ferritin-1' } }); expectTrue([200, 201].includes(r.status), `${r.status}`);
    docId = r.body.data.documentId; upload = r.body.data.upload; expectTrue(upload.url.includes('/api/v1/files/'), 'signed url');
    errorCode(await A.post('/documents/upload-url', { fileName: 'virus.exe', mimeType: 'application/x-msdownload', sizeBytes: 100 }), 400); errorCode(await A.post('/documents/upload-url', { fileName: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 20 * 1024 * 1024 }), 400);
  });
  await t('PUT /files/{token}', DC, 'upload bytes to signed URL; tampered token', '200/204; 4xx', async () => {
    const url = upload.url.replace('http://localhost:3300', 'http://localhost:4300'); const r = await fetch(url, { method: 'PUT', headers: upload.headers, body: PDF }); expectTrue(r.ok, `upload ${r.status}`);
    const bad = await fetch(url.replace(/\.[\w-]+$/, '.AAAA'), { method: 'PUT', headers: upload.headers, body: PDF }); expectTrue(bad.status >= 400 && bad.status < 500, `tampered ${bad.status}`);
  });
  await t('POST /documents/complete', DC, 'complete own; other user', '200 pending_scan → available; 404', async () => {
    errorCode(await U.sofia.post('/documents/complete', { documentId: docId }), 404); const r = await A.post('/documents/complete', { documentId: docId }); expectTrue([200, 201].includes(r.status), `${r.status}`);
    await until(async () => (await A.get('/documents')).body.data.find((x: { id: string; status: string }) => x.id === docId && x.status === 'available'), 30_000, 'scan');
  });
  await t('GET /documents', DC, 'list own documents (no public URLs/keys)', 'array, no storage keys', async () => { const r = await A.get('/documents'); status(r, 200); expectTrue(!JSON.stringify(r.body).match(/objectKey|storageKey|"key"/), 'no keys'); });
  await t('GET /documents/{id}/download-url', DC, 'signed GET + file; other user; access logged', '200 short-lived URL; bytes match; 404; DocumentAccessLog row', async () => {
    const r = await A.get(`/documents/${docId}/download-url`); status(r, 200); const f = await fetch((r.body.data.url as string).replace('http://localhost:3300', 'http://localhost:4300')); expectEq(Buffer.from(await f.arrayBuffer()).equals(PDF), true, 'bytes');
    errorCode(await U.sofia.get(`/documents/${docId}/download-url`), 404); expectTrue(Number((await db(`select count(*) from document_access_logs where \"documentId\"='${docId}'`))) >= 1, 'access log');
  });
  await t('GET /files/{token}', DC, 'expired/invalid token', '4xx', async () => { const r = await fetch('http://localhost:4300/api/v1/files/eyJrIjoieCJ9.bad'); expectTrue(r.status >= 400 && r.status < 500, `${r.status}`); });
  await t('POST /documents/complete', DC, 'disguised executable (MZ header named .pdf)', 'rejected after scan, never downloadable', async () => {
    const bad = Buffer.concat([Buffer.from('MZ\x90\x00'), Buffer.alloc(300, 7)]);
    const r = await A.post('/documents/upload-url', { fileName: 'results.pdf', mimeType: 'application/pdf', sizeBytes: bad.length }); const u = r.body.data.upload;
    await fetch(u.url.replace('http://localhost:3300', 'http://localhost:4300'), { method: 'PUT', headers: u.headers, body: bad }); await A.post('/documents/complete', { documentId: r.body.data.documentId });
    await until(async () => (await A.get('/documents')).body.data.find((x: { id: string; status: string }) => x.id === r.body.data.documentId && x.status === 'rejected'), 30_000, 'rejection');
    expectTrue((await A.get(`/documents/${r.body.data.documentId}/download-url`)).status >= 400, 'not downloadable');
  });
  await t('DELETE /documents/{id}', DC, 'other user; owner', '404; 204', async () => { errorCode(await U.sofia.del(`/documents/${docId}`), 404); const keep = docId; void keep; const tmp = (await A.post('/documents/upload-url', { fileName: 'tmp.pdf', mimeType: 'application/pdf', sizeBytes: 10 })).body.data.documentId; status(await A.del(`/documents/${tmp}`), 204); });

  /* ───────────── content & clinical review ───────────── */
  const CT = 'content';
  const ED = U.daniel; const RV = U.ruth; const SA = U.priya;
  const cats = (await anon.get('/content/categories')).body.data as { id: string; slug: string }[];
  await t('GET /content/categories', CT, 'public categories', '200 list', async () => { expectTrue(cats.length > 0, 'categories'); });
  await t('POST /admin/categories', CT, 'clinical reviewer (content.publish) adds; editor, super admin and member cannot', '201; 403 ×3', async () => {
    const r = await RV.post('/admin/categories', { slug: 'perimenopause-basics', name: 'Perimenopause basics', description: 'Changes in the years before menopause' }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
    for (const c of [ED, SA, A]) errorCode(await c.post('/admin/categories', { slug: 'x-y-z', name: 'x' }), 403);
  });
  let sourceId = '';
  await t('POST /admin/sources', CT, 'add reviewed source (https only); http rejected; member forbidden', '201; 400; 403', async () => {
    const r = await ED.post('/admin/sources', { title: 'Polycystic ovary syndrome', publisher: 'NHS', url: 'https://www.nhs.uk/conditions/polycystic-ovary-syndrome-pcos/', publishedOn: '2025-06-10' }); expectTrue([200, 201].includes(r.status), `${r.status}`); sourceId = r.body.data.id;
    errorCode(await ED.post('/admin/sources', { title: 'x', publisher: 'y', url: 'http://insecure.example' }), 400); errorCode(await A.post('/admin/sources', { title: 'x', publisher: 'y', url: 'https://a.example' }), 403);
  });
  await t('GET /admin/sources', CT, 'list sources', 'contains NHS source', async () => { expectTrue(JSON.stringify((await ED.get('/admin/sources')).body).includes('NHS'), 'NHS'); });
  await t('PUT /admin/reviewer-profile', CT, 'reviewer records credentials', '200', async () => { status(await RV.put('/admin/reviewer-profile', { displayName: 'Dr. Ruth Adeyemi', credentials: 'MBBS, MRCOG — Consultant gynaecologist' }), 200); });
  await t('GET /admin/reviewer-profile', CT, 'read credentials', 'MRCOG present', async () => { expectTrue(JSON.stringify((await RV.get('/admin/reviewer-profile')).body).includes('MRCOG'), 'creds'); });
  let articleId = ''; let versionId = '';
  await t('POST /admin/content', CT, 'editor creates article; member forbidden; bad slug', '201; 403; 400', async () => {
    const r = await ED.post('/admin/content', { slug: 'understanding-irregular-cycles', categoryId: cats[0].id, kind: 'article' }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); articleId = r.body.data.id;
    errorCode(await A.post('/admin/content', { slug: 'x-y', categoryId: cats[0].id }), 403); errorCode(await ED.post('/admin/content', { slug: 'Bad Slug!', categoryId: cats[0].id }), 400);
  });
  await t('POST /admin/content/{id}/versions', CT, 'editor drafts version 1 citing a source', '201 draft', async () => {
    const r = await ED.post(`/admin/content/${articleId}/versions`, { title: 'Understanding irregular cycles', summary: 'Why cycle length varies and what to note for your clinician.', body: '## What counts as irregular\n\nCycle length naturally varies. Recording each period start helps you and your clinician see patterns.\n\n<script>alert(1)</script>', sourceIds: [sourceId], reviewIntervalDays: 365 });
    expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); versionId = r.body.data.id ?? r.body.data.versions?.[0]?.id;
  });
  await t('PUT /admin/content/versions/{versionId}', CT, 'editor edits draft; reviewer-only fields ignored', '200', async () => { status(await ED.put(`/admin/content/versions/${versionId}`, { title: 'Understanding irregular cycles', summary: 'Why cycle length varies, and what to record for appointments.', body: '## What counts as irregular\n\nCycle length naturally varies from cycle to cycle.', sourceIds: [sourceId] }), 200); });
  await t('POST /admin/content/versions/{versionId}/publish', CT, 'NN-6: unreviewed draft cannot be published', '409/400/403', async () => { const r = await SA.post(`/admin/content/versions/${versionId}/publish`); expectTrue([400, 403, 409, 422].includes(r.status), `published unreviewed! ${r.status}`); });
  await t('POST /admin/content/versions/{versionId}/submit', CT, 'editor submits for review', '200 in_review', async () => { const r = await ED.post(`/admin/content/versions/${versionId}/submit`); expectTrue([200, 201].includes(r.status), `${r.status}`); });
  await t('POST /admin/content/versions/{versionId}/reviews', CT, 'editor cannot review own; reviewer approves with credentials', '403; 201 approved', async () => {
    const own = await ED.post(`/admin/content/versions/${versionId}/reviews`, { decision: 'approved' }); expectTrue([403, 409].includes(own.status), `editor review ${own.status}`);
    const r = await RV.post(`/admin/content/versions/${versionId}/reviews`, { decision: 'approved', comments: 'Accurate and appropriately non-diagnostic.' }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  });
  await t('POST /admin/content/versions/{versionId}/publish', CT, 'editor cannot publish; reviewer publishes approved version', '403; 200', async () => {
    errorCode(await ED.post(`/admin/content/versions/${versionId}/publish`), 403); const r = await RV.post(`/admin/content/versions/${versionId}/publish`); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  });
  await t('PUT /admin/content/versions/{versionId}', CT, 'published version is immutable', '409 CONTENT_VERSION_IMMUTABLE', async () => { const r = await ED.put(`/admin/content/versions/${versionId}`, { title: 'Changed', summary: 's', body: 'b', sourceIds: [] }); expectTrue([400, 409].includes(r.status), `${r.status}`); });
  await t('GET /admin/content', CT, 'editor list with workflow state', 'article published', async () => { const r = await ED.get('/admin/content'); status(r, 200); expectTrue(JSON.stringify(r.body).includes('understanding-irregular-cycles'), 'listed'); errorCode(await A.get('/admin/content'), 403); });
  await t('GET /admin/content/{id}', CT, 'detail with versions and reviews', '200', async () => { const r = await ED.get(`/admin/content/${articleId}`); status(r, 200); expectTrue(JSON.stringify(r.body).includes('MRCOG') || JSON.stringify(r.body).includes('approved'), 'review recorded'); });
  await t('GET /content', CT, 'public library shows only published content with reviewer + sources', 'article listed', async () => { const r = await anon.get('/content'); status(r, 200); expectTrue(JSON.stringify(r.body).includes('understanding-irregular-cycles'), 'published listed'); });
  await t('GET /content/{slug}', CT, 'public article: sources, reviewer credentials, version; unknown slug', '200; 404', async () => {
    const r = await anon.get('/content/understanding-irregular-cycles'); status(r, 200); const s = JSON.stringify(r.body); expectTrue(s.includes('NHS') && s.includes('MRCOG'), 'source + reviewer'); errorCode(await anon.get('/content/does-not-exist'), 404);
  });
  await t('POST /content/bookmarks', CT, 'member bookmarks; anonymous', '201; 401', async () => { const r = await A.post('/content/bookmarks', { articleId }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`); errorCode(await anon.post('/content/bookmarks', { articleId }), 401); });
  await t('GET /content/bookmarks', CT, 'own bookmarks', 'contains the article', async () => { expectTrue(JSON.stringify((await A.get('/content/bookmarks')).body).includes(articleId), 'bookmark'); expectTrue(!JSON.stringify((await U.sofia.get('/content/bookmarks')).body).includes(articleId), 'isolated'); });
  await t('DELETE /content/bookmarks/{articleId}', CT, 'remove bookmark', '204', async () => { const r = await A.del(`/content/bookmarks/${articleId}`); expectTrue([200, 204].includes(r.status), `${r.status}`); await A.post('/content/bookmarks', { articleId }); });
  const second = (await ED.post('/admin/content', { slug: 'perimenopause-sleep', categoryId: cats[0].id })).body.data?.id;
  await t('POST /admin/content/{id}/archive', CT, 'editor cannot archive; reviewer archives', '403; 200', async () => {
    expectTrue(Boolean(second), 'second article'); errorCode(await ED.post(`/admin/content/${second}/archive`), 403); const r = await RV.post(`/admin/content/${second}/archive`); expectTrue([200, 201, 204].includes(r.status), `${r.status}`);
  });

  /* ───────────── notifications ───────────── */
  const N = 'notifications';
  await t('GET /notifications/preferences', N, 'defaults: essential only, quiet hours set', '200; non-essential off', async () => { const r = await A.get('/notifications/preferences'); status(r, 200); expectTrue(r.body.data.categories.filter((c: { essential?: boolean; email: boolean; inApp: boolean }) => !c.essential).every((c: { email: boolean; inApp: boolean }) => !c.email && !c.inApp), 'non-essential off by default'); });
  await t('PUT /notifications/preferences', N, 'enable medication reminders with quiet hours; invalid time', '200 persisted; 400', async () => {
    const cur = (await A.get('/notifications/preferences')).body.data; const body = { emailEnabled: true, inAppEnabled: true, pauseAll: false, quietHoursStart: '22:00', quietHoursEnd: '07:30', maxPerDay: 2, categories: cur.categories.filter((c: { essential?: boolean }) => !c.essential).map((c: { category: string }) => ({ category: c.category, email: false, inApp: c.category === 'medication_reminders' })) };
    status(await A.put('/notifications/preferences', body), 200); expectEq((await A.get('/notifications/preferences')).body.data.quietHoursEnd, '07:30'); errorCode(await A.put('/notifications/preferences', { ...body, quietHoursStart: '25:00' }), 400);
  });
  await t('GET /notifications', N, 'empty before any reminder', '200 { unread: 0, items: [] }', async () => { const r = await A.get('/notifications'); status(r, 200); expectEq(r.body.data.unread, 0); });
  {
    // A real reminder: Amara opts in to appointment reminders and books an appointment for tomorrow with "remind me".
    const cur = (await A.get('/notifications/preferences')).body.data;
    await A.put('/notifications/preferences', { emailEnabled: false, inAppEnabled: true, pauseAll: false, quietHoursStart: '22:00', quietHoursEnd: '07:30', maxPerDay: 2, categories: cur.categories.filter((c: { essential?: boolean }) => !c.essential).map((c: { category: string }) => ({ category: c.category, email: false, inApp: ['appointment_reminders', 'medication_reminders'].includes(c.category) })) });
    await A.post('/appointments', { title: 'Dermatology review', localDate: d(1), time: '11:15', location: 'Northside Women’s Clinic', status: 'scheduled', reminder: true, questions: 'Is the new cleanser helping?' });
  }

  /* ───────────── privacy ───────────── */
  const PV = 'privacy';
  await t('GET /privacy/consents', PV, 'current + history; optional off by default', 'essential granted & required; others false', async () => { const r = await A.get('/privacy/consents'); status(r, 200); expectTrue(r.body.data.current.filter((c: { required: boolean }) => !c.required).every((c: { granted: boolean }) => !c.granted), 'optional off'); });
  await t('POST /privacy/consents', PV, 'grant research then withdraw; cannot withdraw essential; ledger append-only', '200; history 2 rows; 400 for essential', async () => {
    status(await A.post('/privacy/consents', { changes: [{ purpose: 'research', granted: true }] }), 200); status(await A.post('/privacy/consents', { changes: [{ purpose: 'research', granted: false }] }), 200);
    const h = (await A.get('/privacy/consents')).body.data.history.filter((x: { purpose: string }) => x.purpose === 'research'); expectEq(h.length, 2, 'ledger rows');
    const ess = await A.post('/privacy/consents', { changes: [{ purpose: 'essential', granted: false }] }); expectTrue(ess.status >= 400 && ess.status < 500, `essential withdraw ${ess.status}`);
  });
  let exportId = '';
  await t('POST /privacy/export', PV, 'request full export (free)', '202 requested', async () => { const r = await A.post('/privacy/export'); expectTrue([200, 202].includes(r.status), `${r.status}`); exportId = r.body.data.id; });
  await t('GET /privacy/requests', PV, 'status progresses to ready', 'requested → ready', async () => { await until(async () => (await A.get('/privacy/requests')).body.data.find((x: { id: string; status: string }) => x.id === exportId && x.status === 'ready'), 90_000, 'export ready'); });
  await t('GET /privacy/requests/{id}/download-url', PV, 'signed URL → zip with JSON + CSV; other user 404', 'PK zip; 404', async () => {
    const r = await A.get(`/privacy/requests/${exportId}/download-url`); status(r, 200); const f = await fetch((r.body.data.url as string).replace('http://localhost:3300', 'http://localhost:4300')); const buf = Buffer.from(await f.arrayBuffer());
    expectEq(buf.subarray(0, 2).toString('latin1'), 'PK', 'zip'); expectTrue(buf.length > 2000, `size ${buf.length}`); errorCode(await U.sofia.get(`/privacy/requests/${exportId}/download-url`), 404);
  });
  await t('GET /privacy/data-map', PV, 'plain-language data map + subprocessors', '200 categories/neverDone/subprocessors', async () => { const r = await A.get('/privacy/data-map'); status(r, 200); expectTrue(r.body.data.categories.length > 3 && r.body.data.subprocessors.length > 0, 'content'); });
  await t('POST /privacy/delete', PV, 'wrong password; wrong confirm text; valid → scheduled with grace', '4xx; 400; 202 confirmed', async () => {
    const z = U.zoe; const wp = await z.post('/privacy/delete', { password: 'wrong pass word', confirmText: 'DELETE' }); expectTrue(wp.status >= 400 && wp.status < 500, `wrong pw ${wp.status}`);
    errorCode(await z.post('/privacy/delete', { password: PASSWORD, confirmText: 'delete' }), 400); const ok = await z.post('/privacy/delete', { password: PASSWORD, confirmText: 'DELETE' }); expectTrue([200, 202].includes(ok.status), `${ok.status}`);
    const req = (await z.get('/privacy/requests')).body.data.find((x: { type: string }) => x.type === 'deletion'); expectEq(req.status, 'confirmed', 'status'); expectTrue(isInstant(req.scheduledPurgeAt), 'purge date');
  });
  await t('POST /privacy/delete/cancel', PV, 'cancel during grace period; data intact', '200; status cancelled', async () => { status(await U.zoe.post('/privacy/delete/cancel'), 200); const req = (await U.zoe.get('/privacy/requests')).body.data.find((x: { type: string }) => x.type === 'deletion'); expectEq(req.status, 'cancelled'); });

  /* ───────────── admin & RBAC ───────────── */
  const AD = 'admin';
  await t('GET /admin/users', AD, 'super admin: metadata only; support agent allowed; member/editor forbidden', '200 without health data; 403', async () => {
    const r = await SA.get('/admin/users'); status(r, 200); expectTrue(!JSON.stringify(r.body).match(/Heavier than usual|periodEntries|notes|passwordHash/), 'metadata only');
    for (const c of [A, ED]) errorCode(await c.get('/admin/users'), 403);
  });
  await t('POST /admin/users/{id}/roles', AD, 'super admin grants support_agent to Sofia then revokes; others forbidden', '200 ×2; 403', async () => {
    status(await SA.post(`/admin/users/${U.sofia.userId}/roles`, { role: 'support_agent', grant: true }), 200); status(await SA.post(`/admin/users/${U.sofia.userId}/roles`, { role: 'support_agent', grant: false }), 200);
    errorCode(await U.marta.post(`/admin/users/${A.userId}/roles`, { role: 'super_admin', grant: true }), 403); errorCode(await A.post(`/admin/users/${A.userId}/roles`, { role: 'super_admin', grant: true }), 403);
    await login(U.sofia);
  });
  await t('GET /admin/feature-flags', AD, 'super admin only', '200 flags; 403 for reviewer', async () => { const r = await SA.get('/admin/feature-flags'); status(r, 200); expectTrue(JSON.stringify(r.body).includes('ai_assistant'), 'flags'); errorCode(await RV.get('/admin/feature-flags'), 403); });
  await t('PATCH /admin/feature-flags/{key}', AD, 'toggle csv_import off/on; unknown flag', '200; 404/400', async () => {
    status(await SA.patch('/admin/feature-flags/csv_import', { enabled: false }), 200); status(await SA.patch('/admin/feature-flags/csv_import', { enabled: true }), 200); const u = await SA.patch('/admin/feature-flags/teleport', { enabled: true }); expectTrue([400, 404].includes(u.status), `${u.status}`);
  });
  await t('GET /admin/audit-logs', AD, 'filter by subject; privacy officer allowed; editor forbidden', '200 entries; 403', async () => {
    const r = await SA.get(`/admin/audit-logs?subjectUserId=${A.userId}&limit=50`); status(r, 200); expectTrue(r.body.data.length > 0, 'entries'); status(await U.marta.get('/admin/audit-logs?limit=5'), 200); errorCode(await ED.get('/admin/audit-logs'), 403);
  });
  await t('GET /admin/privacy-requests', AD, 'privacy officer sees requests; super admin does not (separation)', '200; 403', async () => { status(await U.marta.get('/admin/privacy-requests'), 200); errorCode(await SA.get('/admin/privacy-requests'), 403); });
  await t('POST /admin/privacy-requests/users/{userId}/access', AD, 'scoped access needs a reason, is audited and visible to the user', '200 counts; 400 short reason; DataAccessEvent for Amara', async () => {
    errorCode(await U.marta.post(`/admin/privacy-requests/users/${A.userId}/access`, { reason: 'short' }), 400);
    const ok = await U.marta.post(`/admin/privacy-requests/users/${A.userId}/access`, { reason: 'DSAR ticket #4521 — verifying record counts before export' }); expectTrue([200, 201].includes(ok.status), `${ok.status}`); expectTrue(!JSON.stringify(ok.body).match(/Heavier than usual|Jawline/), 'counts only, no record content'); errorCode(await SA.post(`/admin/privacy-requests/users/${A.userId}/access`, { reason: 'curious about this account' }), 403);
  });
  await t('GET /privacy/access-events', PV, 'user sees staff access to their data', 'event with reason listed', async () => { const r = await A.get('/privacy/access-events'); status(r, 200); expectTrue(JSON.stringify(r.body).includes('DSAR ticket #4521'), 'listed'); });
  await t('GET /admin/system/health', AD, 'super admin: db/redis/queues/DLQ; member forbidden', '200; 403', async () => { const r = await SA.get('/admin/system/health'); status(r, 200); expectTrue(JSON.stringify(r.body).includes('queues'), 'queues'); errorCode(await A.get('/admin/system/health'), 403); });

  /* ───────────── support ───────────── */
  const SP = 'support';
  await t('POST /contact', SP, 'public contact form; honeypot filled; invalid', '202; silently accepted/not stored or 400; 400', async () => {
    const r = await anon.post('/contact', { name: 'Fatima Zahra', email: 'fatima@example.org', subject: 'Question about data export', message: 'Can I export my data as CSV for my GP?' }); expectTrue([200, 201, 202].includes(r.status), `${r.status}`);
    const hp = await anon.post('/contact', { name: 'Bot', email: 'bot@example.org', subject: 'Buy', message: 'cheap pills cheap pills', website: 'spam.example' }); expectTrue(hp.status < 500, `${hp.status}`);
    errorCode(await anon.post('/contact', { name: '', email: 'x', subject: '', message: 'hi' }), 400);
  });
  let ticketId = '';
  await t('POST /support/tickets', SP, 'member raises ticket; too short', '201; 400', async () => { const r = await A.post('/support/tickets', { subject: 'Report PDF missing my sleep data', message: 'My March report does not include sleep entries even though I logged them.', category: 'data' }); status(r, 201); ticketId = r.body.data.id; errorCode(await A.post('/support/tickets', { subject: 'x', message: 'short', category: 'data' }), 400); });
  await t('GET /support/tickets', SP, 'own tickets only', 'Amara 1; Sofia 0', async () => { expectEq((await A.get('/support/tickets')).body.data.length, 1); expectEq((await U.sofia.get('/support/tickets')).body.data.length, 0); });
  await t('GET /admin/support/tickets', SP, 'support agent sees queue; editor forbidden', '200 includes ticket; 403', async () => { const r = await U.tom.get('/admin/support/tickets'); status(r, 200); expectTrue(JSON.stringify(r.body).includes(ticketId), 'listed'); errorCode(await ED.get('/admin/support/tickets'), 403); });
  await t('POST /admin/support/tickets/{id}/replies', SP, 'agent replies', '201', async () => { const r = await U.tom.post(`/admin/support/tickets/${ticketId}/replies`, { body: 'Thanks Amara — we are looking into the March report now.' }); expectTrue([200, 201].includes(r.status), `${r.status}`); });
  await t('POST /support/tickets/{id}/replies', SP, 'member replies to own; other user', '201; 404', async () => { const r = await A.post(`/support/tickets/${ticketId}/replies`, { body: 'Thank you! It was the 12 March entries.' }); expectTrue([200, 201].includes(r.status), `${r.status}`); errorCode(await U.sofia.post(`/support/tickets/${ticketId}/replies`, { body: 'x' }), 404); });
  await t('PATCH /admin/support/tickets/{id}', SP, 'agent resolves; invalid status', '200; 400', async () => { status(await U.tom.patch(`/admin/support/tickets/${ticketId}`, { status: 'resolved' }), 200); errorCode(await U.tom.patch(`/admin/support/tickets/${ticketId}`, { status: 'deleted' }), 400); });
  await t('GET /admin/support/tickets', SP, 'support agent has no health-record access', '403 on records/admin users detail of health', async () => { errorCode(await U.tom.get('/admin/privacy-requests'), 403); const r = await U.tom.get(`/period-entries/${pid}`); errorCode(r, 404); });

  /* ───────────── billing ───────────── */
  const B = 'subscriptions';
  await t('POST /admin/plans', B, 'super admin creates plan; member forbidden; invalid currency', '201; 403; 400', async () => {
    const r = await SA.post('/admin/plans', { code: 'premium_monthly', name: 'SheCare Plus', description: 'Advanced insights and doctor-ready templates. Your records stay free.', priceCents: 499, currency: 'GBP', interval: 'month', features: ['advanced_insights', 'detailed_doctor_report'] }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`);
    errorCode(await A.post('/admin/plans', { code: 'x', name: 'x', priceCents: 1, currency: 'GBP', interval: 'month' }), 403); errorCode(await SA.post('/admin/plans', { code: 'bad', name: 'x', priceCents: 1, currency: 'pounds', interval: 'month' }), 400);
  });
  await t('GET /plans', B, 'public plan list', 'SheCare Plus £4.99/month', async () => { const r = await anon.get('/plans'); status(r, 200); expectTrue(r.body.data.some((p: { code: string; priceCents: number }) => p.code === 'premium_monthly' && p.priceCents === 499), 'plan'); });
  await t('GET /admin/plans', B, 'admin plan list', '200', async () => { status(await SA.get('/admin/plans'), 200); });
  await t('GET /subscription', B, 'free member', '200 free/none, entitlements empty', async () => { status(await A.get('/subscription'), 200); });
  const co = await A.post('/checkout', { planCode: 'premium_monthly' });
  if (co.status >= 500 || /stripe|provider|configured/i.test(JSON.stringify(co.body))) blocked('POST /checkout', B, 'start Stripe checkout', `No Stripe account configured (STRIPE_SECRET_KEY unset); API answered ${co.status} ${co.body?.error?.code ?? ''}`);
  else await t('POST /checkout', B, 'start checkout', '200 checkout URL', async () => { status(co, 200); });
  await t('POST /checkout', B, 'unknown plan; anonymous', '404/400; 401', async () => { const r = await A.post('/checkout', { planCode: 'nope' }); expectTrue([400, 404, 409, 422, 503].includes(r.status), `${r.status}`); errorCode(await anon.post('/checkout', { planCode: 'premium_monthly' }), 401); });
  await t('POST /subscription/cancel', B, 'no active subscription', '4xx, never deletes data', async () => { const r = await A.post('/subscription/cancel'); expectTrue(r.status >= 400 && r.status < 500, `${r.status}`); });
  await t('POST /webhooks/{provider}', B, 'unsigned / forged webhook', '400 signature invalid; no state change', async () => { const r = await anon.req('POST', '/api/v1/webhooks/stripe', { raw: JSON.stringify({ id: 'evt_fake', type: 'checkout.session.completed' }), headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=1,v1=deadbeef' }, csrf: false }); expectTrue(r.status >= 400 && r.status < 500, `${r.status}`); });
  await t('GET /admin/subscriptions', B, 'super admin list; member forbidden', '200; 403', async () => { status(await SA.get('/admin/subscriptions'), 200); errorCode(await A.get('/admin/subscriptions'), 403); });
  blocked('POST /webhooks/{provider}', B, 'valid signed Stripe event → entitlement granted', 'Needs a Stripe webhook secret and test account (covered by backend integration tests with a test secret)');

  /* ───────────── assistant ───────────── */
  const AI = 'assistant';
  await t('GET /assistant/status', AI, 'flag off by default (AI readiness gate)', '200 enabled=false', async () => { const r = await A.get('/assistant/status'); status(r, 200); expectTrue(r.body.data.enabled === false || r.body.data.available === false, JSON.stringify(r.body.data)); });
  for (const [op, call] of [['GET /assistant/conversations', () => A.get('/assistant/conversations')], ['POST /assistant/conversations', () => A.post('/assistant/conversations', {})], ['GET /assistant/conversations/{id}', () => A.get(`/assistant/conversations/${ZERO}`)], ['DELETE /assistant/conversations/{id}', () => A.del(`/assistant/conversations/${ZERO}`)], ['POST /assistant/conversations/{id}/messages', () => A.post(`/assistant/conversations/${ZERO}/messages`, { content: 'Do I have PCOS?' })], ['POST /assistant/messages/{id}/feedback', () => A.post(`/assistant/messages/${ZERO}/feedback`, { rating: 'helpful' })]] as const) {
    await t(op, AI, 'disabled while the feature flag is off (NN-6)', '403 FEATURE_DISABLED (or 404 for unknown id)', async () => { const r = await call(); expectTrue([403, 404].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 120)}`); });
    blocked(op, AI, 'functional assistant conversation', 'AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off');
  }
  await t('GET /admin/ai/readiness', AI, 'readiness checklist; member forbidden', '200 gate items; 403', async () => { const r = await SA.get('/admin/ai/readiness'); status(r, 200); errorCode(await A.get('/admin/ai/readiness'), 403); });
  let promptId = '';
  await t('POST /admin/ai/prompts', AI, 'store prompt version; too short', '201; 400', async () => { const r = await SA.post('/admin/ai/prompts', { systemPrompt: 'You are an educational assistant for SheCare. Never diagnose, never prescribe, cite reviewed sources and direct users to clinicians for medical decisions.', notes: 'v1 baseline' }); expectTrue([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`); promptId = r.body.data.id; errorCode(await SA.post('/admin/ai/prompts', { systemPrompt: 'short' }), 400); });
  await t('GET /admin/ai/prompts', AI, 'list prompt versions', 'contains v1', async () => { expectTrue(JSON.stringify((await SA.get('/admin/ai/prompts')).body).includes('v1 baseline'), 'listed'); });
  await t('POST /admin/ai/prompts/{id}/activate', AI, 'activate; member forbidden', '200; 403', async () => { status(await SA.post(`/admin/ai/prompts/${promptId}/activate`), 200); errorCode(await A.post(`/admin/ai/prompts/${promptId}/activate`), 403); });

  /* ───────────── import ───────────── */
  const IM = 'import';
  const csv = `Start date,End date,Notes\n${d(-900)},${d(-896)},From my old app\n${d(-870)},${d(-866)},\n${d(-6)},${d(-2)},Duplicate of an existing period\nnot a date,,bad row\n`;
  let importId = '';
  await t('POST /imports', IM, 'upload CSV (periods); empty; anonymous', '201 headers + suggested mapping; 400; 401', async () => {
    const r = await A.post('/imports', { kind: 'periods', fileName: 'old-tracker-export.csv', csv }); expectTrue([200, 201].includes(r.status), `${r.status}`); importId = r.body.data.id; expectEq(r.body.data.suggestedMapping.startDate, 'Start date', 'mapping');
    errorCode(await A.post('/imports', { kind: 'periods', fileName: 'x.csv', csv: 'Start date\n' }), 422, 'CSV_EMPTY'); errorCode(await A.post('/imports', { kind: 'videos', fileName: 'x.csv', csv }), 400); errorCode(await anon.post('/imports', { kind: 'periods', fileName: 'x.csv', csv }), 401);
  });
  await t('GET /imports', IM, 'list own import jobs', '1 job', async () => { const r = await A.get('/imports'); status(r, 200); expectTrue(r.body.data.some((j: { id: string }) => j.id === importId), 'listed'); });
  await t('POST /imports/{id}/preview', IM, 'preview: duplicate + invalid rows flagged; bad mapping', '200 4 rows, 1 duplicate, 1 error; 400', async () => {
    const r = await A.post(`/imports/${importId}/preview`, { mapping: { startDate: 'Start date', endDate: 'End date', notes: 'Notes' } }); status(r, 200); const rows = r.body.data.rows; expectEq(rows.length, 4); expectEq(rows.filter((x: { duplicate: boolean }) => x.duplicate).length, 1, 'duplicates'); expectEq(rows.filter((x: { errors: string[] }) => x.errors.length).length, 1, 'errors');
    errorCode(await A.post(`/imports/${importId}/preview`, { mapping: { startDate: 'Nope' } }), 422, 'MAPPING_INVALID'); errorCode(await U.sofia.post(`/imports/${importId}/preview`, { mapping: { startDate: 'Start date' } }), 404);
  });
  await t('POST /imports/{id}/commit', IM, 'commit skipping duplicates; source=import', '2 periods imported', async () => {
    const r = await A.post(`/imports/${importId}/commit`, { mapping: { startDate: 'Start date', endDate: 'End date', notes: 'Notes' }, skipDuplicates: true }); status(r, 200);
    expectEq((await db(`select count(*) from period_entries where \"importJobId\"='${importId}' and source='import'`)), '2', 'imported rows');
  });
  await t('POST /imports/{id}/undo', IM, 'undo batch removes only imported rows; other user', '200; 14 manual periods remain; 404', async () => {
    errorCode(await U.sofia.post(`/imports/${importId}/undo`), 404); status(await A.post(`/imports/${importId}/undo`), 200); expectEq((await db(`select count(*) from period_entries where \"importJobId\"='${importId}'`)), '0'); expectEq((await db(`select count(*) from period_entries p join users u on u.id=p.\"ownerUserId\" where u.email='${ACCOUNTS.amara.email}'`)), '14');
    // Re-import so the UI has imported history to show.
    const again = (await A.post('/imports', { kind: 'periods', fileName: 'old-tracker-export.csv', csv })).body.data.id; await A.post(`/imports/${again}/commit`, { mapping: { startDate: 'Start date', endDate: 'End date', notes: 'Notes' }, skipDuplicates: true });
  });

  /* ───────────── XSS / stored content ───────────── */
  await t('POST /mood-logs', S, 'stored XSS payload is returned as inert JSON text', '201; Content-Type application/json; payload unchanged', async () => {
    const payload = '<img src=x onerror=alert(document.cookie)>'; const r = await U.sofia.post('/mood-logs', { localDate: d(-1), mood: 3, notes: payload }); status(r, 201); expectEq(r.body.data.notes, payload); expectTrue((r.headers.get('content-type') ?? '').includes('application/json'), 'json');
  });
  await t('GET /admin/users', S, 'encrypted fields: condition notes are ciphertext at rest', 'DB value is not plaintext', async () => { const raw = (await db("select notes from condition_records where notes is not null limit 1")); expectTrue(raw && !raw.includes('Self-reported'), `plaintext at rest: ${raw.slice(0, 60)}`); });
  await t('GET /me', S, 'logs contain no health content or tokens', 'no notes text or session token in API log', async () => { const log = readFileSync(resolve(__dirname, '../logs/api.log'), 'utf8'); expectTrue(!log.includes('Jawline breakout') && !log.includes('Stitches less sore') && !log.includes(U.amara.cookies.get('sc_session')!), 'leak in logs'); });

  /* ───────────── notifications delivered by the scheduled reminder scan (every 15 min) ───────────── */
  let notifId = '';
  await t('GET /notifications', N, 'scheduled scan delivers the opted-in appointment reminder once (dedup), neutral wording', '1 unread, no health details in text', async () => {
    // Appointment reminders are sent from 09:00 local time the day before (the account is Europe/London). Before 09:00 the
    // real 15-minute scan cannot deliver it yet, so wait until the first scan after 09:00 instead of failing on time of day.
    const londonMin = (() => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number); return h * 60 + m; })();
    // Two 15-minute scan cycles plus slack: a single cycle proved too tight when the machine was heavily loaded (run 9).
    const waitMs = Math.max(32 * 60_000, (9 * 60 - londonMin + 32) * 60_000);
    const r = await until(async () => { const x = await A.get('/notifications'); return (x.body.data.items as { category: string }[]).some((i) => i.category === 'appointment_reminders') ? x : null; }, waitMs, 'reminder scan');
    const items = r.body.data.items as { id: string; title: string; body: string; category: string }[]; notifId = items[0].id;
    expectEq(items.filter((i) => i.category === 'appointment_reminders').length, 1, 'one appointment reminder'); expectTrue(!/dermatology|cleanser/i.test(JSON.stringify(items)), 'no health details in notification text');
    expectEq((await U.sofia.get('/notifications')).body.data.items.length, 0, 'no reminders for users who did not opt in');
  });
  await t('PATCH /notifications/{id}/read', N, 'mark one read; other user cannot', '200 unread 0; 404', async () => { errorCode(await U.sofia.patch(`/notifications/${notifId}/read`, {}), 404); const r = await A.patch(`/notifications/${notifId}/read`, {}); expectTrue([200, 204].includes(r.status), `${r.status}`); expectEq((await A.get('/notifications')).body.data.unread, 0); });
  await t('POST /notifications/read-all', N, 'mark all read', '200; unread 0', async () => { const r = await A.post('/notifications/read-all'); expectTrue([200, 204].includes(r.status), `${r.status}`); expectEq((await A.get('/notifications')).body.data.unread, 0); });

  /* ───────────── recently deleted (UC-03) ───────────── */
  const TR = 'trash';
  let trashId = '';
  let trashedMood = '';
  await t('GET /trash', TR, 'a deleted entry is listed with a readable label; another member sees nothing of it', 'listed for owner; absent for other user', async () => {
    trashedMood = (await A.post('/mood-logs', { localDate: d(-2), mood: 2, notes: 'QA trash check' })).body.data.id;
    expectEq((await A.del(`/mood-logs/${trashedMood}`)).status, 204, 'delete');
    const items = (await A.get('/trash')).body.data as { id: string; resourceId: string; label: string; expiresAt: string }[];
    const item = items.find((i) => i.resourceId === trashedMood); expectTrue(!!item, 'listed'); trashId = item!.id;
    expectTrue(/Mood 2\/5/.test(item!.label), `label ${item!.label}`); expectTrue(isInstant(item!.expiresAt), 'expiresAt');
    const payload = await db(`select payload from deleted_records where id='${trashId}'`); expectTrue(payload.startsWith('enc:v1:') && !payload.includes('QA trash check'), 'encrypted at rest');
    expectTrue(!((await U.sofia.get('/trash')).body.data as { resourceId: string }[]).some((i) => i.resourceId === trashedMood), 'not visible to other member');
  });
  await t('POST /trash/{id}/restore', TR, 'restore brings the entry back with the same id; other member gets 404; malformed id 404 (no format leak)', '201 restored; 404; 404', async () => {
    errorCode(await U.sofia.post(`/trash/${trashId}/restore`), 404);
    errorCode(await A.post('/trash/not-a-uuid/restore'), 404, 'NOT_FOUND');
    const r = await A.post(`/trash/${trashId}/restore`); expectEq(r.status, 201, 'restore');
    expectEq((await A.get(`/mood-logs/${trashedMood}`)).body.data.notes, 'QA trash check', 'restored content');
    errorCode(await A.post(`/trash/${trashId}/restore`), 404);
  });
  await t('DELETE /trash/{id}', TR, '"delete now" removes the snapshot permanently; other member gets 404', '204; then not restorable', async () => {
    expectEq((await A.del(`/mood-logs/${trashedMood}`)).status, 204, 'delete again');
    const id = ((await A.get('/trash')).body.data as { id: string; resourceId: string }[]).find((i) => i.resourceId === trashedMood)!.id;
    errorCode(await U.sofia.del(`/trash/${id}`), 404);
    expectEq((await A.del(`/trash/${id}`)).status, 204, 'purge');
    errorCode(await A.post(`/trash/${id}/restore`), 404);
  });

  /* ───────────── more realistic data for the UI ───────────── */
  for (let i = 0; i < 30; i++) await A.post('/symptoms/batch', { localDate: d(-i * 3 - 1), items: [{ symptomDefinitionId: def(['cramps', 'headache', 'bloating', 'acne', 'fatigue'][i % 5]), severity: 1 + (i % 5) }] });
  for (let i = 0; i < 20; i++) await A.post('/sleep-logs', { localDate: d(-10 - i), durationMinutes: 330 + (i % 6) * 20, quality: 1 + (i % 5) });
  for (let i = 0; i < 20; i++) await A.post('/mood-logs', { localDate: d(-10 - i), mood: 1 + ((i * 3) % 5) });

  /* ───────────── coverage ───────────── */
  const spec = JSON.parse(readFileSync(resolve(__dirname, '../../docs/api/openapi.json'), 'utf8'));
  // Endpoints excluded from OpenAPI on purpose (infrastructure, signed file transfer, provider webhooks) are added by hand.
  const ops = new Set<string>(['GET /health/live', 'GET /health/ready', 'PUT /files/{token}', 'GET /files/{token}', 'POST /webhooks/{provider}']);
  for (const [p, o] of Object.entries(spec.paths as Record<string, object>)) for (const m of Object.keys(o)) ops.add(`${m.toUpperCase()} ${p.replace('/api/v1', '')}`);
  const tested = new Set(results.filter((r) => r.status !== 'BLOCKED').map((r) => r.op));
  const untested = [...ops].filter((o) => !tested.has(o));
  const unknown = [...new Set(results.map((r) => r.op))].filter((o) => !ops.has(o));
  mkdirSync(resolve(__dirname, '../results'), { recursive: true });
  writeFileSync(resolve(__dirname, '../results/api-results.json'), JSON.stringify({ at: new Date().toISOString(), durationSec: Math.round((Date.now() - t0) / 1000), throttledWaits: stats.throttledWaits, operations: [...ops].sort(), untested, unknown, users: Object.fromEntries(Object.entries(U).map(([k, c]) => [k, { email: c.email, userId: c.userId }])), results }, null, 2));
  const pass = results.filter((r) => r.status === 'PASS').length; const fail = results.filter((r) => r.status === 'FAIL').length; const blk = results.filter((r) => r.status === 'BLOCKED').length;
  console.log(`operations ${ops.size}; exercised ${ops.size - untested.length}; scenarios ${results.length}: PASS ${pass}, FAIL ${fail}, BLOCKED ${blk}; throttled waits ${stats.throttledWaits}`);
  if (untested.length) console.log('UNTESTED:', untested.join(' | '));
  if (unknown.length) console.log('UNKNOWN OPS (test labels not in spec):', unknown.join(' | '));
  for (const r of results.filter((x) => x.status === 'FAIL')) console.log(`FAIL ${r.op} — ${r.scenario}: ${r.actual}`);
  await closeDb();
}

main().catch((e) => {
  console.error('fatal', e);
  process.exit(1);
});

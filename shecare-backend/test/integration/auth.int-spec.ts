import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FieldCipher, sha256 } from '../../src/common/crypto';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { EmailJobsService } from '../../src/modules/mailer/email-jobs.service';
import { Client, createApp, ORIGIN, PASSWORD, signedInUser, uniqueEmail } from '../utils';

describe('Authentication and sessions (FR-AUTH-*)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens: { kind: string; token: string }[] = [];

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const emails = app.get(EmailJobsService);
    const cipher = app.get(FieldCipher);
    // Capture one-time tokens instead of reading an inbox.
    jest.spyOn(emails, 'dispatch').mockImplementation(async (job) => {
      if (job.tokenEnc) tokens.push({ kind: job.kind, token: cipher.decrypt(job.tokenEnc)! });
    });
  });
  afterAll(() => app.close());

  it('register → verify email → login → /me (journey 1)', async () => {
    const c = await new Client(app).init();
    const email = uniqueEmail('journey');
    const reg = await c.post('/auth/register', { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: 'Asia/Karachi' });
    expect(reg.status).toBe(202);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    const consent = await prisma.consentRecord.findFirst({ where: { userId: user.id, purpose: 'essential' } });
    expect(consent?.granted).toBe(true);

    await c.post('/auth/login', { email, password: PASSWORD }).expect(200);
    const blocked = await c.post('/period-entries', { startDate: '2026-01-01' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    const token = tokens.filter((t) => t.kind === 'verify_email').at(-1)!.token;
    expect((await prisma.emailVerification.findFirst({ where: { userId: user.id } }))!.tokenHash).toBe(sha256(token));
    await c.post('/auth/verify-email', { token }).expect(200);
    const reuse = await c.post('/auth/verify-email', { token });
    expect(reuse.status).toBe(400);

    const me = await c.get('/me').expect(200);
    expect(me.body.data.emailVerified).toBe(true);
    expect(me.body.data.profile.timezone).toBe('Asia/Karachi');
    expect(me.body.data.modules.cycle).toBe(false); // a cycle is never required (FR-CYC-08)
  });

  it('requires 18+ confirmation and a strong-enough password', async () => {
    const c = await new Client(app).init();
    const r = await c.post('/auth/register', { email: uniqueEmail(), password: 'short', ageConfirmed: false, acceptTerms: true });
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d: { field: string }) => d.field)).toEqual(expect.arrayContaining(['password', 'ageConfirmed']));
  });

  it('duplicate registration is indistinguishable from a new one (no enumeration)', async () => {
    const c = await new Client(app).init();
    const email = uniqueEmail('dup');
    const body = { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true };
    const a = await c.post('/auth/register', body);
    const b = await c.post('/auth/register', body);
    expect(b.status).toBe(a.status);
    expect(b.body.data).toEqual(a.body.data);
  });

  it('login failures are generic and lock the account after repeated attempts', async () => {
    const c = await signedInUser(app);
    const other = await new Client(app).init();
    const unknown = await other.post('/auth/login', { email: uniqueEmail('nobody'), password: 'whatever-password' });
    const wrong = await other.post('/auth/login', { email: c.email, password: 'wrong-password-123' });
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
    for (let i = 0; i < 4; i++) await other.post('/auth/login', { email: c.email, password: 'wrong-password-123' });
    const locked = await other.post('/auth/login', { email: c.email, password: PASSWORD });
    expect(locked.status).toBe(429);
    expect(await prisma.auditLog.count({ where: { subjectUserId: c.userId, action: 'auth.login_failed' } })).toBeGreaterThanOrEqual(5);
  });

  it('sets an HttpOnly session cookie, rotates on refresh and revokes on logout', async () => {
    const c = await new Client(app).init();
    const email = uniqueEmail('cookie');
    await c.post('/auth/register', { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true });
    const login = await c.post('/auth/login', { email, password: PASSWORD });
    const cookies = String(login.headers['set-cookie']);
    expect(cookies).toMatch(/sc_session=[^;]+;.*HttpOnly/);
    expect(cookies).toMatch(/SameSite=Lax/);
    const before = await prisma.authSession.findFirstOrThrow({ where: { user: { email } } });
    await c.post('/auth/refresh').expect(200);
    const after = await prisma.authSession.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.tokenHash).not.toBe(before.tokenHash);
    expect(after.previousTokenHash).toBe(before.tokenHash);
    await c.post('/auth/logout').expect(204);
    expect((await prisma.authSession.findUniqueOrThrow({ where: { id: before.id } })).revokedAt).not.toBeNull();
    const res = await c.get('/me');
    expect(res.status).toBe(401);
  });

  it('expired idle sessions are rejected (journey 7 starts here)', async () => {
    const c = await signedInUser(app);
    await prisma.authSession.updateMany({ where: { userId: c.userId }, data: { idleExpiresAt: new Date(Date.now() - 1000) } });
    const r = await c.get('/me');
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('lists sessions, revokes one and revokes all others', async () => {
    const a = await signedInUser(app);
    const b = await new Client(app).init();
    await b.post('/auth/login', { email: a.email, password: PASSWORD }).expect(200);
    const list = await a.get('/sessions').expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    const res = await a.delete('/sessions', { exceptCurrent: true }).expect(200);
    expect(res.body.data.revoked).toBe(1);
    expect((await b.get('/me')).status).toBe(401);
    expect((await a.get('/me')).status).toBe(200);
  });

  it('password reset is single-use and revokes every session (FR-AUTH-06)', async () => {
    const a = await signedInUser(app);
    const anon = await new Client(app).init();
    const forgot = await anon.post('/auth/password/forgot', { email: a.email });
    const forgotUnknown = await anon.post('/auth/password/forgot', { email: uniqueEmail('ghost') });
    expect(forgot.status).toBe(202);
    expect(forgotUnknown.body.data).toEqual(forgot.body.data);
    const token = tokens.filter((t) => t.kind === 'password_reset').at(-1)!.token;
    await anon.post('/auth/password/reset', { token, password: 'a brand new passphrase' }).expect(200);
    expect((await anon.post('/auth/password/reset', { token, password: 'another passphrase!!' })).status).toBe(400);
    expect((await a.get('/me')).status).toBe(401);
    await anon.post('/auth/login', { email: a.email, password: 'a brand new passphrase' }).expect(200);
  });

  it('password change requires the current password and keeps only the current session', async () => {
    const a = await signedInUser(app);
    const b = await new Client(app).init();
    await b.post('/auth/login', { email: a.email, password: PASSWORD }).expect(200);
    expect((await a.post('/auth/password/change', { currentPassword: 'nope-nope-nope', newPassword: 'another long phrase' })).status).toBe(422);
    await a.post('/auth/password/change', { currentPassword: PASSWORD, newPassword: 'another long phrase' }).expect(200);
    expect((await a.get('/me')).status).toBe(200);
    expect((await b.get('/me')).status).toBe(401);
  });

  it('CSRF: state-changing cookie requests need the token and an allowed origin', async () => {
    const a = await signedInUser(app);
    const noToken = await a.agent.post('/api/v1/onboarding/progress').set('Origin', ORIGIN).send({ step: 'goals' });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
    const evil = await a.agent.post('/api/v1/onboarding/progress').set('Origin', 'https://evil.example').set('X-CSRF-Token', a.csrf).send({ step: 'goals' });
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    await a.post('/onboarding/progress', { step: 'goals' }).expect(200);
  });

  it('Bearer tokens work for future native clients without CSRF', async () => {
    const c = await signedInUser(app);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').set('X-Client-Type', 'native').send({ email: c.email, password: PASSWORD });
    // Unauthenticated login POST without a cookie session is allowed (no cookie → nothing to forge).
    expect(login.status).toBe(200);
    const token = login.body.data.sessionToken as string;
    const me = await request(app.getHttpServer()).get('/api/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.data.id).toBe(c.userId);
  });
});

describe('Rate limiting (FR-AUTH-08)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createApp()));
  afterAll(() => app.close());

  it('throttles repeated login attempts per client', async () => {
    const c = await new Client(app).init();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await c.agent.post('/api/v1/auth/login').set('X-Test-Throttle', 'on').set('X-CSRF-Token', c.csrf).set('Origin', ORIGIN).send({ email: uniqueEmail('rl'), password: 'wrong-password' });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

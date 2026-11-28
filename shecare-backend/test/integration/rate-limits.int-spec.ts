import { INestApplication } from '@nestjs/common';
import Redis from 'ioredis';
import { createApp, ORIGIN, PASSWORD, signedInUser, uniqueEmail, type Client } from '../utils';

/**
 * Distributed rate limits (Redis store shared by all API instances). Signed-in traffic is limited per session, so users
 * behind one NAT do not throttle each other; anonymous traffic and every auth endpoint are limited per client IP.
 * Rate limiting is opt-in per request in the test environment (`X-Test-Throttle: on`).
 */
describe('rate limiting', () => {
  let app: INestApplication;
  let a: Client;
  let b: Client;
  const prev = process.env.RATE_LIMIT_PER_MINUTE;
  beforeAll(async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '20';
    app = await createApp();
    a = await signedInUser(app);
    b = await signedInUser(app);
  });
  afterAll(async () => {
    process.env.RATE_LIMIT_PER_MINUTE = prev;
    await app.close();
  });
  const on = (c: Client, path: string) => c.get(path).set('X-Test-Throttle', 'on');

  it('signed-in users are limited per session, not per shared IP', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 22; i++) statuses.push((await on(a, '/me')).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    const limited = await on(a, '/me');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeDefined();
    // Same IP, different session: unaffected.
    expect((await on(b, '/me')).status).toBe(200);
  });

  it('anonymous traffic is limited per client IP', async () => {
    const anon = app.getHttpServer();
    const request = (await import('supertest')).default;
    const statuses: number[] = [];
    for (let i = 0; i < 22; i++) statuses.push((await request(anon).get('/api/v1/plans').set('X-Test-Throttle', 'on')).status);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
  });

  it('auth endpoints stay per-IP even with a session cookie (no spreading credential stuffing across sessions)', async () => {
    const send = (c: Client) => c.agent.post('/api/v1/auth/password/forgot').set('X-Test-Throttle', 'on').set('X-CSRF-Token', c.csrf).set('Origin', ORIGIN).send({ email: uniqueEmail('rl') });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await send(a)).status);
    expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
    expect(statuses[5]).toBe(429);
    // A different session from the same IP shares the per-IP auth bucket.
    expect((await send(b)).status).toBe(429);
  });

  it('rate-limit keys never contain a session token (keys are hashed)', async () => {
    const request = (await import('supertest')).default;
    const agent = request.agent(app.getHttpServer());
    const csrf = (await agent.get('/api/v1/auth/csrf')).body.data.csrfToken as string;
    const login = await agent.post('/api/v1/auth/login').set('X-CSRF-Token', csrf).set('Origin', ORIGIN).send({ email: a.email, password: PASSWORD });
    const token = /sc_session=([^;]+)/.exec(String(login.headers['set-cookie']))![1];
    for (let i = 0; i < 3; i++) await agent.get('/api/v1/me').set('X-Test-Throttle', 'on');
    const redis = new Redis(process.env.REDIS_URL!);
    const keys = await redis.keys('*');
    redis.disconnect();
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((k) => k.includes(token) || k.includes(token.slice(0, 16)))).toBe(false);
  });
});

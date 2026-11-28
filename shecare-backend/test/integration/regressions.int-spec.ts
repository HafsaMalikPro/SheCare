import { INestApplication } from '@nestjs/common';
import { InsightsService } from '../../src/modules/insights/insights.service';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { createApp, ORIGIN, signedInUser } from '../utils';

/** Regressions found by the live API run on 25 Nov 2026 (docs/BUGS_FOUND_AND_FIXED.md). */
describe('regressions from live API testing', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createApp()));
  afterAll(() => app.close());

  it.each(['/mood-logs', '/fertility/bbt', '/period-entries', '/symptoms'])('BUG-API-01: invalid list date filter on %s is a 400, not a 500', async (path) => {
    const c = await signedInUser(app);
    const bad = await c.get(`${path}?from=yesterday`);
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    const reversed = await c.get(`${path}?from=2026-05-10&to=2026-05-01`);
    expect(reversed.status).toBe(400);
    expect((await c.get(`${path}?from=2026-05-01&to=2026-05-10`)).status).toBe(200);
  });

  it('BUG-API-02: malformed JSON and oversized bodies still return a requestId (envelope + header)', async () => {
    const c = await signedInUser(app);
    const malformed = await c.agent.post('/api/v1/mood-logs').set('X-CSRF-Token', c.csrf).set('Origin', ORIGIN).set('Content-Type', 'application/json').send('{"mood": 3,');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('MALFORMED_JSON');
    expect(malformed.body.error.requestId).toMatch(/^req_/);
    expect(malformed.headers['x-request-id']).toBe(malformed.body.error.requestId);
    const big = await c.post('/mood-logs', { localDate: '2026-01-01', mood: 3, notes: 'x'.repeat(3_000_000) });
    expect(big.status).toBe(413);
    expect(big.body.error.requestId).toMatch(/^req_/);
  });

  it('BUG-INS-01: concurrent insight recomputes never duplicate insights (dashboard + insights page at once)', async () => {
    const c = await signedInUser(app);
    for (let i = 0; i < 4; i++) await c.post('/sleep-logs', { localDate: `2026-11-0${i + 1}`, durationMinutes: 400 + i * 10 }).expect(201);
    for (let i = 0; i < 4; i++) await c.post('/mood-logs', { localDate: `2026-11-0${i + 1}`, mood: 2 + i }).expect(201);
    const responses = await Promise.all(Array.from({ length: 10 }, () => c.get('/insights')));
    for (const r of responses) {
      expect(r.status).toBe(200);
      const kinds = r.body.data.map((i: { kind: string }) => i.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
    }
    const stored = await app.get(PrismaService).insight.groupBy({ by: ['kind'], where: { ownerUserId: c.userId }, _count: true });
    expect(stored.every((g) => g._count === 1)).toBe(true);
    void InsightsService;
  });

  it('BUG-HTTP-01: idle keep-alive connections outlive the proxy timeout (no ECONNRESET on reuse)', () => {
    const server = app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number };
    expect(server.keepAliveTimeout).toBeGreaterThanOrEqual(61_000); // > Next.js / Caddy / Cloudflare idle timeouts
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });

  it('plans can renew weekly; the public plan list shows them; unknown intervals are rejected', async () => {
    const admin = await signedInUser(app, { roles: ['super_admin'] });
    const code = `premium_weekly_${Date.now()}`;
    await admin.post('/admin/plans', { code, name: 'Premium (weekly)', priceCents: 99, currency: 'GBP', interval: 'week', features: ['advanced_insights'] }).expect(201);
    const plans = (await admin.get('/plans').expect(200)).body.data as { code: string; interval: string; priceCents: number }[];
    expect(plans.find((p) => p.code === code)).toMatchObject({ interval: 'week', priceCents: 99 });
    const bad = await admin.post('/admin/plans', { code: `${code}_x`, name: 'Daily', priceCents: 10, currency: 'GBP', interval: 'day' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
  });

  describe('BUG-IDEM-01: an Idempotency-Key retry can never create a duplicate', () => {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

    it('an immediate retry always replays the first response (10 rounds), never runs the create twice', async () => {
      const c = await signedInUser(app);
      await c.put('/me/modules', { modules: [{ module: 'mood', enabled: true }] });
      for (let i = 0; i < 10; i++) {
        const key = `idem-seq-${i}-${Date.now()}`;
        const body = { localDate: day(i + 1), mood: 3, notes: `round ${i}` };
        const first = await c.post('/mood-logs', body).set('Idempotency-Key', key).expect(201);
        const retry = await c.post('/mood-logs', body).set('Idempotency-Key', key).expect(201);
        expect(retry.headers['idempotent-replay']).toBe('true');
        expect(retry.body.data.id).toBe(first.body.data.id);
      }
      expect(await app.get(PrismaService).moodLog.count({ where: { ownerUserId: c.userId } })).toBe(10);
    });

    it('ten simultaneous requests with one key create exactly one record', async () => {
      const c = await signedInUser(app);
      await c.put('/me/modules', { modules: [{ module: 'mood', enabled: true }] });
      const key = `idem-par-${Date.now()}`;
      const body = { localDate: day(1), mood: 4 };
      const rs = await Promise.all(Array.from({ length: 10 }, () => c.post('/mood-logs', body).set('Idempotency-Key', key)));
      for (const r of rs) {
        expect([201, 409]).toContain(r.status);
        if (r.status === 409) expect(r.body.error.code).toBe('IDEMPOTENCY_REQUEST_IN_PROGRESS');
      }
      expect(rs.filter((r) => r.status === 201 && r.headers['idempotent-replay'] !== 'true')).toHaveLength(1);
      expect(await app.get(PrismaService).moodLog.count({ where: { ownerUserId: c.userId } })).toBe(1);
      // Once finished, the same key replays.
      const after = await c.post('/mood-logs', body).set('Idempotency-Key', key).expect(201);
      expect(after.headers['idempotent-replay']).toBe('true');
    });

    it('a failed request releases its key, so a retry can succeed; a different body is still refused', async () => {
      const c = await signedInUser(app);
      await c.put('/me/modules', { modules: [{ module: 'cycle', enabled: true }] });
      const blocker = (await c.post('/period-entries', { startDate: day(20), endDate: day(16) }).expect(201)).body.data;
      const key = `idem-fail-${Date.now()}`;
      const body = { startDate: day(18), endDate: day(15) };
      const failed = await c.post('/period-entries', body).set('Idempotency-Key', key);
      expect(failed.status).toBe(409);
      expect(failed.body.error.code).toBe('PERIOD_ENTRY_OVERLAP');
      await c.delete(`/period-entries/${blocker.id}`).expect(204);
      const ok = await c.post('/period-entries', body).set('Idempotency-Key', key).expect(201);
      expect(ok.headers['idempotent-replay']).toBeUndefined();
      const reused = await c.post('/period-entries', { startDate: day(40) }).set('Idempotency-Key', key);
      expect(reused.status).toBe(409);
      expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('keys are per user: the same key from another member is independent', async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      for (const c of [a, b]) await c.put('/me/modules', { modules: [{ module: 'mood', enabled: true }] });
      const key = `idem-shared-${Date.now()}`;
      const ra = await a.post('/mood-logs', { localDate: day(1), mood: 2 }).set('Idempotency-Key', key).expect(201);
      const rb = await b.post('/mood-logs', { localDate: day(1), mood: 5 }).set('Idempotency-Key', key).expect(201);
      expect(rb.headers['idempotent-replay']).toBeUndefined();
      expect(rb.body.data.id).not.toBe(ra.body.data.id);
    });
  });
});

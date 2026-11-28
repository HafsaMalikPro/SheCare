import type { INestApplication } from '@nestjs/common';
import { addDays } from 'shecare-shared';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { PredictionsService } from '../../src/modules/predictions/predictions.service';
import { createApp, daysAgo, signedInUser } from '../utils';

describe('Cycle tracking, predictions and confirmed-vs-estimated integrity (FR-CYC, FR-PRED, NN-2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  it('creates, edits with version, backdates and deletes with visible correction history (journey 2)', async () => {
    const c = await signedInUser(app);
    const created = await c.post('/period-entries', { startDate: daysAgo(10), endDate: daysAgo(6), flows: [{ localDate: daysAgo(10), flow: 'heavy' }] }).expect(201);
    const e = created.body.data;
    expect(e.version).toBe(1);
    expect(e.source).toBe('manual');

    const stale = await c.patch(`/period-entries/${e.id}`, { version: 99, endDate: daysAgo(5) });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const edited = await c.patch(`/period-entries/${e.id}`, { version: 1, endDate: daysAgo(5), notes: 'cramps on day 1' }).expect(200);
    expect(edited.body.data.version).toBe(2);
    expect(edited.body.data.flows).toHaveLength(1); // untouched flows kept

    await c.post('/period-entries', { startDate: daysAgo(400), endDate: daysAgo(396) }).expect(201); // backdated
    const history = await c.get(`/period-entries/${e.id}/history`).expect(200);
    expect(history.body.data.map((h: { action: string }) => h.action)).toEqual(['period.created', 'period.updated']);
    expect(history.body.data[1].changedFields).toEqual(expect.arrayContaining(['endDate', 'notes']));
    expect(JSON.stringify(history.body.data)).not.toContain('cramps'); // field names only, never values

    await c.delete(`/period-entries/${e.id}`).expect(204);
    expect((await c.get(`/period-entries/${e.id}`)).status).toBe(404);
    expect((await prisma.auditLog.findFirst({ where: { resourceId: e.id, action: 'period.deleted' } }))).not.toBeNull();
  });

  it('rejects overlaps, end-before-start, future dates and flows outside the period', async () => {
    const c = await signedInUser(app);
    await c.post('/period-entries', { startDate: daysAgo(20), endDate: daysAgo(16) }).expect(201);
    const overlap = await c.post('/period-entries', { startDate: daysAgo(17), endDate: daysAgo(14) });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('PERIOD_ENTRY_OVERLAP');
    expect(overlap.body.error.details[0].issue).toMatch(/overlaps/);
    expect((await c.post('/period-entries', { startDate: daysAgo(5), endDate: daysAgo(7) })).body.error.code).toBe('INVALID_DATE_RANGE');
    expect((await c.post('/period-entries', { startDate: addDays(daysAgo(0), 3) })).body.error.code).toBe('DATE_IN_FUTURE');
    expect((await c.post('/period-entries', { startDate: daysAgo(4), endDate: daysAgo(2), flows: [{ localDate: daysAgo(10), flow: 'light' }] })).body.error.code).toBe('FLOW_OUTSIDE_PERIOD');
    expect((await c.post('/period-entries', { startDate: '2026-02-30' })).status).toBe(400);
  });

  it('the database blocks any write to confirmed records from the prediction engine (FR-PRED-07)', async () => {
    const c = await signedInUser(app);
    await expect(
      prisma.asPredictionEngine((tx) => tx.periodEntry.create({ data: { ownerUserId: c.userId, startDate: new Date('2026-01-01'), timezone: 'UTC' } })),
    ).rejects.toThrow(/PREDICTION_WRITE_FORBIDDEN/);
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(0);
  });

  it('predictions are separate, explainable estimates and never create confirmed rows', async () => {
    const c = await signedInUser(app);
    const empty = await c.get('/predictions/period').expect(200);
    expect(empty.body.data.status).toBe('abstained');
    expect(empty.body.data.disclaimer).toMatch(/not be used as contraception/);

    const start = daysAgo(28 * 4 + 6);
    for (let i = 0; i < 5; i++) await c.post('/period-entries', { startDate: addDays(start, i * 28), endDate: addDays(start, i * 28 + 4) }).expect(201);
    const before = await prisma.periodEntry.count({ where: { ownerUserId: c.userId } });
    const p = (await c.post('/predictions/recalculate').expect(200)).body.data;
    expect(p.status).toBe('estimate');
    expect(p.rangeStart < p.rangeEnd).toBe(true);
    expect(['low', 'moderate', 'high']).toContain(p.confidence);
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(before);

    const exp = (await c.get(`/predictions/${p.id}/explanation`).expect(200)).body.data;
    expect(exp.cyclesUsed).toHaveLength(4);
    expect(exp.methodVersion).toBe('cycle-median-v1');

    // Deterministic & idempotent: same inputs reuse the same run.
    const again = (await c.post('/predictions/recalculate').expect(200)).body.data;
    expect(again.id).toBe(p.id);

    // Calendar: estimated days are typed separately from confirmed days.
    const cal = (await c.get(`/cycles/calendar?from=${daysAgo(130)}&to=${addDays(daysAgo(0), 40)}`).expect(200)).body.data;
    const kinds = new Set(cal.items.map((i: { kind: string }) => i.kind));
    expect(kinds.has('confirmed_period')).toBe(true);
    expect(kinds.has('estimated_period')).toBe(true);
    expect(cal.items.filter((i: { kind: string; status: string }) => i.kind === 'estimated_period').every((i: { status: string }) => i.status === 'estimated')).toBe(true);

    // "My period started" from an estimate is a NEW user-confirmed entry; the run is untouched.
    const confirmed = await c.post('/period-entries', { startDate: daysAgo(1), source: 'from_estimate_prompt' }).expect(201);
    expect(confirmed.body.data.source).toBe('from_estimate_prompt');
    expect(await prisma.predictionRun.findUnique({ where: { id: p.id } })).not.toBeNull();
    const latest = (await c.get('/predictions/period').expect(200)).body.data;
    expect(latest.id).not.toBe(p.id); // late correction triggered a new run
  });

  it('derives cycle history from confirmed entries only', async () => {
    const c = await signedInUser(app);
    await c.post('/period-entries', { startDate: daysAgo(70), endDate: daysAgo(66) });
    await c.post('/period-entries', { startDate: daysAgo(37), endDate: daysAgo(33) });
    const cycles = (await c.get('/cycles').expect(200)).body.data;
    expect(cycles[1].lengthDays).toBe(33);
    expect(cycles[0].lengthDays).toBeNull();
    expect(cycles[1].periodLengthDays).toBe(5);
  });

  it('changing timezone never shifts stored local dates (FR-PROF-02, DST-safe storage)', async () => {
    const c = await signedInUser(app, { timezone: 'Europe/London' });
    const e = (await c.post('/period-entries', { startDate: '2026-03-29' }).expect(201)).body.data; // UK DST change day
    await c.patch('/me', { timezone: 'Pacific/Auckland' }).expect(200);
    const again = (await c.get(`/period-entries/${e.id}`).expect(200)).body.data;
    expect(again.startDate).toBe('2026-03-29');
    expect(again.timezone).toBe('Europe/London');
  });

  it('timed symptom entries convert local time to UTC across DST', async () => {
    const c = await signedInUser(app, { timezone: 'Europe/London' });
    const defs = (await c.get('/symptom-definitions').expect(200)).body.data;
    const s = (await c.post('/symptoms', { symptomDefinitionId: defs[0].id, localDate: '2026-03-29', time: '02:30', severity: 3 }).expect(201)).body.data;
    expect(s.occurredAt).toBe('2026-03-29T01:30:00.000Z');
    expect(s.localDate).toBe('2026-03-29');
  });

  it('prediction service API is read-only toward PeriodEntry', () => {
    const svc = app.get(PredictionsService) as unknown as Record<string, unknown>;
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(svc)).filter((n) => /period/i.test(n) && /create|update|delete|confirm/i.test(n))).toEqual([]);
  });
});

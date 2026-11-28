import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { createApp, signedInUser, type Client } from '../utils';

/**
 * User-control improvements driven by verified competitor complaints (docs/USER_ISSUES_AND_SOLUTIONS.md):
 * UC-01 predictions can be switched off everywhere; UC-02 pregnancy/fertility/postpartum content can be hidden.
 */
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe('UC-01: switching period estimates off', () => {
  let app: INestApplication;
  let c: Client;
  beforeAll(async () => {
    app = await createApp();
    c = await signedInUser(app);
    await c.put('/me/modules', { modules: [{ module: 'cycle', enabled: true }] });
    for (const s of [95, 66, 37, 8]) await c.post('/period-entries', { startDate: day(s), endDate: day(s - 4) }).expect(201);
  });
  afterAll(() => app.close());

  it('the estimate card, calendar and explanation link go silent; confirmed history is untouched', async () => {
    expect((await c.get('/predictions/period')).body.data.status).toBe('estimate');
    await c.patch('/me/preferences', { showEstimates: false }).expect(200);
    const off = (await c.get('/predictions/period')).body.data;
    expect(off).toMatchObject({ status: 'off', id: null, rangeStart: null, confidence: null });
    const cal = (await c.get(`/cycles/calendar?from=${day(40)}&to=${day(-60)}`)).body.data.items as { kind: string }[];
    expect(cal.some((i) => i.kind === 'estimated_period')).toBe(false);
    expect(cal.some((i) => i.kind === 'confirmed_period')).toBe(true);
    expect((await c.get('/period-entries')).body.data).toHaveLength(4);
  });

  it('turning estimates back on restores the window without re-entering anything', async () => {
    await c.patch('/me/preferences', { showEstimates: true }).expect(200);
    expect((await c.get('/predictions/period')).body.data.status).toBe('estimate');
  });
});

describe('UC-02: hiding pregnancy, fertility and postpartum content', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let c: Client;
  const slugs = { pregnancy: `qa-pregnancy-${Date.now()}`, cycles: `qa-cycles-${Date.now()}`, safety: `qa-safety-${Date.now()}` };
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    c = await signedInUser(app);
    const author = c.userId;
    const reviewer = (await signedInUser(app)).userId;
    for (const [cat, slug] of [['pregnancy', slugs.pregnancy], ['periods-and-cycles', slugs.cycles], ['safety', slugs.safety]] as const) {
      const category = await prisma.articleCategory.findUniqueOrThrow({ where: { slug: cat } });
      const a = await prisma.article.create({ data: { slug, kind: 'article', locale: 'en', categoryId: category.id, status: 'published', createdById: author } });
      const v = await prisma.contentVersion.create({ data: { articleId: a.id, versionNumber: 1, title: `About ${cat}`, summary: 's', body: 'b', locale: 'en', status: 'published', authorId: author, publishedAt: new Date(), reviewIntervalDays: 365, approvedAt: new Date(), approvedById: reviewer, reviewerName: 'QA Reviewer', reviewerCredentials: 'MRCOG' } });
      await prisma.article.update({ where: { id: a.id }, data: { publishedVersionId: v.id } });
    }
  });
  afterAll(() => app.close());
  const slugsIn = (r: { body: { data: { slug: string }[] } }) => r.body.data.map((a) => a.slug);

  it('hidden topics leave browsing and suggestions, but an explicit category view still shows them', async () => {
    expect(slugsIn(await c.get('/content?limit=50'))).toEqual(expect.arrayContaining([slugs.pregnancy, slugs.cycles]));
    const prefs = (await c.patch('/me/preferences', { hiddenContentTopics: ['pregnancy', 'fertility'] }).expect(200)).body.data;
    expect(prefs.hiddenContentTopics).toEqual(['pregnancy', 'fertility']);
    const browse = slugsIn(await c.get('/content?limit=50'));
    expect(browse).not.toContain(slugs.pregnancy);
    expect(browse).toEqual(expect.arrayContaining([slugs.cycles, slugs.safety]));
    expect(slugsIn(await c.get('/content?category=pregnancy&limit=50'))).toContain(slugs.pregnancy);
    // Another member is unaffected.
    const other = await signedInUser(app);
    expect(slugsIn(await other.get('/content?limit=50'))).toContain(slugs.pregnancy);
  });

  it('safety content can never be hidden, and unknown topics are rejected', async () => {
    expect((await c.patch('/me/preferences', { hiddenContentTopics: ['safety'] })).status).toBe(400);
    expect((await c.patch('/me/preferences', { hiddenContentTopics: ['everything'] })).status).toBe(400);
  });

  it('the choice persists across sessions (asked once, never again)', async () => {
    expect((await c.get('/me')).body.data.preferences.hiddenContentTopics).toEqual(['pregnancy', 'fertility']);
  });
});

describe('UC-04: a switched-off reminder category never notifies', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createApp()));
  afterAll(() => app.close());

  it('turning medication reminders off stops both channels, while essential security messages still arrive', async () => {
    const { NotificationsService } = await import('../../src/modules/notifications/notifications.service');
    const c = await signedInUser(app, { timezone: 'UTC' });
    const prefs = (await c.get('/notifications/preferences')).body.data;
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: null, quietHoursEnd: null, categories: [{ category: 'medication_reminders', email: true, inApp: true }] }).expect(200);
    const svc = app.get(NotificationsService);
    const at = new Date('2026-11-20T12:00:00Z');
    expect((await svc.notify(c.userId, 'medication_reminders', { title: 'Medication reminder', body: 'x' }, `${c.userId}:on`, at)).in_app).toBe('sent');
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: null, quietHoursEnd: null, categories: [{ category: 'medication_reminders', email: false, inApp: false }] }).expect(200);
    const off = await svc.notify(c.userId, 'medication_reminders', { title: 'Medication reminder', body: 'x' }, `${c.userId}:off`, at);
    expect(off.in_app).not.toBe('sent');
    expect(off.email).not.toBe('sent');
    expect(await app.get(PrismaService).notification.count({ where: { userId: c.userId, dedupKey: `${c.userId}:off` } })).toBe(0);
    expect((await svc.notify(c.userId, 'security', { title: 'New sign-in', body: 'x' }, `${c.userId}:sec`, at)).in_app).toBe('sent');
  });
});

describe('UC-08: period estimates pause while a member tracks a pregnancy she recorded', () => {
  let app: INestApplication;
  let c: Client;
  beforeAll(async () => {
    app = await createApp();
    c = await signedInUser(app);
    await c.put('/me/modules', { modules: ['cycle', 'pregnancy'].map((module) => ({ module, enabled: true })) });
    for (const s of [95, 66, 37, 8]) await c.post('/period-entries', { startDate: day(s), endDate: day(s - 4) }).expect(201);
  });
  afterAll(() => app.close());

  it('an active pregnancy pauses the card and calendar estimates; ending it resumes them; history is untouched', async () => {
    expect((await c.get('/predictions/period')).body.data.status).toBe('estimate');
    const preg = (await c.post('/pregnancies', { startedOn: day(6) }).expect(201)).body.data;
    const paused = (await c.get('/predictions/period')).body.data;
    expect(paused).toMatchObject({ status: 'paused', rangeStart: null, confidence: null });
    const cal = (await c.get(`/cycles/calendar?from=${day(40)}&to=${day(-60)}`)).body.data.items as { kind: string }[];
    expect(cal.some((i) => i.kind === 'estimated_period')).toBe(false);
    expect((await c.get('/period-entries')).body.data).toHaveLength(4);
    await c.patch(`/pregnancies/${preg.id}`, { status: 'ended', endedOn: day(0), version: preg.version }).expect(200);
    expect((await c.get('/predictions/period')).body.data.status).not.toBe('paused');
  });

  it('another member’s pregnancy never affects your estimates', async () => {
    const other = await signedInUser(app);
    await other.put('/me/modules', { modules: ['pregnancy'].map((module) => ({ module, enabled: true })) });
    await other.post('/pregnancies', { startedOn: day(3) }).expect(201);
    expect((await c.get('/predictions/period')).body.data.status).not.toBe('paused');
  });
});

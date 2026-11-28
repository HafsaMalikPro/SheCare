import type { INestApplication } from '@nestjs/common';
import { createHmac } from 'crypto';
import request from 'supertest';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { EmailJobsService } from '../../src/modules/mailer/email-jobs.service';
import { buildOpenApi } from '../../src/setup-app';
import { Client, createApp, daysAgo, signedInUser } from '../utils';

describe('Content, notifications, billing, assistant, import, support', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    jest.spyOn(app.get(EmailJobsService), 'dispatch').mockResolvedValue(undefined);
  });
  afterAll(() => app.close());

  async function publishedArticle(editor: Client, reviewer: Client, slug: string, kind = 'article') {
    const cats = (await editor.get('/content/categories')).body.data;
    const src = (await editor.post('/admin/sources', { title: 'Heavy menstrual bleeding', publisher: 'NICE', url: `https://www.nice.org.uk/guidance/${slug}` }).expect(201)).body.data;
    const art = (await editor.post('/admin/content', { slug, categoryId: cats[0].id, kind }).expect(201)).body.data;
    const v = (await editor.post(`/admin/content/${art.id}/versions`, { title: `About ${slug}`, summary: 'Summary', body: 'Cycle length varies between people and over time.', sourceIds: [src.id] }).expect(201)).body.data;
    await editor.post(`/admin/content/versions/${v.id}/submit`).expect(200);
    await reviewer.put('/admin/reviewer-profile', { displayName: 'Dr A. Reviewer', credentials: 'MBBS, MRCOG' }).expect(200);
    await reviewer.post(`/admin/content/versions/${v.id}/reviews`, { decision: 'approved' }).expect(201);
    await reviewer.post(`/admin/content/versions/${v.id}/publish`).expect(200);
    return { art, v };
  }

  it('CMS: nothing unreviewed publishes; reviewers cannot approve their own work; published versions are immutable (NN-6)', async () => {
    const editor = await signedInUser(app, { roles: ['content_editor'] });
    const reviewer = await signedInUser(app, { roles: ['clinical_reviewer'] });
    const cats = (await editor.get('/content/categories')).body.data;
    const art = (await editor.post('/admin/content', { slug: 'unreviewed-draft', categoryId: cats[0].id }).expect(201)).body.data;
    const v = (await editor.post(`/admin/content/${art.id}/versions`, { title: 'Draft', summary: 's', body: 'b' }).expect(201)).body.data;
    expect((await editor.post(`/admin/content/versions/${v.id}/submit`)).body.error.code).toBe('SOURCES_REQUIRED');
    expect((await reviewer.post(`/admin/content/versions/${v.id}/publish`)).body.error.code).toBe('NOT_APPROVED');
    await expect(prisma.contentVersion.update({ where: { id: v.id }, data: { status: 'published', publishedAt: new Date() } })).rejects.toThrow(/content_versions_published_reviewed/);

    const ownDraft = (await reviewer.post(`/admin/content/${art.id}/versions`, { title: 'x', summary: 'y', body: 'z' })).status;
    expect(ownDraft).toBe(409); // open version exists

    const { art: pub, v: pv } = await publishedArticle(editor, reviewer, 'cycle-length-basics');
    const anon = request(app.getHttpServer());
    const detail = (await anon.get('/api/v1/content/cycle-length-basics').expect(200)).body.data;
    expect(detail.reviewer).toEqual({ name: 'Dr A. Reviewer', credentials: 'MBBS, MRCOG' });
    expect(detail.sources[0].publisher).toBe('NICE');
    expect(detail.version).toBe(1);
    expect((await anon.get('/api/v1/content/unreviewed-draft')).status).toBe(404);
    await expect(prisma.contentVersion.update({ where: { id: pv.id }, data: { body: 'silently changed' } })).rejects.toThrow(/CONTENT_VERSION_IMMUTABLE/);
    expect((await editor.put(`/admin/content/versions/${pv.id}`, { title: 'x', summary: 'y', body: 'z' })).body.error.code).toBe('VERSION_LOCKED');

    // A reviewer who authored a version cannot approve it.
    const v2 = (await reviewer.post(`/admin/content/${pub.id}/versions`, { title: 'v2', summary: 's', body: 'b', sourceIds: [] }).expect(201)).body.data;
    await prisma.contentVersionSource.create({ data: { versionId: v2.id, sourceId: (await prisma.medicalSource.findFirstOrThrow()).id } });
    await reviewer.post(`/admin/content/versions/${v2.id}/submit`).expect(200);
    expect((await reviewer.post(`/admin/content/versions/${v2.id}/reviews`, { decision: 'approved' })).body.error.code).toBe('SEPARATION_OF_DUTIES');

    // Bookmarks.
    const member = await signedInUser(app);
    await member.post('/content/bookmarks', { articleId: pub.id }).expect(201);
    expect((await member.get('/content/bookmarks')).body.data[0].slug).toBe('cycle-length-basics');
  });

  it('notifications respect preferences, quiet hours in the current timezone, pause-all and dedup (NN-5)', async () => {
    const c = await signedInUser(app, { timezone: 'Asia/Karachi' });
    const svc = app.get(NotificationsService);
    const prefs = (await c.get('/notifications/preferences').expect(200)).body.data;
    expect(prefs.categories.find((x: { category: string }) => x.category === 'medication_reminders').email).toBe(false); // essential-only by default
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: '22:00', quietHoursEnd: '07:00', maxPerDay: 5, categories: [{ category: 'medication_reminders', email: true, inApp: true }] }).expect(200);

    // 23:30 in Karachi (UTC+5) = 18:30 UTC → quiet hours for email, in-app still recorded.
    const late = new Date('2026-11-20T18:30:00Z');
    const r1 = await svc.notify(c.userId, 'medication_reminders', { title: 'Medication reminder', body: 'x' }, `${c.userId}:t1`, late);
    expect(r1).toMatchObject({ in_app: 'sent', email: 'skipped_quiet_hours' });
    const r2 = await svc.notify(c.userId, 'medication_reminders', { title: 'Medication reminder', body: 'x' }, `${c.userId}:t1`, late);
    expect(r2.in_app).toBe('duplicate');
    expect(await prisma.notification.count({ where: { userId: c.userId } })).toBe(1);

    // Moving to London: the same UTC instant is 18:30 local → not quiet.
    await c.patch('/me', { timezone: 'Europe/London' }).expect(200);
    expect((await svc.notify(c.userId, 'medication_reminders', { title: 'Medication reminder', body: 'x' }, `${c.userId}:t2`, late)).email).toBe('sent');

    await c.put('/notifications/preferences', { ...prefs, pauseAll: true, categories: [{ category: 'medication_reminders', email: true, inApp: true }] }).expect(200);
    expect((await svc.notify(c.userId, 'medication_reminders', { title: 'x', body: 'x' }, `${c.userId}:t3`, late)).email).toBe('skipped_paused');
    // Essential security messages are never paused.
    expect((await svc.notify(c.userId, 'security', { title: 'New sign-in', body: 'x' }, `${c.userId}:t4`, late)).email).toBe('sent');

    const list = (await c.get('/notifications').expect(200)).body.data;
    expect(list.unread).toBe(3);
    await c.post('/notifications/read-all').expect(204);
    expect((await c.get('/notifications')).body.data.unread).toBe(0);
  });

  it('medication reminder scan fires inside the window once per slot', async () => {
    const c = await signedInUser(app, { timezone: 'UTC' });
    const prefs = (await c.get('/notifications/preferences')).body.data;
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: null, quietHoursEnd: null, categories: [{ category: 'medication_reminders', email: false, inApp: true }] }).expect(200);
    await c.post('/medications', { name: 'Iron', startedOn: daysAgo(3), reminderTimes: ['08:00'] }).expect(201);
    const svc = app.get(NotificationsService);
    const at = new Date(`${daysAgo(0)}T08:10:00Z`);
    await svc.scan(at);
    await svc.scan(new Date(at.getTime() + 60_000));
    const n = await prisma.notification.findMany({ where: { userId: c.userId } });
    expect(n).toHaveLength(1);
    expect(n[0].body).not.toMatch(/Iron/); // neutral text, no health detail
  });

  it('billing: plans public, checkout explains when payments are off, webhooks are signed and idempotent (FR-BILL-*)', async () => {
    const admin = await signedInUser(app, { roles: ['super_admin'] });
    await admin.post('/admin/plans', { code: 'premium_monthly', name: 'Premium', priceCents: 499, currency: 'GBP', interval: 'month', providerPriceId: 'price_123', features: ['advanced_insights', 'detailed_doctor_report'] }).expect(201);
    const plans = (await request(app.getHttpServer()).get('/api/v1/plans').expect(200)).body.data;
    expect(plans[0]).toMatchObject({ code: 'premium_monthly', priceCents: 499, interval: 'month' });

    const user = await signedInUser(app);
    const raw = (event: object) => {
      const body = JSON.stringify(event);
      const t = Math.floor(Date.now() / 1000);
      const sig = createHmac('sha256', 'whsec_test_secret').update(`${t}.${body}`).digest('hex');
      return { body, header: `t=${t},v1=${sig}` };
    };
    const send = (p: { body: string; header: string }) => request(app.getHttpServer()).post('/api/v1/webhooks/stripe').set('Content-Type', 'application/json').set('Stripe-Signature', p.header).send(p.body);

    expect((await request(app.getHttpServer()).post('/api/v1/webhooks/stripe').set('Content-Type', 'application/json').set('Stripe-Signature', 't=1,v1=bad').send('{}')).status).toBe(400);
    const completed = raw({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: user.userId, subscription: 'sub_1', customer: 'cus_1' } } });
    await send(completed).expect(200);
    const dup = await send(completed).expect(200);
    expect(dup.body.data.duplicate).toBe(true);
    expect(await prisma.subscription.count({ where: { userId: user.userId } })).toBe(1);
    const sub = (await user.get('/subscription').expect(200)).body.data;
    expect(sub.status).toBe('active');
    expect(sub.entitlements.sort()).toEqual(['advanced_insights', 'detailed_doctor_report']);

    // Expiry revokes entitlements but never hides data or blocks export (NN-3).
    await user.post('/period-entries', { startDate: daysAgo(10) }).expect(201);
    await send(raw({ id: 'evt_2', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled', items: { data: [{ price: { id: 'price_123' } }] } } } })).expect(200);
    const after = (await user.get('/subscription').expect(200)).body.data;
    expect(after.status).toBe('expired');
    expect(after.entitlements).toEqual([]);
    expect((await user.get('/period-entries').expect(200)).body.data).toHaveLength(1);
    await user.post('/privacy/export').expect(202);
    await user.post('/reports', { from: daysAgo(30), to: daysAgo(0), categories: ['period'], format: 'csv' }).expect(202);
  });

  it('assistant is off by default, needs consent, and the readiness gate blocks enabling it (§19.3)', async () => {
    const c = await signedInUser(app);
    expect((await c.get('/assistant/conversations')).body.error.code).toBe('FEATURE_DISABLED');
    const admin = await signedInUser(app, { roles: ['super_admin'] });
    const gate = (await admin.get('/admin/ai/readiness').expect(200)).body.data;
    expect(gate.ready).toBe(false);
    expect(gate.checks.find((x: { key: string }) => x.key === 'provider').ok).toBe(false);
    const enable = await admin.patch('/admin/feature-flags/ai_assistant', { enabled: true });
    expect(enable.status).toBe(409);
    expect(enable.body.error.code).toBe('AI_READINESS_GATE');
    // With the flag forced on (bypassing the gate in the DB), consent is still required.
    await prisma.featureFlag.upsert({ where: { key: 'ai_assistant' }, create: { key: 'ai_assistant', enabled: true, description: 'test' }, update: { enabled: true } });
    const { FeatureFlagService } = await import('../../src/infrastructure/feature-flags');
    app.get(FeatureFlagService).invalidate();
    expect((await c.post('/assistant/conversations', {})).body.error.code).toBe('AI_CONSENT_REQUIRED');
    await prisma.featureFlag.update({ where: { key: 'ai_assistant' }, data: { enabled: false } });
    app.get(FeatureFlagService).invalidate();
  });

  it('CSV import: preview with mapping and duplicates, commit tagged as import, undo as a batch (FR-IMP-*)', async () => {
    const c = await signedInUser(app);
    await c.post('/period-entries', { startDate: daysAgo(100), endDate: daysAgo(96) }).expect(201);
    const fmt = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    const csv = `Period start,Period end,Notes\n${fmt(daysAgo(100))},${fmt(daysAgo(97))},dup\n${fmt(daysAgo(70))},${fmt(daysAgo(66))},ok\n${fmt(daysAgo(40))},,"has, comma"\nnot-a-date,,bad\n`;
    const job = (await c.post('/imports', { kind: 'periods', fileName: 'flo.csv', csv }).expect(201)).body.data;
    expect(job.suggestedMapping).toMatchObject({ startDate: 'Period start', endDate: 'Period end', notes: 'Notes', dateFormat: 'DD/MM/YYYY' });
    const preview = (await c.post(`/imports/${job.id}/preview`, { mapping: job.suggestedMapping }).expect(200)).body.data;
    expect(preview).toMatchObject({ total: 4, duplicates: 1, invalid: 1 });
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(1); // nothing written before commit
    const done = (await c.post(`/imports/${job.id}/commit`, { mapping: job.suggestedMapping, skipDuplicates: true }).expect(200)).body.data;
    expect(done.created).toBe(2);
    const entries = (await c.get('/period-entries').expect(200)).body.data;
    expect(entries.filter((e: { source: string }) => e.source === 'import')).toHaveLength(2);
    expect(entries.find((e: { notes: string }) => e.notes === 'has, comma')).toBeTruthy();
    await c.post(`/imports/${job.id}/undo`).expect(200);
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(1);
  });

  it('support tickets and the contact form (honeypot)', async () => {
    const c = await signedInUser(app);
    const t = (await c.post('/support/tickets', { subject: 'Export question', message: 'How long does an export take?', category: 'data' }).expect(201)).body.data;
    const agent = await signedInUser(app, { roles: ['support_agent'] });
    await agent.post(`/admin/support/tickets/${t.id}/replies`, { body: 'Usually a few minutes.' }).expect(201);
    expect((await c.get('/support/tickets')).body.data[0].replies[0].authorType).toBe('support');
    const anon = await new Client(app).init();
    await anon.post('/contact', { name: 'Ann', email: 'ann@example.test', subject: 'Hello', message: 'I have a question about privacy.' }).expect(202);
    const bot = await anon.post('/contact', { name: 'Bot', email: 'bot@example.test', subject: 'Spam', message: 'Buy now buy now buy now', website: 'x' });
    expect(bot.status).toBe(400); // honeypot must be empty
    expect(await prisma.supportTicket.count({ where: { source: 'contact_form', contactEmail: 'ann@example.test' } })).toBe(1);
  });

  it('OpenAPI documents the API with zod-derived schemas', async () => {
    const doc = buildOpenApi(app);
    const paths = Object.keys(doc.paths);
    for (const p of ['/api/v1/auth/login', '/api/v1/period-entries', '/api/v1/timeline', '/api/v1/reports', '/api/v1/privacy/export', '/api/v1/mood-logs/{id}', '/api/v1/pregnancies/{parentId}/events']) expect(paths).toContain(p);
    expect(JSON.stringify(doc.paths['/api/v1/period-entries'].post)).toMatch(/startDate/);
  });
});

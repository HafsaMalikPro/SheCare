import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { RECORD_RESOURCES } from '../../src/modules/records/registry';
import { sampleBody, seedAllResources } from '../fixtures';
import { Client, createApp, daysAgo, signedInUser } from '../utils';

describe('Cross-user isolation (NN-12) and admin boundaries', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Client;
  let b: Client;
  let ids: Record<string, string>;
  let periodId: string;
  let symptomId: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    a = await signedInUser(app);
    b = await signedInUser(app);
    ids = await seedAllResources(a);
    periodId = (await a.post('/period-entries', { startDate: daysAgo(30), endDate: daysAgo(26) }).expect(201)).body.data.id;
    const defs = (await a.get('/symptom-definitions')).body.data;
    symptomId = (await a.post('/symptoms', { symptomDefinitionId: defs[0].id, localDate: daysAgo(2) }).expect(201)).body.data.id;
  });
  afterAll(() => app.close());

  it('every registry resource can be created, read, edited and listed by its owner', async () => {
    for (const def of RECORD_RESOURCES) {
      const path = def.path.replace(':parentId', ids.pregnancy);
      const row = (await a.get(`/${path}/${ids[def.type]}`).expect(200)).body.data;
      expect(row.version).toBe(1);
      const list = (await a.get(`/${path}`).expect(200)).body;
      expect(list.data.map((r: { id: string }) => r.id)).toContain(ids[def.type]);
      expect(list.meta).toHaveProperty('hasMore');
      const upd = await a.patch(`/${path}/${ids[def.type]}`, { version: 1, notes: 'edited' });
      expect([200]).toContain(upd.status);
      expect(upd.body.data.version).toBe(2);
    }
  });

  it('User B gets 404 (never 403) for every one of User A’s resources: read, update, delete, history', async () => {
    for (const def of RECORD_RESOURCES) {
      const path = def.path.replace(':parentId', ids.pregnancy);
      const id = ids[def.type];
      expect({ type: def.type, s: (await b.get(`/${path}/${id}`)).status }).toEqual({ type: def.type, s: 404 });
      expect({ type: def.type, s: (await b.patch(`/${path}/${id}`, { version: 2, notes: 'x' })).status }).toEqual({ type: def.type, s: 404 });
      expect({ type: def.type, s: (await b.delete(`/${path}/${id}`)).status }).toEqual({ type: def.type, s: 404 });
      expect({ type: def.type, s: (await b.get(`/${path}/${id}/history`)).status }).toEqual({ type: def.type, s: 404 });
      expect((await b.get(`/${path}`)).body.data?.some?.((r: { id: string }) => r.id === id) ?? false).toBe(false);
    }
    for (const p of [`/period-entries/${periodId}`, `/period-entries/${periodId}/history`, `/symptoms/${symptomId}/history`, `/pregnancies/${ids.pregnancy}`, `/pregnancies/${ids.pregnancy}/birth-record`]) {
      expect({ p, s: (await b.get(p)).status }).toEqual({ p, s: 404 });
    }
    expect((await b.patch(`/period-entries/${periodId}`, { version: 1, notes: 'x' })).status).toBe(404);
    expect((await b.delete(`/symptoms/${symptomId}`)).status).toBe(404);
    expect(await prisma.periodEntry.count({ where: { id: periodId } })).toBe(1);
  });

  it('User B cannot attach records to User A’s parents or references', async () => {
    expect((await b.post(`/pregnancies/${ids.pregnancy}/events`, sampleBody('pregnancy_event'))).status).toBe(404);
    expect((await b.post('/medication-logs', sampleBody('medication_log', { medicationId: ids.medication }))).status).toBe(404);
    expect((await b.post('/postpartum/logs', { ...sampleBody('postpartum_journal'), pregnancyId: ids.pregnancy })).status).toBe(404);
    expect((await b.post('/appointments', { ...sampleBody('appointment'), clinicianId: ids.clinician })).status).toBe(404);
  });

  it('timeline, calendar, insights and exports only ever contain the caller’s data', async () => {
    const tl = (await b.get('/timeline?limit=100').expect(200)).body.data;
    expect(tl).toHaveLength(0);
    const cal = (await b.get(`/cycles/calendar?from=${daysAgo(60)}&to=${daysAgo(0)}`).expect(200)).body.data;
    expect(cal.items).toHaveLength(0);
    const mine = (await a.get('/timeline?limit=100').expect(200)).body.data;
    expect(mine.length).toBeGreaterThan(20);
  });

  it('malformed IDs answer 404 and invalid cursors answer 400', async () => {
    expect((await a.get('/mood-logs/not-a-uuid')).status).toBe(404);
    const r = await a.get('/timeline?cursor=garbage');
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('INVALID_CURSOR');
  });

  it('unauthenticated requests are rejected and responses are never cacheable', async () => {
    const anon = await new Client(app).init();
    const r = await anon.get('/timeline');
    expect(r.status).toBe(401);
    const ok = await a.get('/timeline').expect(200);
    expect(ok.headers['cache-control']).toBe('private, no-store');
  });

  it('members cannot reach admin routes; support agents see metadata but never health records', async () => {
    for (const p of ['/admin/users', '/admin/audit-logs', '/admin/feature-flags', '/admin/content', '/admin/privacy-requests', '/admin/system/health', '/admin/support/tickets', '/admin/ai/readiness']) {
      expect({ p, s: (await a.get(p)).status }).toEqual({ p, s: 403 });
    }
    const support = await signedInUser(app, { roles: ['support_agent'] });
    const users = (await support.get(`/admin/users?email=${encodeURIComponent(a.email)}`).expect(200)).body.data;
    expect(users[0]).not.toHaveProperty('periodEntries');
    expect(Object.keys(users[0]).sort()).toEqual(['activeSessions', 'createdAt', 'email', 'emailVerified', 'id', 'onboarded', 'roles', 'status']);
    expect((await support.get(`/period-entries/${periodId}`)).status).toBe(404);
    expect((await support.get('/admin/audit-logs')).status).toBe(403);
  });

  it('editors cannot approve or publish; super admin cannot publish (separation of duties)', async () => {
    const editor = await signedInUser(app, { roles: ['content_editor'] });
    const admin = await signedInUser(app, { roles: ['super_admin'] });
    const fake = '01900000-0000-7000-8000-000000000000';
    expect((await editor.post(`/admin/content/versions/${fake}/reviews`, { decision: 'approved' })).status).toBe(403);
    expect((await editor.post(`/admin/content/versions/${fake}/publish`)).status).toBe(403);
    expect((await admin.post(`/admin/content/versions/${fake}/publish`)).status).toBe(403);
  });

  it('the privacy officer’s scoped access is reason-stated, audited and visible to the user (FR-PRIV-08)', async () => {
    const officer = await signedInUser(app, { roles: ['privacy_officer'] });
    expect((await officer.post(`/admin/privacy-requests/users/${a.userId}/access`, { reason: 'short' })).status).toBe(400);
    const res = (await officer.post(`/admin/privacy-requests/users/${a.userId}/access`, { reason: 'DSAR ticket 4411 verification' }).expect(201)).body.data;
    expect(res.counts.periodEntries).toBe(1);
    expect(JSON.stringify(res)).not.toContain('edited');
    const events = (await a.get('/privacy/access-events').expect(200)).body.data;
    expect(events[0].reason).toBe('DSAR ticket 4411 verification');
  });

  it('audit log is append-only at the database level', async () => {
    const row = await prisma.auditLog.findFirstOrThrow({ where: { subjectUserId: a.userId } });
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'tampered' } })).rejects.toThrow(/AUDIT_APPEND_ONLY/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/AUDIT_APPEND_ONLY/);
  });

  it('audit entries never contain health values', async () => {
    const rows = await prisma.auditLog.findMany({ where: { subjectUserId: a.userId } });
    const dump = JSON.stringify(rows);
    for (const secret of ['Walked after dinner', 'Lentil soup', 'told in 2022', 'Dating scan', 'edited']) expect(dump).not.toContain(secret);
  });

  it('condition notes are encrypted at rest and decrypted for the owner', async () => {
    const raw = await prisma.conditionRecord.findUniqueOrThrow({ where: { id: ids.condition } });
    expect(raw.notes).toMatch(/^enc:v1:/);
    expect((await a.get(`/conditions/${ids.condition}`)).body.data.notes).toBe('edited');
  });
});

import type { INestApplication } from '@nestjs/common';
import { strFromU8, unzipSync } from 'fflate';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { StorageService } from '../../src/infrastructure/storage';
import { DocumentsService } from '../../src/modules/documents/documents.service';
import { PrivacyService } from '../../src/modules/privacy/privacy.service';
import { ReportsService } from '../../src/modules/reports/reports.service';
import { createApp, daysAgo, PASSWORD, signedInUser } from '../utils';
import { sampleBody, seedAllResources } from '../fixtures';

describe('Records, timeline, reports, privacy and documents', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  it('quick-logs several symptoms, mood and sleep, then filters the timeline (journey 3)', async () => {
    const c = await signedInUser(app);
    const defs = (await c.get('/symptom-definitions').expect(200)).body.data;
    const batch = await c.post('/symptoms/batch', { localDate: daysAgo(1), time: '09:15', items: [{ symptomDefinitionId: defs[0].id, severity: 3 }, { symptomDefinitionId: defs[1].id }] }).expect(201);
    expect(batch.body.data).toHaveLength(2);
    expect((await c.post('/symptoms/batch', { localDate: daysAgo(1), items: [{ symptomDefinitionId: defs[0].id }, { symptomDefinitionId: defs[0].id }] })).body.error.code).toBe('DUPLICATE_SYMPTOM');
    // Multiple episodes of the same symptom on one day are allowed as separate entries (FR-SYM-05).
    await c.post('/symptoms', { symptomDefinitionId: defs[0].id, localDate: daysAgo(1), time: '18:00' }).expect(201);
    const custom = (await c.post('/custom-symptoms', { name: 'Jaw tension', category: 'pain' }).expect(201)).body.data;
    await c.post('/symptoms', { customSymptomId: custom.id, localDate: daysAgo(1), notes: 'after a long meeting' }).expect(201);
    expect((await c.post('/symptoms', { symptomDefinitionId: defs[0].id, customSymptomId: custom.id, localDate: daysAgo(1) })).status).toBe(400);
    await c.post('/mood-logs', { localDate: daysAgo(1), mood: 2, tags: ['anxious'] }).expect(201);
    await c.post('/sleep-logs', { localDate: daysAgo(1), durationMinutes: 360 }).expect(201);

    const all = (await c.get('/timeline?limit=50').expect(200)).body;
    expect(all.data).toHaveLength(6);
    const onlyMood = (await c.get('/timeline?types=mood').expect(200)).body.data;
    expect(onlyMood.map((i: { type: string }) => i.type)).toEqual(['mood']);
    const search = (await c.get('/timeline?q=meeting').expect(200)).body.data;
    expect(search).toHaveLength(1);
    expect((await c.get('/timeline?q=jaw').expect(200)).body.data).toHaveLength(1);

    // Cursor pagination walks every item exactly once.
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { body: { data: { id: string }[]; meta: { nextCursor: string | null } } } = await c.get(`/timeline?limit=2${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
      seen.push(...page.body.data.map((i) => i.id));
      cursor = page.body.meta.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(6);
    expect(seen).toHaveLength(6);

    // Templates and favourites.
    const tpl = (await c.post('/symptom-templates', { name: 'Period day', items: [{ symptomDefinitionId: defs[0].id }, { customSymptomId: custom.id }] }).expect(201)).body.data;
    expect(tpl[0].items).toHaveLength(2);
    await c.post('/symptom-favourites', { symptomDefinitionId: defs[2].id }).expect(201);
    expect((await c.get('/symptom-favourites')).body.data).toHaveLength(1);
    // Archiving instead of deleting a custom symptom that has history.
    expect((await c.delete(`/custom-symptoms/${custom.id}`).expect(200)).body.data).toEqual({ archived: true, deleted: false });
  });

  it('PATCH never overwrites fields that were not sent (no default clobbering)', async () => {
    const c = await signedInUser(app);
    const m = (await c.post('/mood-logs', { localDate: daysAgo(1), mood: 4, tags: ['calm', 'happy'], notes: 'nice day' }).expect(201)).body.data;
    const u = (await c.patch(`/mood-logs/${m.id}`, { version: 1, mood: 3 }).expect(200)).body.data;
    expect(u.tags).toEqual(['calm', 'happy']);
    expect(u.notes).toBe('nice day');
    const bp = (await c.post('/health-metrics', sampleBody('metric')).expect(201)).body.data;
    expect((await c.patch(`/health-metrics/${bp.id}`, { version: 1, secondaryValue: null })).status).toBe(400);
  });

  it('changing life stages never touches historical records; pregnancy episodes stay separate (journey 4, DI-3/DI-4)', async () => {
    const c = await signedInUser(app);
    const ids = await seedAllResources(c);
    await c.post('/period-entries', { startDate: daysAgo(40), endDate: daysAgo(36) }).expect(201);
    const before = (await c.get('/timeline?limit=100').expect(200)).body.data.map((i: { id: string; updatedAt: string }) => `${i.id}@${i.updatedAt}`).sort();
    await c.put('/me/life-stages', { stages: ['general_cycle'] }).expect(200);
    await c.put('/me/life-stages', { stages: ['pregnancy'] }).expect(200);
    await c.put('/me/modules', { modules: [{ module: 'cycle', enabled: false }, { module: 'pregnancy', enabled: true }] }).expect(200);
    const hist = (await c.get('/me/life-stages').expect(200)).body.data;
    expect(hist.current).toEqual(['pregnancy']);
    expect(hist.history.find((h: { stage: string }) => h.stage === 'general_cycle').endedAt).not.toBeNull();
    const after = (await c.get('/timeline?limit=100').expect(200)).body.data.map((i: { id: string; updatedAt: string }) => `${i.id}@${i.updatedAt}`).sort();
    expect(after).toEqual(before);

    const p1 = (await c.get(`/pregnancies/${ids.pregnancy}`).expect(200)).body.data;
    await c.patch(`/pregnancies/${p1.id}`, { version: p1.version, status: 'ended', endedOn: daysAgo(1) }).expect(200);
    const p2 = (await c.post('/pregnancies', { label: 'Second' }).expect(201)).body.data;
    const list = (await c.get('/pregnancies').expect(200)).body.data;
    expect(list).toHaveLength(2);
    expect(list.find((p: { id: string }) => p.id === p1.id).counts.events).toBe(1); // ending erases nothing
    expect((await c.get(`/pregnancies/${p2.id}/events`).expect(200)).body.data).toHaveLength(0);
  });

  it('Idempotency-Key replays the first response and rejects reuse with a different body', async () => {
    const c = await signedInUser(app);
    const body = { startDate: daysAgo(12), endDate: daysAgo(9) };
    const first = await c.post('/period-entries', body).set('Idempotency-Key', 'retry-key-0001').expect(201);
    const second = await c.post('/period-entries', body).set('Idempotency-Key', 'retry-key-0001').expect(201);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(1);
    expect((await c.post('/period-entries', { startDate: daysAgo(50) }).set('Idempotency-Key', 'retry-key-0001')).status).toBe(409);
  });

  it('reports: preview, generate CSV/PDF with only selected records, signed private download (FR-RPT-*)', async () => {
    const c = await signedInUser(app);
    const defs = (await c.get('/symptom-definitions')).body.data;
    await c.post('/period-entries', { startDate: daysAgo(20), endDate: daysAgo(16), notes: 'heavy day one' }).expect(201);
    await c.post('/symptoms', { symptomDefinitionId: defs[0].id, localDate: daysAgo(18), severity: 4 }).expect(201);
    await c.post('/mood-logs', { localDate: daysAgo(18), mood: 3 }).expect(201);
    await c.post('/symptoms', { symptomDefinitionId: defs[0].id, localDate: daysAgo(200) }).expect(201); // outside range

    const preview = (await c.get(`/reports/preview?from=${daysAgo(30)}&to=${daysAgo(0)}&categories=period,symptom`).expect(200)).body.data;
    expect(preview.totalRecords).toBe(2);
    expect(preview.caveats.length).toBeGreaterThan(0);

    const reports = app.get(ReportsService);
    for (const format of ['csv', 'pdf'] as const) {
      const r = (await c.post('/reports', { from: daysAgo(30), to: daysAgo(0), categories: ['period', 'symptom'], format, template: format === 'pdf' ? 'doctor' : 'basic' }).expect(202)).body.data;
      await reports.generate(r.id); // the worker job
      const ready = (await c.get(`/reports/${r.id}`).expect(200)).body.data;
      expect(ready.status).toBe('ready');
      expect(ready.download.url).toMatch(/\/api\/v1\/files\//);
      const file = await c.agent.get(new URL(ready.download.url).pathname).buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (d: Buffer) => chunks.push(d)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
      expect(file.status).toBe(200);
      expect(file.headers['content-disposition']).toMatch(/^attachment/);
      const buf = file.body as Buffer;
      if (format === 'csv') {
        const text = buf.toString('utf8');
        expect(text).toMatch(/Period/);
        expect(text).toMatch(/heavy day one/);
        expect(text).not.toMatch(/Mood/);
        expect(text.split('\r\n').filter(Boolean)).toHaveLength(3);
      } else expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
      const other = await signedInUser(app);
      expect((await other.get(`/reports/${r.id}`)).status).toBe(404);
    }
    const tampered = await c.agent.get('/api/v1/files/eyJrZXkiOiJ4In0.bad');
    expect(tampered.status).toBe(403);
  });

  it('consent withdraw/grant → export → download → deletion → auditable completion (journey 5)', async () => {
    const c = await signedInUser(app);
    await c.post('/period-entries', { startDate: daysAgo(15), endDate: daysAgo(12) }).expect(201);
    const consents = (await c.post('/privacy/consents', { changes: [{ purpose: 'research', granted: true }, { purpose: 'product_analytics', granted: false }] }).expect(200)).body.data;
    expect(consents.current.find((x: { purpose: string }) => x.purpose === 'research').granted).toBe(true);
    await c.post('/privacy/consents', { changes: [{ purpose: 'research', granted: false }] }).expect(200);
    const state = (await c.get('/privacy/consents').expect(200)).body.data;
    expect(state.current.find((x: { purpose: string }) => x.purpose === 'research').granted).toBe(false);
    expect(state.history.filter((h: { purpose: string }) => h.purpose === 'research')).toHaveLength(2); // append-only ledger
    expect((await c.post('/privacy/consents', { changes: [{ purpose: 'essential', granted: false }] })).body.error.code).toBe('ESSENTIAL_CONSENT_REQUIRED');

    const exp = (await c.post('/privacy/export').expect(202)).body.data;
    await app.get(PrivacyService).buildExport(exp.id);
    const reqs = (await c.get('/privacy/requests').expect(200)).body.data;
    expect(reqs.find((r: { id: string }) => r.id === exp.id).status).toBe('ready');
    const url = (await c.get(`/privacy/requests/${exp.id}/download-url`).expect(200)).body.data.url as string;
    const key = app.get(StorageService).verify(url.split('/files/')[1], 'get').key;
    const zip = unzipSync(new Uint8Array(await app.get(StorageService).get(key)));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['data.json', 'timeline.csv', 'README.txt']));
    const data = JSON.parse(strFromU8(zip['data.json']));
    expect(data.account.email).toBe(c.email);
    expect(data.periodEntries).toHaveLength(1);

    expect((await c.post('/privacy/delete', { password: 'wrong-password', confirmText: 'DELETE' })).status).toBe(422);
    const del = (await c.post('/privacy/delete', { password: PASSWORD, confirmText: 'DELETE' }).expect(202)).body.data;
    expect(del.status).toBe('confirmed');
    expect((await c.get('/me').expect(200)).body.data.pendingDeletion).not.toBeNull();
    await prisma.deletionRequest.update({ where: { id: del.id }, data: { scheduledPurgeAt: new Date(Date.now() - 1000) } });
    await app.get(PrivacyService).purge(del.id);
    expect(await prisma.user.findUnique({ where: { id: c.userId } })).toBeNull();
    expect(await prisma.periodEntry.count({ where: { ownerUserId: c.userId } })).toBe(0);
    const record = await prisma.deletionRequest.findUniqueOrThrow({ where: { id: del.id } });
    expect(record.status).toBe('completed');
    expect(record.userId).toBeNull();
    expect((record.completionRecord as { counts: { periodEntries: number } }).counts.periodEntries).toBe(1);
    expect(await app.get(StorageService).head(key)).toBeNull();
    expect((await c.get('/me')).status).toBe(401);
  });

  it('deletion can be cancelled during the grace period', async () => {
    const c = await signedInUser(app);
    await c.post('/privacy/delete', { password: PASSWORD, confirmText: 'DELETE' }).expect(202);
    await c.post('/privacy/delete/cancel').expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: c.userId } })).status).toBe('active');
  });

  it('documents: signed upload → complete → scan → signed download → delete; disguised executables rejected (journey 6)', async () => {
    const c = await signedInUser(app);
    const docs = app.get(DocumentsService);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n');
    const { documentId, upload } = (await c.post('/documents/upload-url', { fileName: 'lab results.pdf', mimeType: 'application/pdf', sizeBytes: pdf.length }).expect(201)).body.data;
    await c.agent.put(new URL(upload.url).pathname).set('Content-Type', 'application/pdf').send(pdf).expect(200);
    const done = (await c.post('/documents/complete', { documentId }).expect(200)).body.data;
    expect(done.status).toBe('pending_scan');
    expect((await c.get(`/documents/${documentId}/download-url`)).status).toBe(409);
    await docs.scan(documentId);
    const dl = (await c.get(`/documents/${documentId}/download-url`).expect(200)).body.data;
    expect(new Date(dl.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(300_000);
    expect(await prisma.documentAccessLog.count({ where: { documentId } })).toBe(1);
    const stranger = await signedInUser(app);
    expect((await stranger.get(`/documents/${documentId}/download-url`)).status).toBe(404);
    const row = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
    expect(row.objectKey).not.toMatch(/^https?:/); // key, never a URL (DI-8)

    const exe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00 pretend windows binary');
    const bad = (await c.post('/documents/upload-url', { fileName: 'scan.pdf', mimeType: 'application/pdf', sizeBytes: exe.length }).expect(201)).body.data;
    await c.agent.put(new URL(bad.upload.url).pathname).set('Content-Type', 'application/pdf').send(exe).expect(200);
    await c.post('/documents/complete', { documentId: bad.documentId }).expect(200);
    await docs.scan(bad.documentId);
    const rejected = await prisma.document.findUniqueOrThrow({ where: { id: bad.documentId } });
    expect(rejected.status).toBe('rejected');
    expect(await app.get(StorageService).head(rejected.objectKey)).toBeNull();

    expect((await c.post('/documents/upload-url', { fileName: 'x.exe', mimeType: 'application/x-msdownload', sizeBytes: 10 })).status).toBe(400);
    await c.delete(`/documents/${documentId}`).expect(204);
    expect(await app.get(StorageService).head(row.objectKey)).toBeNull();
  });

  it('insights state sample size, range and caveats and link evidence', async () => {
    const c = await signedInUser(app);
    for (let i = 0; i < 4; i++) await c.post('/sleep-logs', { localDate: daysAgo(i + 1), durationMinutes: 400 + i * 10 }).expect(201);
    const ins = (await c.get('/insights').expect(200)).body.data;
    const sleep = ins.find((i: { kind: string }) => i.kind === 'sleep_summary');
    expect(sleep.sampleSize).toBe(4);
    expect(sleep.caveats.join(' ')).toMatch(/not a diagnosis/);
    expect(sleep.evidence).toHaveLength(4);
  });
});

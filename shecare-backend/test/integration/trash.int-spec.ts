import { INestApplication } from '@nestjs/common';
import { FieldCipher } from '../../src/common/crypto';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { TrashService } from '../../src/modules/trash/trash.service';
import { createApp, signedInUser, type Client } from '../utils';

/** UC-03 "Recently deleted": history never silently disappears (docs/USER_ISSUES_AND_SOLUTIONS.md). */
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe('recently deleted (30-day restore)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: Client;
  let b: Client;
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    a = await signedInUser(app);
    b = await signedInUser(app);
    await a.put('/me/modules', { modules: ['cycle', 'medications', 'mood'].map((module) => ({ module, enabled: true })) });
  });
  afterAll(() => app.close());
  const trashFor = async (c: Client, resourceId: string) => ((await c.get('/trash')).body.data as { id: string; resourceId: string; label: string }[]).find((i) => i.resourceId === resourceId);

  it('a deleted record is listed with a readable label and restores with the same id (version bumped)', async () => {
    const mood = (await a.post('/mood-logs', { localDate: day(2), mood: 2, notes: 'Very private words' }).expect(201)).body.data;
    await a.delete(`/mood-logs/${mood.id}`).expect(204);
    expect((await a.get(`/mood-logs/${mood.id}`)).status).toBe(404);
    const item = await trashFor(a, mood.id);
    expect(item?.label).toContain('Mood 2/5');
    const restored = await a.post(`/trash/${item!.id}/restore`).expect(201);
    expect(restored.body.data).toEqual({ resourceType: 'mood', resourceId: mood.id });
    const back = (await a.get(`/mood-logs/${mood.id}`).expect(200)).body.data;
    expect(back).toMatchObject({ id: mood.id, mood: 2, notes: 'Very private words', version: 2 });
    expect(await trashFor(a, mood.id)).toBeUndefined();
    const actions = ((await a.get(`/mood-logs/${mood.id}/history`)).body.data as { action: string }[]).map((h) => h.action);
    expect(actions).toEqual(expect.arrayContaining(['mood.deleted', 'mood.restored']));
  });

  it('a period restores together with its per-day flow; an overlapping restore is refused and stays restorable', async () => {
    const p = (await a.post('/period-entries', { startDate: day(40), endDate: day(37), flows: [{ localDate: day(40), flow: 'heavy' }, { localDate: day(39), flow: 'medium' }] }).expect(201)).body.data;
    await a.delete(`/period-entries/${p.id}`).expect(204);
    const item = (await trashFor(a, p.id))!;
    // Meanwhile the user re-entered that period differently → restoring would overlap.
    const replacement = (await a.post('/period-entries', { startDate: day(39) }).expect(201)).body.data;
    const conflict = await a.post(`/trash/${item.id}/restore`);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('PERIOD_ENTRY_OVERLAP');
    expect(await trashFor(a, p.id)).toBeDefined();
    await a.delete(`/period-entries/${replacement.id}`).expect(204);
    await a.post(`/trash/${item.id}/restore`).expect(201);
    const back = (await a.get(`/period-entries/${p.id}`).expect(200)).body.data;
    expect(back.flows.map((f: { flow: string }) => f.flow).sort()).toEqual(['heavy', 'medium']);
  });

  it('a medication restores with its dose log (cascaded children)', async () => {
    const med = (await a.post('/medications', { name: 'Metformin', dose: '500 mg', startedOn: day(30) }).expect(201)).body.data;
    for (let i = 0; i < 3; i++) await a.post('/medication-logs', { medicationId: med.id, localDate: day(i), status: 'taken' }).expect(201);
    await a.delete(`/medications/${med.id}`).expect(204);
    expect(await prisma.medicationLog.count({ where: { medicationId: med.id } })).toBe(0);
    await a.post(`/trash/${(await trashFor(a, med.id))!.id}/restore`).expect(201);
    expect(await prisma.medicationLog.count({ where: { medicationId: med.id } })).toBe(3);
  });

  it('restoring a child whose parent is gone for good is refused (409) and stays restorable', async () => {
    const med = (await a.post('/medications', { name: 'Iron', startedOn: day(10) }).expect(201)).body.data;
    const log = (await a.post('/medication-logs', { medicationId: med.id, localDate: day(1), status: 'taken' }).expect(201)).body.data;
    await a.delete(`/medication-logs/${log.id}`).expect(204);
    await a.delete(`/medications/${med.id}`).expect(204);
    await a.delete(`/trash/${(await trashFor(a, med.id))!.id}`).expect(204);
    const r = await a.post(`/trash/${(await trashFor(a, log.id))!.id}/restore`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REFERENCE_CONFLICT');
    expect(await trashFor(a, log.id)).toBeDefined();
  });

  it('a snapshot from an older schema is refused with a clear 409 and kept, never half-restored', async () => {
    const m = (await a.post('/mood-logs', { localDate: day(5), mood: 3 }).expect(201)).body.data;
    await a.delete(`/mood-logs/${m.id}`).expect(204);
    const raw = await prisma.deletedRecord.findFirstOrThrow({ where: { resourceId: m.id } });
    const cipher = app.get(FieldCipher);
    const row = JSON.parse(cipher.decrypt(raw.payload)!);
    await prisma.deletedRecord.update({ where: { id: raw.id }, data: { payload: cipher.encrypt(JSON.stringify({ ...row, legacyColumn: 'x' }))! } });
    const r = await a.post(`/trash/${raw.id}/restore`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('TRASH_SNAPSHOT_INCOMPATIBLE');
    expect((await a.get(`/mood-logs/${m.id}`)).status).toBe(404);
    expect(await trashFor(a, m.id)).toBeDefined();
  });

  it('another user can neither see, restore nor purge someone else’s deleted items', async () => {
    const s = (await a.post('/sleep-logs', { localDate: day(1), durationMinutes: 400 }).expect(201)).body.data;
    await a.delete(`/sleep-logs/${s.id}`).expect(204);
    const item = (await trashFor(a, s.id))!;
    expect(await trashFor(b, s.id)).toBeUndefined();
    expect((await b.post(`/trash/${item.id}/restore`)).status).toBe(404);
    expect((await b.delete(`/trash/${item.id}`)).status).toBe(404);
    expect(await trashFor(a, s.id)).toBeDefined();
  });

  it('snapshots are encrypted at rest; "delete now" removes them immediately', async () => {
    const m = (await a.post('/mood-logs', { localDate: day(3), mood: 4, notes: 'Secret note for trash' }).expect(201)).body.data;
    await a.delete(`/mood-logs/${m.id}`).expect(204);
    const raw = await prisma.deletedRecord.findFirstOrThrow({ where: { resourceId: m.id } });
    expect(raw.payload.startsWith('enc:v1:')).toBe(true);
    expect(raw.label.startsWith('enc:v1:')).toBe(true);
    expect(raw.payload).not.toContain('Secret note');
    const item = (await trashFor(a, m.id))!;
    await a.delete(`/trash/${item.id}`).expect(204);
    expect((await a.post(`/trash/${item.id}/restore`)).status).toBe(404);
    expect(await prisma.deletedRecord.count({ where: { resourceId: m.id } })).toBe(0);
  });

  it('after 30 days items expire: not listed, not restorable, and the retention sweep removes them', async () => {
    const m = (await a.post('/mood-logs', { localDate: day(4), mood: 3 }).expect(201)).body.data;
    await a.delete(`/mood-logs/${m.id}`).expect(204);
    const item = (await trashFor(a, m.id))!;
    await prisma.deletedRecord.update({ where: { id: item.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await trashFor(a, m.id)).toBeUndefined();
    expect((await a.post(`/trash/${item.id}/restore`)).status).toBe(404);
    expect(await app.get(TrashService).purgeExpired()).toBeGreaterThanOrEqual(1);
    expect(await prisma.deletedRecord.count({ where: { id: item.id } })).toBe(0);
  });

  it('account deletion removes the user’s deleted-items snapshots too', async () => {
    const c = await signedInUser(app);
    const m = (await c.post('/mood-logs', { localDate: day(1), mood: 3 }).expect(201)).body.data;
    await c.delete(`/mood-logs/${m.id}`).expect(204);
    expect(await prisma.deletedRecord.count({ where: { ownerUserId: c.userId } })).toBe(1);
    await prisma.user.delete({ where: { id: c.userId } });
    expect(await prisma.deletedRecord.count({ where: { ownerUserId: c.userId } })).toBe(0);
  });
});

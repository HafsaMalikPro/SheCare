import { INestApplication } from '@nestjs/common';
import { ownerScope, withoutOwnerScope } from '../../src/infrastructure/database/owner-scope';
import { assertRuntimeRole } from '../../src/infrastructure/database/runtime-role';
import { PrismaService, runtimeDatabaseUrl } from '../../src/infrastructure/prisma.service';
import { createApp, signedInUser } from '../utils';

/** Await inside the scope, as request code does (Prisma queries are lazy: they run when awaited). */
const as = <T>(userId: string, fn: () => PromiseLike<T>): Promise<T> => ownerScope.run({ userId }, async () => await fn());

/**
 * PostgreSQL row-level security on member-owned tables (migration 20261126000000_owner_row_level_security).
 * The test database role is NOSUPERUSER NOBYPASSRLS, so the policies are live here exactly as in production.
 */
describe('row-level security (owner isolation)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let a: { userId: string };
  let b: { userId: string };
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    a = await signedInUser(app);
    b = await signedInUser(app);
    for (const [u, mood] of [[a, 2], [a, 3], [b, 5]] as const) await prisma.moodLog.create({ data: { ownerUserId: u.userId, localDate: new Date('2026-11-01'), timezone: 'Europe/London', mood } });
  });
  afterAll(() => app.close());

  it('the runtime role is NOSUPERUSER NOBYPASSRLS, so policies are enforced', async () => {
    const [r] = await prisma.$queryRaw<{ s: boolean; b: boolean }[]>`SELECT rolsuper AS s, rolbypassrls AS b FROM pg_roles WHERE rolname = current_user`;
    expect(r).toEqual({ s: false, b: false });
    const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_policies WHERE policyname = 'owner_isolation'`;
    expect(Number(n)).toBe(65);
  });

  it('an unfiltered query inside A’s scope returns only A’s rows; without scope it sees both', async () => {
    const scoped = await as(a.userId, () => prisma.moodLog.findMany({ where: { ownerUserId: { in: [a.userId, b.userId] } } }));
    expect(scoped.map((r) => r.ownerUserId)).toEqual([a.userId, a.userId]);
    const all = await prisma.moodLog.findMany({ where: { ownerUserId: { in: [a.userId, b.userId] } } });
    expect(all).toHaveLength(3);
    expect(await as(a.userId, () => withoutOwnerScope(async () => await prisma.moodLog.count({ where: { ownerUserId: b.userId } })))).toBe(1);
  });

  it('inside A’s scope, writes to B’s rows affect nothing and inserting a row for B is rejected by the database', async () => {
    const updated = await as(a.userId, () => prisma.moodLog.updateMany({ where: { ownerUserId: b.userId }, data: { mood: 1 } }));
    expect(updated.count).toBe(0);
    const deleted = await as(a.userId, () => prisma.moodLog.deleteMany({ where: { ownerUserId: b.userId } }));
    expect(deleted.count).toBe(0);
    await expect(as(a.userId, () => prisma.moodLog.create({ data: { ownerUserId: b.userId, localDate: new Date('2026-11-02'), timezone: 'UTC', mood: 4 } }))).rejects.toThrow(/row-level security/);
    expect((await prisma.moodLog.findFirstOrThrow({ where: { ownerUserId: b.userId } })).mood).toBe(5);
  });

  it('raw SQL, interactive and batch transactions inherit the scope', async () => {
    const raw = await as(a.userId, () => prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM mood_logs`);
    expect(Number(raw[0].n)).toBe(2);
    const interactive = await as(a.userId, () => prisma.$transaction((tx) => tx.moodLog.count()));
    expect(interactive).toBe(2);
    const [c1, c2] = await as(b.userId, () => prisma.$transaction([prisma.moodLog.count(), prisma.sleepLog.count()]));
    expect([c1, c2]).toEqual([1, 0]);
  });

  it('30 interleaved concurrent scopes never leak, and the pooled connections are clean afterwards', async () => {
    const runs = Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b)).map((u) =>
      ownerScope.run({ userId: u.userId }, async () => ({ u: u.userId, owners: new Set((await prisma.moodLog.findMany({ select: { ownerUserId: true } })).map((r) => r.ownerUserId)) })),
    );
    for (const r of await Promise.all(runs)) expect([...r.owners]).toEqual([r.u]);
    await as(a.userId, () => prisma.$transaction(async () => { throw new Error('rollback'); })).catch(() => undefined);
    const after = await Promise.all(Array.from({ length: 30 }, () => prisma.moodLog.count({ where: { ownerUserId: { in: [a.userId, b.userId] } } })));
    expect(new Set(after)).toEqual(new Set([3]));
    const [{ v }] = await prisma.$queryRaw<{ v: string | null }[]>`SELECT current_setting('app.user_id', true) AS v`;
    expect(v ?? '').toBe('');
  });

  it('member API requests are scoped end to end (another user’s id still 404s)', async () => {
    const c = await signedInUser(app);
    const mine = (await c.post('/mood-logs', { localDate: '2026-11-03', mood: 4 })).body.data.id;
    const theirs = (await prisma.moodLog.findFirstOrThrow({ where: { ownerUserId: b.userId } })).id;
    expect((await c.get(`/mood-logs/${mine}`)).status).toBe(200);
    expect((await c.get(`/mood-logs/${theirs}`)).status).toBe(404);
  });
});

describe('runtime database settings', () => {
  it('refuses to start in production as a superuser or BYPASSRLS role (unless explicitly allowed)', async () => {
    const client = (row: object) => ({ $queryRaw: async () => [row] }) as never;
    const quiet = { warn: () => undefined, error: () => undefined } as never;
    await expect(assertRuntimeRole(client({ name: 'pg', super: true, bypass: false }), { NODE_ENV: 'production' }, quiet)).rejects.toThrow(/Refusing to start/);
    await expect(assertRuntimeRole(client({ name: 'x', super: false, bypass: true }), { NODE_ENV: 'production' }, quiet)).rejects.toThrow(/BYPASSRLS/);
    await expect(assertRuntimeRole(client({ name: 'x', super: true, bypass: false }), { NODE_ENV: 'production', DATABASE_ALLOW_PRIVILEGED_ROLE: 'true' }, quiet)).resolves.toBeUndefined();
    await expect(assertRuntimeRole(client({ name: 'shecare_app', super: false, bypass: false }), { NODE_ENV: 'production' }, quiet)).resolves.toBeUndefined();
    await expect(assertRuntimeRole(client({ name: 'pg', super: true, bypass: false }), { NODE_ENV: 'development' }, quiet)).resolves.toBeUndefined();
  });

  it('adds pool size, pool timeout and statement / idle-transaction timeouts unless already set', () => {
    const u = runtimeDatabaseUrl('postgresql://u:p@h/db?schema=public', { DATABASE_POOL_SIZE: '20' })!;
    expect(u).toContain('connection_limit=20');
    expect(u).toContain('pool_timeout=10');
    expect(decodeURIComponent(u)).toContain('-c statement_timeout=30000 -c idle_in_transaction_session_timeout=60000');
    expect(runtimeDatabaseUrl('postgresql://h/db?connection_limit=5&pool_timeout=3&options=x', {})).toBe('postgresql://h/db?connection_limit=5&pool_timeout=3&options=x');
  });
});

describe('owner-scoped model list', () => {
  it('matches exactly the tables that carry the owner_isolation policy', async () => {
    const { OWNER_SCOPED_MODELS } = await import('../../src/infrastructure/prisma.service');
    const { Prisma } = await import('@prisma/client');
    const app = await createApp();
    const prisma = app.get(PrismaService);
    const policyTables = (await prisma.$queryRaw<{ t: string }[]>`SELECT tablename AS t FROM pg_policies WHERE policyname = 'owner_isolation'`).map((r) => r.t).sort();
    const modelTables = [...OWNER_SCOPED_MODELS].map((m) => Prisma.dmmf.datamodel.models.find((x) => x.name === m)!.dbName ?? m).sort();
    expect(modelTables).toEqual(policyTables);
    await app.close();
  });
});

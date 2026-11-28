import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { ownerScope } from './database/owner-scope';
import { assertRuntimeRole } from './database/runtime-role';

export type Tx = Prisma.TransactionClient;

/** Tables with a userId column but no owner policy (one-time tokens are looked up before sign-in; roles are admin data). */
const NOT_RLS = new Set<string>(['EmailVerification', 'PasswordReset', 'IdempotencyKey', 'UserRoleAssignment', 'ReviewerProfile']);

/**
 * Runtime connection settings, added to DATABASE_URL unless the URL already sets them (reused from PetCare PERF-02):
 * - connection_limit (DATABASE_POOL_SIZE, default 10 per process) and pool_timeout (DATABASE_POOL_TIMEOUT_SECONDS,
 *   default 10). Keep (API instances + worker instances) × pool size below PostgreSQL max_connections minus headroom.
 * - statement_timeout (DATABASE_STATEMENT_TIMEOUT_MS, default 30 s) so one runaway query cannot hold a connection, and
 *   idle_in_transaction_session_timeout (DATABASE_IDLE_TX_TIMEOUT_MS, default 60 s) so a stuck transaction frees locks.
 * Migrations and the seed connect with the plain DATABASE_URL.
 */
export function runtimeDatabaseUrl(raw: string | undefined, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (!raw) return raw;
  const has = (k: string) => new RegExp(`[?&]${k}=`).test(raw);
  const add: string[] = [];
  if (!has('connection_limit')) add.push(`connection_limit=${Number(env.DATABASE_POOL_SIZE ?? 10)}`);
  if (!has('pool_timeout')) add.push(`pool_timeout=${Number(env.DATABASE_POOL_TIMEOUT_SECONDS ?? 10)}`);
  if (!has('options')) {
    const statement = Number(env.DATABASE_STATEMENT_TIMEOUT_MS ?? 30_000);
    const idle = Number(env.DATABASE_IDLE_TX_TIMEOUT_MS ?? 60_000);
    add.push(`options=${encodeURIComponent(`-c statement_timeout=${statement} -c idle_in_transaction_session_timeout=${idle}`)}`);
  }
  if (!add.length) return raw;
  return `${raw}${raw.includes('?') ? '&' : '?'}${add.join('&')}`;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly slowLogger = new Logger('SlowQuery');

  constructor() {
    const slowMs = Number(process.env.SLOW_QUERY_MS ?? 500);
    super({
      datasources: { db: { url: runtimeDatabaseUrl(process.env.DATABASE_URL) } },
      // Interactive transactions: wait up to DATABASE_TX_MAX_WAIT_MS for a pooled connection (Prisma's 2 s default
      // turns short load spikes into 500s) and allow DATABASE_TX_TIMEOUT_MS to finish.
      transactionOptions: { maxWait: Number(process.env.DATABASE_TX_MAX_WAIT_MS ?? 5000), timeout: Number(process.env.DATABASE_TX_TIMEOUT_MS ?? 15000) },
      log: [...(slowMs > 0 ? [{ emit: 'event' as const, level: 'query' as const }] : []), { emit: 'event', level: 'error' }],
    });
    // Slow-query log: SQL shape and duration only. Parameter values are never logged (they can hold health data).
    (this as unknown as { $on(event: 'query', cb: (e: Prisma.QueryEvent) => void): void }).$on('query', (e) => {
      if (slowMs > 0 && e.duration >= slowMs) this.slowLogger.warn({ durationMs: e.duration, query: e.query.slice(0, 1000) }, `Slow query (${e.duration} ms)`);
    });
    // Every query of an authenticated member request carries the data subject (owner-scope.ts). Nest receives the
    // extended client; class members resolve through it to this instance.
    return withOwnerScope(this) as unknown as this;
  }

  async onModuleInit() {
    await this.$connect();
    await assertRuntimeRole(this);
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Runs `fn` in a transaction marked as the prediction engine. The database rejects any write to a
   * confirmed-record table inside it (trigger `shecare_block_prediction_writes`, NN-2/FR-PRED-07).
   */
  asPredictionEngine<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('shecare.actor', 'prediction', true)`);
      return fn(tx);
    });
  }
}

type Batch = Prisma.PrismaPromise<unknown>[];

/**
 * Models whose tables carry the owner_isolation policy (migration 20261126000000). Only these need the per-query
 * scope: wrapping reference/identity lookups (symptom catalog, users, flags…) in a transaction would only add round
 * trips and hold pooled connections longer (measured under load, see SCALABILITY_AND_LOAD_TEST_REPORT.md).
 * Raw SQL (no model) is always scoped. `rls.int-spec.ts` asserts this list matches the database policies.
 */
export const OWNER_SCOPED_MODELS = new Set<string>(Object.values(Prisma.ModelName).filter((m) => {
  const fields = Prisma.dmmf.datamodel.models.find((x) => x.name === m)?.fields ?? [];
  return fields.some((f) => f.name === 'ownerUserId') || (fields.some((f) => f.name === 'userId' && f.kind === 'scalar') && !NOT_RLS.has(m));
}));
const setOwner = (client: PrismaClient | Tx, userId: string) => client.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;

/** Applies the request's data subject (if any) to every query and transaction. Outside a member request nothing changes. */
export function withOwnerScope(base: PrismaClient) {
  const baseTransaction = base.$transaction.bind(base) as (arg: unknown, opts?: unknown) => Promise<unknown>;
  // Set while a batch built here executes, so its members are not wrapped a second time.
  const batching = new WeakSet<object>();
  return base.$extends({
    query: {
      async $allOperations({ model, args, query }) {
        const store = ownerScope.getStore();
        if (!store || batching.has(store) || (model && !OWNER_SCOPED_MODELS.has(model as string))) return query(args);
        const [, result] = (await baseTransaction([setOwner(base, store.userId), query(args)])) as [unknown, unknown];
        return result;
      },
    },
    client: {
      $transaction(arg: unknown, opts?: unknown) {
        const store = ownerScope.getStore();
        if (!store) return baseTransaction(arg, opts);
        if (typeof arg === 'function') {
          const fn = arg as (tx: Tx) => Promise<unknown>;
          return baseTransaction(async (tx: Tx) => {
            await setOwner(tx, store.userId);
            return fn(tx);
          }, opts);
        }
        const inner = { ...store };
        batching.add(inner);
        return ownerScope.run(inner, async () => ((await baseTransaction([setOwner(base, store.userId), ...(arg as Batch)], opts)) as unknown[]).slice(1));
      },
    } as unknown as Record<string, unknown>,
  });
}

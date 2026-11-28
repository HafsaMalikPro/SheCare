import { AsyncLocalStorage } from 'async_hooks';

/**
 * Request-scoped data subject for PostgreSQL row-level security (defence in depth, docs/SECURITY_HARDENING_REPORT.md).
 * Adapted from PetCare's tested tenant scope (RLS stage 2), with the user as the boundary instead of the clinic.
 *
 * `OwnerScopeInterceptor` runs every authenticated member request inside `ownerScope.run({ userId })`. PrismaService
 * then applies `set_config('app.user_id', userId, true)` to every query of that request:
 *  - a single query runs as a two-statement batch transaction [set_config, query] on one pooled connection;
 *  - an interactive `$transaction(fn)` sets it once as its first statement (`tx` queries inherit it);
 *  - a batch `$transaction([...])` gets set_config prepended.
 * `is_local => true` scopes the setting to that transaction (cleared at COMMIT/ROLLBACK), so it can never leak to
 * another request through the pool. Admin routes, auth flows before sign-in and the worker run without a scope: they are
 * authorized in the application (RBAC, audited access) and RLS then allows every row.
 */
export interface OwnerStore {
  userId: string;
}

export const ownerScope = new AsyncLocalStorage<OwnerStore>();

export const currentOwner = (): string | undefined => ownerScope.getStore()?.userId;

/**
 * Runs `fn` with no data-subject scope. Only for work that is authorized in the application and spans users.
 * Prisma queries are lazy: await them INSIDE `fn` (`withoutOwnerScope(async () => await q)`). Returning the un-awaited
 * query would run it later, back inside the caller's scope.
 */
export function withoutOwnerScope<T>(fn: () => T): T {
  return ownerScope.exit(fn);
}

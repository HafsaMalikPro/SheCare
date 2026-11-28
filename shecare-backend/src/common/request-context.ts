import { AsyncLocalStorage } from 'async_hooks';
import type { AdminRole } from 'shecare-shared';

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  timezone: string;
  roles: AdminRole[];
  sessionId: string | null;
  status: string;
}

export interface RequestContext {
  requestId: string;
  ipHash: string | null;
  userAgent: string | null;
  user?: AuthUser;
}

/** Per-request context (request ID, caller) so services and the audit log need not thread it manually. */
export const requestContext = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined {
  return requestContext.getStore();
}

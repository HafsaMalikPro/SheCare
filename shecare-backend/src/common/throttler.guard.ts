import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash } from 'crypto';
import { COOKIE } from './http';

/**
 * Distributed rate limits (Redis store, shared by all API instances; FR-AUTH-08).
 * Tracker: signed-in traffic is limited per session (hash of the token, never the token itself), so many people behind
 * one carrier/office NAT do not throttle each other; anonymous traffic — including every auth endpoint, which carries
 * no session — is limited per client IP (TRUST_PROXY must match the proxy chain). Logging in again does not escape the
 * per-IP limits on the auth endpoints, and the account lockout still applies.
 * In the automated test environment the guard only runs when a request opts in with `X-Test-Throttle: on`.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    if (process.env.NODE_ENV === 'test') return ctx.switchToHttp().getRequest().headers['x-test-throttle'] !== 'on';
    return super.shouldSkip(ctx);
  }

  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const auth = typeof req.headers?.authorization === 'string' && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : undefined;
    const token = auth ?? req.cookies?.[COOKIE.session];
    if (token && !isAuthRoute(req.originalUrl ?? req.url ?? '')) return `s:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
    return `ip:${req.ip}`;
  }
}

/** Auth endpoints are always limited per IP (credential stuffing must not be spread across sessions). */
function isAuthRoute(url: string) {
  return /^\/api\/v1\/auth\//.test(url);
}

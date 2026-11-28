import {
  ArgumentsHost, CallHandler, Catch, ExceptionFilter, ExecutionContext, HttpException, HttpStatus, Inject, Injectable, Logger,
  NestInterceptor, NestMiddleware, StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { map, Observable } from 'rxjs';
import { ENV, type Env } from '../config/configuration';
import { PUBLIC_CACHEABLE } from './auth-decorators';
import { ipHash, randomToken, safeEqual } from './crypto';
import { reportError, scrubMessage } from '../infrastructure/error-reporting';
import { AppError } from './errors';
import { currentContext, requestContext } from './request-context';

export const COOKIE = { session: 'sc_session', indicator: 'sc_auth', csrf: 'sc_csrf' } as const;

/** Cursor page wrapper: rendered as `{ data, meta: { nextCursor, hasMore } }` (§16.1). */
export class CursorPage<T> {
  constructor(
    public readonly data: T[],
    public readonly nextCursor: string | null,
  ) {}
}

/**
 * Gives every request an id (honouring a well-formed incoming X-Request-Id). Also mounted as plain Express middleware
 * before body parsing (setup-app.ts), so even malformed-JSON and payload-too-large errors carry a requestId.
 */
export function assignRequestId(req: Request, res: Response): string {
  const existing = (req as Request & { id?: string }).id;
  if (existing) return existing;
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : `req_${randomUUID().replace(/-/g, '')}`;
  (req as Request & { id: string }).id = id;
  res.setHeader('X-Request-Id', id);
  return id;
}

/** X-Request-Id propagation and the async request context (requestId, hashed IP, user agent). */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(@Inject(ENV) private readonly env: Env) {}

  use(req: Request, res: Response, next: NextFunction) {
    const id = assignRequestId(req, res);
    const ua = req.headers['user-agent'];
    requestContext.run({ requestId: id, ipHash: ipHash(this.env.SESSION_SECRET, req.ip), userAgent: typeof ua === 'string' ? ua.slice(0, 300) : null }, next);
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Signature-verified server-to-server endpoints. */
const CSRF_EXEMPT = [/^\/api\/v1\/webhooks\//, /^\/api\/v1\/files\//];

/**
 * CSRF defence for cookie-authenticated requests (§14.3): Origin/Referer allowlist plus a double-submit token
 * (readable `sc_csrf` cookie echoed in `X-CSRF-Token`). Bearer-token clients are not cookie-authenticated.
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  constructor(@Inject(ENV) private readonly env: Env) {}

  use(req: Request, res: Response, next: NextFunction) {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    // Non-browser clients (no cookies at all and no Origin/Referer) cannot be the target of CSRF.
    const browserLike = Boolean(req.headers.cookie || req.headers.origin || req.headers.referer);
    if (!browserLike && !SAFE_METHODS.has(req.method)) return next();
    if (!cookies[COOKIE.csrf]) {
      const token = randomToken(24);
      cookies[COOKIE.csrf] = token;
      res.cookie(COOKIE.csrf, token, { httpOnly: false, sameSite: 'lax', secure: this.env.COOKIE_SECURE, path: '/', domain: this.env.COOKIE_DOMAIN || undefined });
    }
    if (SAFE_METHODS.has(req.method) || CSRF_EXEMPT.some((r) => r.test(req.originalUrl))) return next();
    if (req.headers.authorization?.startsWith('Bearer ')) return next();

    const origin = (req.headers.origin as string | undefined) ?? refererOrigin(req.headers.referer);
    const allowed = new Set([...this.env.CORS_ORIGINS, this.env.API_URL].map((o) => o.replace(/\/+$/, '')));
    if (origin && !allowed.has(origin)) return next(new AppError('ORIGIN_NOT_ALLOWED', 'Cross-origin request rejected', 403));

    const header = req.headers['x-csrf-token'];
    if (typeof header !== 'string' || !safeEqual(header, cookies[COOKIE.csrf] ?? '')) {
      return next(new AppError('CSRF_TOKEN_INVALID', 'Your security token is missing or expired. Refresh the page and try again.', 403));
    }
    next();
  }
}

function refererOrigin(referer: string | undefined): string | undefined {
  if (!referer) return undefined;
  try {
    return new URL(referer).origin;
  } catch {
    return undefined;
  }
}

/**
 * Success envelope `{ data, meta }` and cache headers. Everything is `private, no-store` unless the
 * handler is explicitly marked public-cacheable (FR-WEB-03, §14.6).
 */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = ctx.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request & { id: string }>();
    const cacheSeconds = this.reflector.getAllAndOverride<number | undefined>(PUBLIC_CACHEABLE, [ctx.getHandler(), ctx.getClass()]);
    res.setHeader('Cache-Control', cacheSeconds && !req.headers.cookie?.includes(COOKIE.session) ? `public, max-age=${cacheSeconds}, stale-while-revalidate=60` : 'private, no-store');
    if (!cacheSeconds) res.setHeader('Pragma', 'no-cache');
    return next.handle().pipe(
      map((result) => {
        if (result instanceof StreamableFile) return result;
        if (res.statusCode === 204) return undefined;
        if (result instanceof CursorPage) return { data: result.data, meta: { nextCursor: result.nextCursor, hasMore: result.nextCursor !== null, requestId: req.id } };
        return { data: result ?? null, meta: { requestId: req.id } };
      }),
    );
  }
}

/** "    at fn (file:line:col)" lines only. */
export function stackFrames(stack: string | undefined): string | undefined {
  return stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 15).join('\n');
}

/** Denials worth alerting on when they spike (credential stuffing, CSRF attempts, privilege probing, IDOR is a 404). */
const SECURITY_CODES = new Set(['INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'SESSION_EXPIRED', 'CSRF_TOKEN_INVALID', 'ORIGIN_NOT_ALLOWED', 'INSUFFICIENT_PERMISSION', 'EMAIL_NOT_VERIFIED', 'RATE_LIMITED', 'INVALID_SIGNATURE']);

const DEFAULT_MESSAGES: Record<number, string> = {
  400: 'The request could not be processed',
  401: 'Please sign in to continue',
  403: 'You do not have permission to do this',
  404: 'Not found',
  409: 'This conflicts with an existing record',
  413: 'The request is too large',
  429: 'Too many requests. Please wait a moment and try again.',
};

/** Prisma codes for a database that is briefly unreachable (P1001/P1002/P1017) or a saturated pool (P2024). */
export const TRANSIENT_DB_CODES = new Set(['P1001', 'P1002', 'P1017', 'P2024']);
const RETRY_AFTER_SECONDS = 5;

/** Uniform error envelope. No stack traces and no request bodies (PHI) in responses or logs (§14.3). */
@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');
  private readonly securityLog = new Logger('SecurityEvent');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const { status, code, message, details } = mapError(exception);
    if (status === 503) {
      // Availability blip, not a code defect: warn (alerting watches the rate), no error report per request.
      const err = exception instanceof Error ? { name: exception.name, code: (exception as { code?: unknown; errorCode?: unknown }).code ?? (exception as { errorCode?: unknown }).errorCode } : {};
      this.logger.warn({ err, requestId: req.id, route: req.route?.path ?? req.path }, 'Database temporarily unavailable');
      if (!res.headersSent) res.setHeader('Retry-After', String(RETRY_AFTER_SECONDS));
    } else if (status >= 500) {
      // Error messages can echo query arguments (Prisma prints the values it was given, which may be health data):
      // log a scrubbed first line and the stack frames only (code locations), never the raw message.
      const err = exception instanceof Error ? { name: exception.name, code: (exception as { code?: unknown }).code, message: scrubMessage(exception.message || exception.name), stack: stackFrames(exception.stack) } : { value: scrubMessage(String(exception)) };
      this.logger.error({ err, requestId: req.id, route: req.route?.path ?? req.path }, 'Unhandled error');
      reportError(exception, { requestId: req.id, route: req.route?.path, method: req.method });
    }
    if (SECURITY_CODES.has(code) || status === 429) {
      // Security event stream for alerting (no bodies, no emails, no tokens): see docs/DEPLOYMENT_GUIDE.md → Monitoring.
      this.securityLog.warn({ event: 'security.denied', code, status, method: req.method, route: req.route?.path ?? req.path, requestId: req.id, ipHash: currentContext()?.ipHash, userId: (req as Request & { user?: { id: string } }).user?.id }, 'Security event');
    }
    if (res.headersSent) return;
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(status).json({ error: { code, message, ...(details !== undefined ? { details } : {}), requestId: req.id } });
  }
}

export function mapError(e: unknown): { status: number; code: string; message: string; details?: unknown } {
  // Body-parser failures arrive raw or wrapped by Nest (as `cause`); never echo parser internals to clients.
  const parserType = (e as { type?: string })?.type ?? ((e as { cause?: { type?: string } })?.cause?.type);
  if (parserType === 'entity.parse.failed') return { status: 400, code: 'MALFORMED_JSON', message: 'The request body is not valid JSON' };
  if (parserType === 'entity.too.large') return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: DEFAULT_MESSAGES[413] };
  if (e instanceof HttpException) {
    const status = e.getStatus();
    const r = e.getResponse();
    if (typeof r === 'object' && r && 'code' in r) {
      const b = r as { code: string; message: string; details?: unknown };
      return { status, code: b.code, message: b.message, details: b.details };
    }
    const raw = typeof r === 'string' ? r : ((r as { message?: string | string[] }).message ?? e.message);
    const text = Array.isArray(raw) ? raw.join('; ') : String(raw);
    // Nest re-wraps body-parser SyntaxErrors as a plain BadRequestException (the parser `type` is lost).
    if (status === 400 && /\bJSON\b|Unexpected token|Unexpected end of/i.test(text)) return { status: 400, code: 'MALFORMED_JSON', message: 'The request body is not valid JSON' };
    const safe = status === 429 || /^[A-Z]\w*Exception\b/.test(text) || status >= 500 ? (DEFAULT_MESSAGES[status] ?? 'Request failed') : text;
    return { status, code: codeFor(status), message: safe };
  }
  // Database briefly unreachable / pool exhausted / connection dropped: temporary, safe to retry → 503 + Retry-After.
  const transientDb = (e instanceof Prisma.PrismaClientKnownRequestError && TRANSIENT_DB_CODES.has(e.code)) || (e instanceof Prisma.PrismaClientInitializationError && TRANSIENT_DB_CODES.has(e.errorCode ?? ''));
  if (transientDb) return { status: 503, code: 'SERVICE_TEMPORARILY_UNAVAILABLE', message: 'SheCare is briefly unavailable. Please try again in a moment — nothing was lost.' };
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return { status: 409, code: 'ALREADY_EXISTS', message: 'A record with these details already exists' };
    if (e.code === 'P2025') return { status: 404, code: 'NOT_FOUND', message: 'Record not found' };
    if (e.code === 'P2003') return { status: 409, code: 'REFERENCE_CONFLICT', message: 'A related record is missing or still in use' };
  }
  const msg = e instanceof Error ? e.message : '';
  if (msg.includes('period_entries_no_overlap')) {
    return { status: 409, code: 'PERIOD_ENTRY_OVERLAP', message: 'This period overlaps a period you already recorded.' };
  }
  if (msg.includes('PREDICTION_WRITE_FORBIDDEN')) return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' };
  if (msg.includes('CONTENT_VERSION_IMMUTABLE')) return { status: 409, code: 'CONTENT_VERSION_IMMUTABLE', message: 'Published versions cannot be changed. Create a new version instead.' };
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' };
}

function codeFor(status: number): string {
  return (
    ({ 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE', 415: 'UNSUPPORTED_MEDIA_TYPE', 422: 'VALIDATION_FAILED', 429: 'RATE_LIMITED' } as Record<number, string>)[status] ??
    (status >= 500 ? 'INTERNAL_ERROR' : 'ERROR')
  );
}

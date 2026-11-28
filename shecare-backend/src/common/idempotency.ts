import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { catchError, concatMap, from, map, Observable, of, switchMap, throwError } from 'rxjs';
import { PrismaService } from '../infrastructure/prisma.service';
import { sha256 } from './crypto';
import { Errors } from './errors';
import type { AuthUser } from './request-context';

const TTL_MS = 24 * 3_600_000;
/** responseStatus of a reserved key whose first request is still running. */
const PENDING = 0;

/**
 * `Idempotency-Key` support for creates that may be retried on flaky networks (§14.3, §16.1).
 *
 * The key is RESERVED (unique row per user + key) before the request runs, and the response is stored BEFORE it is
 * sent. So a retry, even one arriving immediately or concurrently, can never execute the create twice:
 * - same key, same body, finished   → the stored response is replayed (`Idempotent-Replay: true`);
 * - same key, same body, still running → 409 IDEMPOTENCY_REQUEST_IN_PROGRESS (retry shortly);
 * - same key, different body        → 409 IDEMPOTENCY_KEY_REUSED (a client bug must not silently drop data);
 * - the request fails               → the reservation is released so the client can retry.
 * (Previously the response was stored fire-and-forget after replying, so a fast retry could create a duplicate.)
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !req.user || !['POST', 'PUT'].includes(req.method)) return next.handle();
    if (!/^[\w-]{8,100}$/.test(key)) throw Errors.badRequest('INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8–100 letters, digits, dashes or underscores');
    const userId = req.user.id;
    const path = req.originalUrl.split('?')[0];
    const requestHash = sha256(`${req.method}:${path}:${JSON.stringify(req.body ?? {})}`);
    const where = { userId_key: { userId, key } };

    return from(this.reserve(userId, key, req.method, path, requestHash)).pipe(
      switchMap((existing) => {
        if (existing) {
          res.status(existing.responseStatus);
          res.setHeader('Idempotent-Replay', 'true');
          return of(existing.responseBody);
        }
        return next.handle().pipe(
          // Store the response before it is sent: a retry that arrives next can only ever replay it.
          concatMap((body) =>
            from(
              this.prisma.idempotencyKey.update({
                where,
                data: { responseStatus: res.statusCode, responseBody: (body ?? null) as Prisma.InputJsonValue, expiresAt: new Date(Date.now() + TTL_MS) },
              }),
            ).pipe(map(() => body)),
          ),
          // Failed request: release the reservation so the client can retry with the same key.
          catchError((e: unknown) => from(this.prisma.idempotencyKey.deleteMany({ where: { userId, key, responseStatus: PENDING } })).pipe(switchMap(() => throwError(() => e)))),
        );
      }),
    );
  }

  /** Reserve the key, or return the finished response to replay. Throws 409 for reuse or an in-flight duplicate. */
  private async reserve(userId: string, key: string, method: string, path: string, requestHash: string) {
    const pending = { method, path, requestHash, responseStatus: PENDING, responseBody: {}, createdAt: new Date(), expiresAt: new Date(Date.now() + TTL_MS) };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.prisma.idempotencyKey.create({ data: { userId, key, ...pending } });
        return null; // reserved: this request runs
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
      const existing = await this.prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
      if (!existing) continue; // released between our insert and read: try again
      if (existing.expiresAt.getTime() <= Date.now()) {
        // Expired: take it over atomically (only one concurrent request can win).
        const taken = await this.prisma.idempotencyKey.updateMany({ where: { id: existing.id, expiresAt: existing.expiresAt }, data: pending });
        if (taken.count === 1) return null;
        continue;
      }
      if (existing.requestHash !== requestHash) throw Errors.conflict('IDEMPOTENCY_KEY_REUSED', 'This request key was already used for a different request');
      if (existing.responseStatus === PENDING) throw Errors.conflict('IDEMPOTENCY_REQUEST_IN_PROGRESS', 'The first request with this key is still being processed. Try again in a moment.');
      return existing;
    }
    throw Errors.conflict('IDEMPOTENCY_REQUEST_IN_PROGRESS', 'The first request with this key is still being processed. Try again in a moment.');
  }
}

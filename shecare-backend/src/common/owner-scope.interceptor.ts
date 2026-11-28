import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { ownerScope } from '../infrastructure/database/owner-scope';

/**
 * Runs every authenticated member request with its user as the RLS data subject (owner-scope.ts). Runs after the
 * guards, so `req.user` is resolved. Admin routes are not scoped: they are authorized by RBAC and audited, and staff
 * never read health records by default (the privacy officer's scoped access is counts only and logged).
 */
@Injectable()
export class OwnerScopeInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: { id: string } }>();
    const userId = req.user?.id;
    if (!userId || /^\/api\/v1\/admin(\/|$)/.test(req.originalUrl ?? req.url)) return next.handle();
    return new Observable((subscriber) => ownerScope.run({ userId }, () => next.handle().subscribe(subscriber)));
  }
}

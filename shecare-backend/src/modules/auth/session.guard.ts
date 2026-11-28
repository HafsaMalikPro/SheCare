import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { permissionsFor, type Permission } from 'shecare-shared';
import { ALLOW_UNVERIFIED, IS_PUBLIC, REQUIRED_PERMISSIONS } from '../../common/auth-decorators';
import { Errors } from '../../common/errors';
import { COOKIE } from '../../common/http';
import { currentContext } from '../../common/request-context';
import { SessionsService } from './sessions.service';

/**
 * Global guard (deny by default, NFR-SEC-02). Resolves the session cookie (or Bearer token) to a user,
 * rotates the token when due, rejects unverified users from health endpoints, and enforces admin RBAC.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown; cookies?: Record<string, string> }>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);

    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : req.cookies?.[COOKIE.session];
    const resolved = token ? await this.sessions.resolve(token) : null;

    if (!resolved) {
      if (isPublic) return true;
      if (token && !auth) this.sessions.clearCookies(res);
      throw Errors.unauthorized(token ? 'SESSION_EXPIRED' : 'UNAUTHORIZED', token ? 'Your session has ended. Please sign in again.' : 'Please sign in to continue');
    }

    const user = this.sessions.toAuthUser(resolved.session);
    req.user = user;
    const store = currentContext();
    if (store) store.user = user;

    const rotated = await this.sessions.touch(resolved.session, resolved.viaPrevious);
    if (rotated && !auth) this.sessions.setCookies(res, rotated, resolved.session.absoluteExpiresAt);
    if (isPublic) return true;

    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED, [ctx.getHandler(), ctx.getClass()]);
    if (!user.emailVerified && !allowUnverified) {
      throw Errors.forbidden('EMAIL_NOT_VERIFIED', 'Please confirm your email address before adding health records.');
    }

    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, [ctx.getHandler(), ctx.getClass()]);
    if (required?.length) {
      const granted = new Set(permissionsFor(user.roles));
      if (!required.every((p) => granted.has(p))) throw Errors.forbidden('INSUFFICIENT_PERMISSION', 'You do not have permission to do this');
    }
    return true;
  }
}

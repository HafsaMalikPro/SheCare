import { Controller, Delete, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  changeEmailSchema, changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, revokeAllSessionsSchema, tokenSchema,
} from 'shecare-shared';
import type { z } from 'zod';
import { AllowUnverified, CurrentUser, Public } from '../../common/auth-decorators';
import { Errors } from '../../common/errors';
import { COOKIE } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { AuditService } from '../../infrastructure/audit';
import { AccountService } from '../users/account.service';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

const AUTH_LIMIT = { default: { limit: 10, ttl: 60_000 } };
const STRICT_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly accounts: AccountService,
  ) {}

  @Public()
  @Get('csrf')
  csrf(@Req() req: Request) {
    // The CSRF middleware sets the cookie; echo it for clients that cannot read cookies.
    return { csrfToken: (req as Request & { cookies: Record<string, string> }).cookies?.[COOKIE.csrf] ?? null };
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('register')
  @HttpCode(202)
  register(@ZBody(registerSchema) body: z.infer<typeof registerSchema>) {
    return this.auth.register(body);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  async login(@ZBody(loginSchema) body: z.infer<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, session, user } = await this.auth.login(body, req);
    this.sessions.setCookies(res, token, session.absoluteExpiresAt);
    // Bearer token returned only to non-browser clients that ask for it (future mobile, §27).
    const wantsToken = req.headers['x-client-type'] === 'native';
    return { user: await this.accounts.me(user.id), ...(wantsToken ? { sessionToken: token } : {}) };
  }

  @AllowUnverified()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const auth = req.headers.authorization;
    const raw = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : (req as Request & { cookies: Record<string, string> }).cookies?.[COOKIE.session];
    const resolved = raw ? await this.sessions.resolve(raw) : null;
    if (!resolved || resolved.viaPrevious) throw Errors.unauthorized('SESSION_EXPIRED', 'Your session has ended. Please sign in again.');
    const token = await this.sessions.rotate(resolved.session.id, resolved.session.tokenHash);
    if (!token) throw Errors.unauthorized('SESSION_EXPIRED', 'Your session has ended. Please sign in again.');
    if (!auth) this.sessions.setCookies(res, token, resolved.session.absoluteExpiresAt);
    return { rotated: true, expiresAt: resolved.session.absoluteExpiresAt.toISOString(), ...(auth ? { sessionToken: token } : {}), userId: user.id };
  }

  @AllowUnverified()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user);
    this.sessions.clearCookies(res);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('verify-email')
  @HttpCode(200)
  verify(@ZBody(tokenSchema) body: z.infer<typeof tokenSchema>) {
    return this.auth.verifyEmail(body.token);
  }

  @AllowUnverified()
  @Throttle(STRICT_LIMIT)
  @Post('verify-email/resend')
  @HttpCode(202)
  resend(@CurrentUser() user: AuthUser) {
    return this.auth.resendVerification(user);
  }

  @Public()
  @Throttle(STRICT_LIMIT)
  @Post('password/forgot')
  @HttpCode(202)
  forgot(@ZBody(forgotPasswordSchema) body: z.infer<typeof forgotPasswordSchema>) {
    return this.auth.forgotPassword(body.email);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('password/reset')
  @HttpCode(200)
  reset(@ZBody(resetPasswordSchema) body: z.infer<typeof resetPasswordSchema>) {
    return this.auth.resetPassword(body);
  }

  @Throttle(AUTH_LIMIT)
  @AllowUnverified()
  @Post('password/change')
  @HttpCode(200)
  change(@CurrentUser() user: AuthUser, @ZBody(changePasswordSchema) body: z.infer<typeof changePasswordSchema>) {
    return this.auth.changePassword(user, body);
  }

  @Throttle(STRICT_LIMIT)
  @AllowUnverified()
  @Post('email/change')
  @HttpCode(202)
  changeEmail(@CurrentUser() user: AuthUser, @ZBody(changeEmailSchema) body: z.infer<typeof changeEmailSchema>) {
    return this.auth.changeEmail(user, body);
  }
}

@ApiTags('auth')
@AllowUnverified()
@Controller('sessions')
export class SessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.sessions.list(user.id, user.sessionId);
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Res({ passthrough: true }) res: Response) {
    if (!(await this.sessions.revoke(user.id, id, 'user_revoked'))) throw Errors.notFound('Session');
    await this.audit.record({ action: 'auth.session_revoked', subjectUserId: user.id, resourceType: 'session', resourceId: id });
    if (id === user.sessionId) this.sessions.clearCookies(res);
  }

  @Delete()
  async revokeAll(@CurrentUser() user: AuthUser, @ZBody(revokeAllSessionsSchema) body: z.infer<typeof revokeAllSessionsSchema>, @Res({ passthrough: true }) res: Response) {
    const count = await this.sessions.revokeAll(user.id, 'user_revoked_all', body.exceptCurrent ? user.sessionId : null);
    await this.audit.record({ action: 'auth.sessions_revoked_all', subjectUserId: user.id, meta: { count, exceptCurrent: body.exceptCurrent } });
    if (!body.exceptCurrent) this.sessions.clearCookies(res);
    return { revoked: count };
  }
}

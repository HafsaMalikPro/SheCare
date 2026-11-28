import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import type { Request } from 'express';
import type { z } from 'zod';
import type { changeEmailSchema, changePasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from 'shecare-shared';
import { ENV, type Env } from '../../config/configuration';
import { randomToken, sha256 } from '../../common/crypto';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { EmailJobsService } from '../mailer/email-jobs.service';
import { AccountService } from '../users/account.service';
import { SessionsService } from './sessions.service';

/** OWASP Password Storage Cheat Sheet: Argon2id, m=19 MiB, t=2, p=1. */
export const ARGON2_OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const VERIFY_TTL_MS = 24 * 3_600_000;
const RESET_TTL_MS = 30 * 60_000;
const LOCK_THRESHOLD = 5;
const LOCK_MS = 15 * 60_000;

/** Lean authentication (§6.3, §14.4). Every failure message is generic: account existence is never revealed. */
@Injectable()
export class AuthService {
  private dummyHash: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly accounts: AccountService,
    private readonly audit: AuditService,
    private readonly emails: EmailJobsService,
    @Inject(ENV) private readonly env: Env,
  ) {
    // Verifying against a dummy hash for unknown emails keeps login timing uniform.
    this.dummyHash = argon2.hash(randomToken(16), ARGON2_OPTIONS);
  }

  async register(input: z.infer<typeof registerSchema>) {
    const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const u = await this.accounts.createAccount(tx, { email: input.email, passwordHash, timezone: input.timezone ?? 'UTC' });
        await this.audit.record({ action: 'auth.register', actorType: 'user', actorId: u.id, subjectUserId: u.id, resourceType: 'user', resourceId: u.id }, tx);
        return u;
      });
      await this.sendVerification(user.id, user.email);
    } catch (e) {
      // Duplicate email: respond exactly as for a new account (no enumeration). The existing owner is not emailed
      // to avoid spam amplification; they can use "forgot password".
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }
    return { message: 'Check your inbox to confirm your email address.' };
  }

  async login(input: z.infer<typeof loginSchema>, req: Request) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const genericFailure = () => Errors.unauthorized('INVALID_CREDENTIALS', 'The email or password is incorrect.');
    if (!user) {
      await argon2.verify(await this.dummyHash, input.password).catch(() => false);
      throw genericFailure();
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await argon2.verify(await this.dummyHash, input.password).catch(() => false);
      await this.audit.record({ action: 'auth.login_blocked', actorType: 'user', actorId: user.id, subjectUserId: user.id });
      throw Errors.tooMany('Too many sign-in attempts. Please wait 15 minutes or reset your password.');
    }
    const ok = await argon2.verify(user.passwordHash, input.password).catch(() => false);
    if (!ok || user.status === 'disabled') {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: failed >= LOCK_THRESHOLD ? 0 : failed, lockedUntil: failed >= LOCK_THRESHOLD ? new Date(Date.now() + LOCK_MS) : undefined },
      });
      await this.audit.record({ action: 'auth.login_failed', actorType: 'user', actorId: user.id, subjectUserId: user.id, meta: { locked: failed >= LOCK_THRESHOLD } });
      throw genericFailure();
    }
    if (argon2.needsRehash(user.passwordHash, ARGON2_OPTIONS)) {
      await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(input.password, ARGON2_OPTIONS) } });
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    const { token, session } = await this.sessions.create(user.id, req);
    await this.audit.record({ action: 'auth.login', actorType: 'user', actorId: user.id, subjectUserId: user.id, resourceType: 'session', resourceId: session.id });
    return { token, session, user };
  }

  async logout(user: AuthUser) {
    if (user.sessionId) await this.sessions.revoke(user.id, user.sessionId, 'logout');
    await this.audit.record({ action: 'auth.logout', subjectUserId: user.id, resourceType: 'session', resourceId: user.sessionId ?? undefined });
  }

  async sendVerification(userId: string, email: string) {
    const token = randomToken(32);
    const row = await this.prisma.emailVerification.create({ data: { userId, email, tokenHash: sha256(token), expiresAt: new Date(Date.now() + VERIFY_TTL_MS) } });
    await this.emails.dispatch({ kind: 'verify_email', userId, email, tokenId: row.id, tokenEnc: this.emails.encryptToken(token) }, `verify_email:${userId}:${row.id}`);
  }

  async resendVerification(user: AuthUser) {
    if (user.emailVerified) return { message: 'Your email address is already confirmed.' };
    const recent = await this.prisma.emailVerification.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
    if (recent >= 5) throw Errors.tooMany('We have sent several emails recently. Please check your inbox and spam folder, or try again later.');
    await this.sendVerification(user.id, user.email);
    return { message: 'We sent a new confirmation email.' };
  }

  async verifyEmail(token: string) {
    const row = await this.prisma.emailVerification.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      throw Errors.badRequest('TOKEN_INVALID', 'This confirmation link is invalid or has expired. Sign in to request a new one.');
    }
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.emailVerification.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count !== 1) throw Errors.badRequest('TOKEN_INVALID', 'This confirmation link has already been used.');
      const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
      const changingEmail = row.email.toLowerCase() !== user.email.toLowerCase();
      if (changingEmail) {
        const taken = await tx.user.findUnique({ where: { email: row.email } });
        if (taken) throw Errors.conflict('EMAIL_UNAVAILABLE', 'This email address cannot be used. Try another one.');
      }
      await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date(), ...(changingEmail ? { email: row.email } : {}) } });
      await this.audit.record({ action: changingEmail ? 'auth.email_changed' : 'auth.email_verified', actorType: 'user', actorId: row.userId, subjectUserId: row.userId }, tx);
    });
    return { message: 'Your email address is confirmed.' };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.status !== 'disabled') {
      const recent = await this.prisma.passwordReset.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
      if (recent < 5) {
        const token = randomToken(32);
        const row = await this.prisma.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) } });
        await this.audit.record({ action: 'auth.password_reset_requested', actorType: 'user', actorId: user.id, subjectUserId: user.id });
        await this.emails.dispatch({ kind: 'password_reset', userId: user.id, tokenId: row.id, tokenEnc: this.emails.encryptToken(token) }, `password_reset:${user.id}:${row.id}`);
      }
    }
    return { message: 'If an account exists for that email, we sent a link to reset the password.' };
  }

  async resetPassword(input: z.infer<typeof resetPasswordSchema>) {
    const row = await this.prisma.passwordReset.findUnique({ where: { tokenHash: sha256(input.token) } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      throw Errors.badRequest('TOKEN_INVALID', 'This reset link is invalid or has expired. Request a new one.');
    }
    const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
    await this.prisma.$transaction(async (tx) => {
      const used = await tx.passwordReset.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count !== 1) throw Errors.badRequest('TOKEN_INVALID', 'This reset link has already been used.');
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null } });
      await tx.passwordReset.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.authSession.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'password_reset' } });
      await this.audit.record({ action: 'auth.password_reset', actorType: 'user', actorId: row.userId, subjectUserId: row.userId }, tx);
    });
    await this.emails.dispatch({ kind: 'password_changed', userId: row.userId }, `password_changed:${row.userId}:${row.id}`);
    return { message: 'Your password has been reset. Please sign in.' };
  }

  async changePassword(user: AuthUser, input: z.infer<typeof changePasswordSchema>) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await argon2.verify(row.passwordHash, input.currentPassword).catch(() => false))) {
      await this.audit.record({ action: 'auth.password_change_failed', subjectUserId: user.id });
      throw Errors.invalid('INVALID_CREDENTIALS', 'Your current password is incorrect.');
    }
    const passwordHash = await argon2.hash(input.newPassword, ARGON2_OPTIONS);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: new Date() } });
    const revoked = await this.sessions.revokeAll(user.id, 'password_changed', user.sessionId);
    await this.audit.record({ action: 'auth.password_changed', subjectUserId: user.id, meta: { otherSessionsRevoked: revoked } });
    await this.emails.dispatch({ kind: 'password_changed', userId: user.id }, `password_changed:${user.id}:${Date.now()}`);
    return { message: 'Your password was changed and other devices were signed out.' };
  }

  async changeEmail(user: AuthUser, input: z.infer<typeof changeEmailSchema>) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await argon2.verify(row.passwordHash, input.currentPassword).catch(() => false))) {
      throw Errors.invalid('INVALID_CREDENTIALS', 'Your current password is incorrect.');
    }
    if (input.newEmail === row.email.toLowerCase()) throw Errors.invalid('EMAIL_UNCHANGED', 'That is already your email address.');
    // Uniform response whether or not the address is taken; the verification step re-checks availability.
    const taken = await this.prisma.user.findUnique({ where: { email: input.newEmail } });
    if (!taken) await this.sendVerification(user.id, input.newEmail);
    await this.audit.record({ action: 'auth.email_change_requested', subjectUserId: user.id });
    return { message: 'Check the new inbox to confirm the change. Your email stays the same until then.' };
  }
}

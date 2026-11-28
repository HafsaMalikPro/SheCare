import { Inject, Injectable } from '@nestjs/common';
import type { AuthSession, User, UserRoleAssignment, UserProfile } from '@prisma/client';
import type { Request, Response } from 'express';
import type { AdminRole, SessionInfo } from 'shecare-shared';
import { ENV, type Env } from '../../config/configuration';
import { randomToken, sha256 } from '../../common/crypto';
import { COOKIE } from '../../common/http';
import { currentContext, type AuthUser } from '../../common/request-context';
import { PrismaService } from '../../infrastructure/prisma.service';

type SessionWithUser = AuthSession & { user: User & { roles: UserRoleAssignment[]; profile: UserProfile | null } };

/** Rotation grace: the previous token keeps working this long after rotation (concurrent tabs/requests). */
const ROTATION_GRACE_MS = 60_000;
/** lastSeenAt is only written when older than this, to avoid a DB write on every request. */
const TOUCH_INTERVAL_MS = 60_000;

/**
 * Lean server-side sessions (§14.4): one opaque 256-bit token in an HttpOnly cookie; the database stores only
 * its SHA-256 hash. Idle + absolute expiry, periodic rotation and immediate revocation. A future native client
 * can send the same token as `Authorization: Bearer`.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private idleMs() {
    return this.env.SESSION_IDLE_MINUTES * 60_000;
  }

  async create(userId: string, req: Request): Promise<{ token: string; session: AuthSession }> {
    const token = randomToken(32);
    const now = Date.now();
    const absolute = new Date(now + this.env.SESSION_ABSOLUTE_DAYS * 86_400_000);
    const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 300) : null;
    const session = await this.prisma.authSession.create({
      data: {
        userId,
        tokenHash: sha256(token),
        userAgent: ua,
        deviceLabel: deviceLabel(ua),
        ipHash: currentContext()?.ipHash ?? null,
        idleExpiresAt: new Date(Math.min(now + this.idleMs(), absolute.getTime())),
        absoluteExpiresAt: absolute,
      },
    });
    return { token, session };
  }

  /** Resolve a raw token to a live session. Expired or revoked sessions resolve to null. */
  async resolve(token: string): Promise<{ session: SessionWithUser; viaPrevious: boolean } | null> {
    if (!token || token.length < 20 || token.length > 100) return null;
    const hash = sha256(token);
    const include = { user: { include: { roles: true, profile: true } } } as const;
    let session = (await this.prisma.authSession.findUnique({ where: { tokenHash: hash }, include })) as SessionWithUser | null;
    let viaPrevious = false;
    if (!session) {
      session = (await this.prisma.authSession.findUnique({ where: { previousTokenHash: hash }, include })) as SessionWithUser | null;
      if (!session || !session.previousValidTo || session.previousValidTo.getTime() < Date.now()) return null;
      viaPrevious = true;
    }
    const now = Date.now();
    if (session.revokedAt || session.absoluteExpiresAt.getTime() <= now || session.idleExpiresAt.getTime() <= now) return null;
    if (session.user.status === 'disabled') return null;
    return { session, viaPrevious };
  }

  /** Extend idle expiry on activity; rotate the token when it is older than SESSION_ROTATE_HOURS. */
  async touch(session: AuthSession, viaPrevious: boolean): Promise<string | null> {
    const now = Date.now();
    const idleExpiresAt = new Date(Math.min(now + this.idleMs(), session.absoluteExpiresAt.getTime()));
    const needsRotation = !viaPrevious && now - session.rotatedAt.getTime() > this.env.SESSION_ROTATE_HOURS * 3_600_000;
    if (needsRotation) return this.rotate(session.id, session.tokenHash);
    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.authSession.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now), idleExpiresAt } });
    }
    return null;
  }

  /** Explicit rotation (POST /auth/refresh, privilege change). Old token is valid for a short grace window. */
  async rotate(sessionId: string, currentHash: string): Promise<string | null> {
    const token = randomToken(32);
    const now = Date.now();
    const result = await this.prisma.authSession.updateMany({
      where: { id: sessionId, tokenHash: currentHash, revokedAt: null },
      data: {
        tokenHash: sha256(token),
        previousTokenHash: currentHash,
        previousValidTo: new Date(now + ROTATION_GRACE_MS),
        rotatedAt: new Date(now),
        lastSeenAt: new Date(now),
        idleExpiresAt: new Date(now + this.idleMs()),
      },
    });
    return result.count === 1 ? token : null;
  }

  async revoke(userId: string, sessionId: string, reason: string): Promise<boolean> {
    const r = await this.prisma.authSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
    return r.count === 1;
  }

  async revokeAll(userId: string, reason: string, exceptSessionId?: string | null): Promise<number> {
    const r = await this.prisma.authSession.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return r.count;
  }

  async list(userId: string, currentSessionId: string | null): Promise<SessionInfo[]> {
    const now = new Date();
    const rows = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, absoluteExpiresAt: { gt: now }, idleExpiresAt: { gt: now } },
      orderBy: { lastSeenAt: 'desc' },
    });
    return rows.map((s) => ({
      id: s.id,
      current: s.id === currentSessionId,
      deviceLabel: s.deviceLabel,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.absoluteExpiresAt.toISOString(),
    }));
  }

  toAuthUser(session: SessionWithUser): AuthUser {
    return {
      id: session.user.id,
      email: session.user.email,
      emailVerified: Boolean(session.user.emailVerifiedAt),
      timezone: session.user.profile?.timezone ?? 'UTC',
      roles: session.user.roles.map((r) => r.role as AdminRole),
      sessionId: session.id,
      status: session.user.status,
    };
  }

  setCookies(res: Response, token: string, absoluteExpiresAt: Date) {
    const base = { sameSite: 'lax' as const, secure: this.env.COOKIE_SECURE, path: '/', domain: this.env.COOKIE_DOMAIN || undefined, expires: absoluteExpiresAt };
    res.cookie(COOKIE.session, token, { ...base, httpOnly: true });
    // Non-secret indicator so the web app's route protection (UX only) can tell a session probably exists.
    res.cookie(COOKIE.indicator, '1', { ...base, httpOnly: false });
  }

  clearCookies(res: Response) {
    const base = { sameSite: 'lax' as const, secure: this.env.COOKIE_SECURE, path: '/', domain: this.env.COOKIE_DOMAIN || undefined };
    res.clearCookie(COOKIE.session, { ...base, httpOnly: true });
    res.clearCookie(COOKIE.indicator, base);
  }
}

/** Coarse, non-identifying device label ("Firefox on macOS") from the user agent. */
export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /curl|node|undici|supertest|axios/i.test(ua) ? 'API client' : 'Browser';
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  return os ? `${browser} on ${os}` : browser;
}

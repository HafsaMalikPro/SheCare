import { Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FEATURE_FLAGS, featureFlagUpdateSchema, privacyAccessSchema, roleChangeSchema, type FeatureFlagKey } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../../common/auth-decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZQuery } from '../../common/zod';
import { AuditService } from '../../infrastructure/audit';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { MailService } from '../../infrastructure/mail';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService } from '../../infrastructure/queue';
import { RedisService } from '../../infrastructure/redis';
import { StorageService } from '../../infrastructure/storage';
import { AssistantService } from '../assistant/assistant.service';
import { RECORD_RESOURCES } from '../records/registry';
import { RecordsService } from '../records/records.service';

/**
 * Admin portal API (FR-ADM-*). Deny by default; every action is audited. Staff never get default access to
 * health records (§7.1): support sees account metadata only, and the privacy officer sees record COUNTS within
 * an audited, reason-stated privacy request that the user can see in their Privacy Center (FR-PRIV-08).
 */
@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly flags: FeatureFlagService,
    private readonly assistant: AssistantService,
    private readonly redis: RedisService,
    private readonly queues: QueueService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly records: RecordsService,
  ) {}

  @RequirePermission('users.metadata')
  @Get('users')
  async users(@ZQuery(z.object({ email: z.string().trim().max(254).optional() })) q: { email?: string }) {
    const rows = await this.prisma.user.findMany({
      where: q.email ? { email: { contains: q.email, mode: 'insensitive' } } : {},
      select: { id: true, email: true, status: true, emailVerifiedAt: true, createdAt: true, onboardingCompletedAt: true, roles: { select: { role: true } }, _count: { select: { sessions: { where: { revokedAt: null } } } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    await this.audit.record({ action: 'admin.users_searched', meta: { query: q.email ? 'email' : 'none', results: rows.length } });
    return rows.map((u) => ({ id: u.id, email: u.email, status: u.status, emailVerified: Boolean(u.emailVerifiedAt), onboarded: Boolean(u.onboardingCompletedAt), createdAt: u.createdAt, roles: u.roles.map((r) => r.role), activeSessions: u._count.sessions }));
  }

  @RequirePermission('roles.manage')
  @Post('users/:id/roles')
  @HttpCode(200)
  async role(@CurrentUser() actor: AuthUser, @UuidParam('id') id: string, @ZBody(roleChangeSchema) body: z.infer<typeof roleChangeSchema>) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw Errors.notFound('User');
    if (id === actor.id && body.role === 'super_admin' && !body.grant) throw Errors.invalid('SELF_DEMOTION', 'You cannot remove your own super admin role.');
    if (body.grant) await this.prisma.userRoleAssignment.upsert({ where: { userId_role: { userId: id, role: body.role } }, create: { userId: id, role: body.role, grantedById: actor.id }, update: {} });
    else await this.prisma.userRoleAssignment.deleteMany({ where: { userId: id, role: body.role } });
    // Privilege change: end the target's sessions so new permissions apply on next sign-in (FR-AUTH-04).
    await this.prisma.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'privilege_change' } });
    await this.audit.record({ action: body.grant ? 'admin.role_granted' : 'admin.role_revoked', actorType: 'admin', subjectUserId: id, resourceType: 'user_role', meta: { role: body.role } });
    return { userId: id, roles: (await this.prisma.userRoleAssignment.findMany({ where: { userId: id } })).map((r) => r.role) };
  }

  @RequirePermission('flags.manage')
  @Get('feature-flags')
  async listFlags() {
    const values = await this.flags.all();
    return Object.entries(FEATURE_FLAGS).map(([key, def]) => ({ key, description: def.description, default: def.default, enabled: values[key as FeatureFlagKey] }));
  }

  @RequirePermission('flags.manage')
  @Patch('feature-flags/:key')
  async setFlag(@CurrentUser() actor: AuthUser, @Param('key') key: string, @ZBody(featureFlagUpdateSchema) body: z.infer<typeof featureFlagUpdateSchema>) {
    if (!(key in FEATURE_FLAGS)) throw Errors.notFound('Feature flag');
    if (key === 'ai_assistant' && body.enabled) {
      const gate = await this.assistant.readiness();
      if (!gate.ready) throw Errors.conflict('AI_READINESS_GATE', 'The AI readiness gate has unmet checks.', gate.checks.filter((c) => !c.ok).map((c) => ({ field: c.key, issue: c.label })));
    }
    await this.prisma.featureFlag.upsert({ where: { key }, create: { key, enabled: body.enabled, description: FEATURE_FLAGS[key as FeatureFlagKey].description, updatedById: actor.id }, update: { enabled: body.enabled, updatedById: actor.id } });
    this.flags.invalidate();
    await this.audit.record({ action: 'admin.flag_changed', actorType: 'admin', resourceType: 'feature_flag', resourceId: key, meta: { enabled: body.enabled } });
    return this.listFlags();
  }

  @RequirePermission('audit.read')
  @Get('audit-logs')
  async auditLogs(@ZQuery(z.object({ subjectUserId: z.uuid().optional(), action: z.string().max(80).optional(), before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(200).default(100) })) q: { subjectUserId?: string; action?: string; before?: string; limit: number }) {
    const rows = await this.prisma.auditLog.findMany({
      where: { ...(q.subjectUserId ? { subjectUserId: q.subjectUserId } : {}), ...(q.action ? { action: { startsWith: q.action } } : {}), ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    });
    return rows;
  }

  @RequirePermission('privacy.requests')
  @Get('privacy-requests')
  async privacyRequests() {
    const [exports, deletions] = await Promise.all([
      this.prisma.dataExportRequest.findMany({ orderBy: { requestedAt: 'desc' }, take: 100, select: { id: true, userId: true, status: true, requestedAt: true, completedAt: true, attempts: true, error: true } }),
      this.prisma.deletionRequest.findMany({ orderBy: { requestedAt: 'desc' }, take: 100, select: { id: true, userId: true, subjectRef: true, status: true, requestedAt: true, scheduledPurgeAt: true, completedAt: true, completionRecord: true, error: true } }),
    ]);
    return { exports, deletions };
  }

  /** Scoped, reason-stated access for a privacy request: account metadata and record counts only. */
  @RequirePermission('privacy.requests')
  @Post('privacy-requests/users/:userId/access')
  async scopedAccess(@CurrentUser() actor: AuthUser, @UuidParam('userId') userId: string, @ZBody(privacyAccessSchema) body: z.infer<typeof privacyAccessSchema>) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, status: true, createdAt: true } });
    if (!user) throw Errors.notFound('User');
    await this.prisma.dataAccessEvent.create({ data: { subjectUserId: userId, actorUserId: actor.id, actorRole: 'privacy_officer', reason: body.reason, resourceType: 'record_counts' } });
    await this.audit.record({ action: 'admin.privacy_scoped_access', actorType: 'admin', subjectUserId: userId, resourceType: 'user', resourceId: userId });
    const counts: Record<string, number> = {
      periodEntries: await this.prisma.periodEntry.count({ where: { ownerUserId: userId } }),
      symptomLogs: await this.prisma.symptomLog.count({ where: { ownerUserId: userId } }),
      documents: await this.prisma.document.count({ where: { ownerUserId: userId } }),
    };
    for (const def of RECORD_RESOURCES) counts[def.model] = await this.records.delegate(def).count({ where: { ownerUserId: userId } });
    return { user, counts, consents: await this.prisma.consentRecord.findMany({ where: { userId }, select: { purpose: true, granted: true, recordedAt: true }, orderBy: { recordedAt: 'desc' } }) };
  }

  @RequirePermission('system.health')
  @Get('system/health')
  async system() {
    const database = await this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const failedWebhooks = await this.prisma.webhookEvent.count({ where: { status: 'failed' } });
    const failedReports = await this.prisma.healthReport.count({ where: { status: 'failed' } });
    const failedExports = await this.prisma.dataExportRequest.count({ where: { status: 'failed' } });
    return {
      database,
      redis: await this.redis.ping(),
      queues: await this.queues.counts(),
      storage: this.storage.driver,
      mail: this.mail.providerName,
      failures: { webhooks: failedWebhooks, reports: failedReports, exports: failedExports },
      checkedAt: new Date().toISOString(),
    };
  }
}

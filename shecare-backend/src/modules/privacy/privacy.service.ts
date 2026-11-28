import { Inject, Injectable, Logger } from '@nestjs/common';
import * as argon2 from 'argon2';
import { strToU8, zipSync } from 'fflate';
import {
  CONSENT_PURPOSES, OPTIONAL_CONSENT_PURPOSES, RECORD_TYPE_LABELS, RECORD_TYPES, toLocalDate,
  type ConsentHistoryItem, type ConsentPurpose, type ConsentState, type PrivacyRequest,
} from 'shecare-shared';
import { ENV, type Env } from '../../config/configuration';
import { FieldCipher, hmac } from '../../common/crypto';
import { Errors } from '../../common/errors';
import { currentContext, type AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService } from '../../infrastructure/queue';
import { StorageService } from '../../infrastructure/storage';
import { EmailJobsService } from '../mailer/email-jobs.service';
import { RECORD_RESOURCES } from '../records/registry';
import { RecordsService } from '../records/records.service';
import { TimelineService } from '../timeline/timeline.service';
import { toCsv } from '../reports/csv';

/**
 * Privacy Control Center backend (FR-PRIV-*): consent ledger, export, deletion, data map and staff-access events.
 * Nothing here is ever gated by a subscription (NN-3).
 */
@Injectable()
export class PrivacyService {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly queues: QueueService,
    private readonly storage: StorageService,
    private readonly timeline: TimelineService,
    private readonly records: RecordsService,
    private readonly cipher: FieldCipher,
    private readonly emails: EmailJobsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /* ───────────── consent ───────────── */

  async consents(userId: string): Promise<{ current: ConsentState[]; history: ConsentHistoryItem[] }> {
    const [versions, records] = await Promise.all([
      this.prisma.consentVersion.findMany({ orderBy: [{ purpose: 'asc' }, { version: 'desc' }] }),
      this.prisma.consentRecord.findMany({ where: { userId }, include: { consentVersion: true }, orderBy: { recordedAt: 'desc' } }),
    ]);
    const current = CONSENT_PURPOSES.map((purpose) => {
      const latestVersion = versions.find((v) => v.purpose === purpose)!;
      const latest = records.find((r) => r.purpose === purpose);
      // A new consent version for an optional purpose requires a fresh choice: older grants do not carry over.
      const granted = latest ? latest.granted && (purpose === 'essential' || latest.consentVersion.version === latestVersion.version) : false;
      return { purpose, granted, version: latestVersion.version, title: latestVersion.title, description: latestVersion.description, recordedAt: latest?.recordedAt.toISOString() ?? null, required: purpose === 'essential' };
    });
    const history = records.map((r) => ({ id: r.id, purpose: r.purpose as ConsentPurpose, granted: r.granted, version: r.consentVersion.version, recordedAt: r.recordedAt.toISOString(), source: r.source }));
    return { current, history };
  }

  async hasConsent(userId: string, purpose: ConsentPurpose): Promise<boolean> {
    const state = await this.consents(userId);
    return state.current.find((c) => c.purpose === purpose)?.granted ?? false;
  }

  /** Append-only grant/withdraw (FR-PRIV-01/02). Withdrawal takes effect immediately for new processing. */
  async changeConsents(user: AuthUser, changes: { purpose: ConsentPurpose; granted: boolean }[], source = 'privacy_center') {
    if (changes.some((c) => c.purpose === 'essential' && !c.granted)) {
      throw Errors.invalid('ESSENTIAL_CONSENT_REQUIRED', 'Essential processing is needed to keep your records. To stop it, delete your account from the Privacy Center.');
    }
    const ctx = currentContext();
    await this.prisma.$transaction(async (tx) => {
      for (const c of changes.filter((x) => OPTIONAL_CONSENT_PURPOSES.includes(x.purpose))) {
        const version = await tx.consentVersion.findFirstOrThrow({ where: { purpose: c.purpose }, orderBy: { version: 'desc' } });
        await tx.consentRecord.create({ data: { userId: user.id, consentVersionId: version.id, purpose: c.purpose, granted: c.granted, source, ipHash: ctx?.ipHash, userAgent: ctx?.userAgent } });
        await this.audit.record({ action: c.granted ? 'consent.granted' : 'consent.withdrawn', subjectUserId: user.id, resourceType: 'consent', meta: { purpose: c.purpose, version: version.version } }, tx);
      }
    });
    return this.consents(user.id);
  }

  /* ───────────── requests ───────────── */

  async requests(userId: string): Promise<PrivacyRequest[]> {
    const [exports, deletions] = await Promise.all([
      this.prisma.dataExportRequest.findMany({ where: { userId }, orderBy: { requestedAt: 'desc' }, take: 20 }),
      this.prisma.deletionRequest.findMany({ where: { userId }, orderBy: { requestedAt: 'desc' }, take: 5 }),
    ]);
    const now = Date.now();
    return [
      ...exports.map((e) => ({
        id: e.id,
        type: 'export' as const,
        status: (e.status === 'ready' || e.status === 'downloaded') && e.expiresAt && e.expiresAt.getTime() < now ? 'expired' : e.status,
        requestedAt: e.requestedAt.toISOString(),
        completedAt: e.completedAt?.toISOString() ?? null,
        expiresAt: e.expiresAt?.toISOString() ?? null,
        sizeBytes: e.sizeBytes,
      })),
      ...deletions.map((d) => ({ id: d.id, type: 'deletion' as const, status: d.status, requestedAt: d.requestedAt.toISOString(), completedAt: d.completedAt?.toISOString() ?? null, expiresAt: null, scheduledPurgeAt: d.scheduledPurgeAt.toISOString() })),
    ].sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));
  }

  async requestExport(user: AuthUser) {
    const open = await this.prisma.dataExportRequest.findFirst({ where: { userId: user.id, status: { in: ['requested', 'processing'] } } });
    const req = open ?? (await this.prisma.dataExportRequest.create({ data: { userId: user.id } }));
    if (!open) {
      await this.audit.record({ action: 'privacy.export_requested', subjectUserId: user.id, resourceType: 'export_request', resourceId: req.id });
      const queued = await this.queues.add('privacy', { kind: 'export', requestId: req.id }, { jobId: `export_${req.id}` });
      // Without the queue the export is built inline so the request never silently stalls (NFR-REL-01).
      if (!queued) await this.buildExport(req.id).catch((e) => this.logger.error(`Inline export failed: ${(e as Error).message}`));
    }
    return (await this.requests(user.id)).find((r) => r.id === req.id)!;
  }

  async exportDownloadUrl(user: AuthUser, id: string) {
    const req = await this.prisma.dataExportRequest.findFirst({ where: { id, userId: user.id } });
    if (!req) throw Errors.notFound('Export');
    if (!['ready', 'downloaded'].includes(req.status) || !req.objectKey) throw Errors.conflict('EXPORT_NOT_READY', 'Your export is still being prepared.');
    if (req.expiresAt && req.expiresAt.getTime() < Date.now()) throw Errors.conflict('EXPORT_EXPIRED', 'This export has expired. Request a new one.');
    const url = await this.storage.signedDownload(req.objectKey, `shecare-export-${toLocalDate(req.requestedAt)}.zip`, 'application/zip');
    await this.prisma.dataExportRequest.update({ where: { id }, data: { status: 'downloaded' } });
    await this.audit.record({ action: 'privacy.export_downloaded', subjectUserId: user.id, resourceType: 'export_request', resourceId: id });
    return url;
  }

  /** Deletion requires re-authentication (§11.7). A grace period lets the user cancel; then the worker purges everything. */
  async requestDeletion(user: AuthUser, password: string) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await argon2.verify(row.passwordHash, password).catch(() => false))) throw Errors.invalid('INVALID_CREDENTIALS', 'Your password is incorrect.');
    const existing = await this.prisma.deletionRequest.findFirst({ where: { userId: user.id, status: 'confirmed' } });
    if (existing) return (await this.requests(user.id)).find((r) => r.id === existing.id)!;
    const scheduledPurgeAt = new Date(Date.now() + this.env.DELETION_GRACE_DAYS * 86_400_000);
    const req = await this.prisma.$transaction(async (tx) => {
      const r = await tx.deletionRequest.create({ data: { userId: user.id, subjectRef: hmac(this.env.SESSION_SECRET, `subject:${user.id}`), scheduledPurgeAt } });
      await tx.user.update({ where: { id: user.id }, data: { status: 'pending_deletion' } });
      await this.audit.record({ action: 'privacy.deletion_requested', subjectUserId: user.id, resourceType: 'deletion_request', resourceId: r.id, meta: { graceDays: this.env.DELETION_GRACE_DAYS } }, tx);
      return r;
    });
    await this.queues.add('privacy', { kind: 'purge', requestId: req.id }, { jobId: `purge_${req.id}`, delay: Math.max(0, scheduledPurgeAt.getTime() - Date.now()) });
    await this.emails.dispatch({ kind: 'privacy_update', userId: user.id }, `privacy_update:${user.id}:${req.id}`);
    return (await this.requests(user.id)).find((r) => r.id === req.id)!;
  }

  async cancelDeletion(user: AuthUser) {
    const req = await this.prisma.deletionRequest.findFirst({ where: { userId: user.id, status: 'confirmed' } });
    if (!req) throw Errors.notFound('Deletion request');
    await this.prisma.$transaction(async (tx) => {
      await tx.deletionRequest.update({ where: { id: req.id }, data: { status: 'cancelled', cancelledAt: new Date() } });
      await tx.user.update({ where: { id: user.id }, data: { status: 'active' } });
      await this.audit.record({ action: 'privacy.deletion_cancelled', subjectUserId: user.id, resourceType: 'deletion_request', resourceId: req.id }, tx);
    });
    const job = await this.queues.queue('privacy').getJob(`purge_${req.id}`).catch(() => null);
    await job?.remove().catch(() => undefined);
    return this.requests(user.id);
  }

  async accessEvents(userId: string) {
    const rows = await this.prisma.dataAccessEvent.findMany({ where: { subjectUserId: userId }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((r) => ({ id: r.id, actorRole: r.actorRole, reason: r.reason, resourceType: r.resourceType, createdAt: r.createdAt.toISOString() }));
  }

  /** Plain-language data map (FR-PRIV-05) built from the actual configuration. */
  dataMap() {
    const storageVendor = this.env.STORAGE_DRIVER === 's3' ? 'Cloudflare R2 (private bucket, encrypted at rest)' : 'Local encrypted disk (development)';
    return {
      categories: [
        { name: 'Account', examples: 'Email, hashed password, sign-in sessions (device type, approximate time)', purpose: 'Signing in and keeping your account secure', storage: 'SheCare database (PostgreSQL, private network)', retention: 'Until you delete your account. Ended sessions are removed after 30 days.' },
        { name: 'Profile and preferences', examples: 'Name you choose, country, language, timezone, units, goals, life stages, modules', purpose: 'Showing dates correctly and the modules you picked', storage: 'SheCare database', retention: 'Until you delete your account' },
        { name: 'Health records you add', examples: 'Periods, symptoms, mood, sleep, measurements and the life-stage records you choose to keep', purpose: 'Your timeline, calendar, reports and exports', storage: 'SheCare database; some free-text fields are additionally encrypted', retention: 'Until you delete them or your account' },
        { name: 'Recently deleted', examples: 'Records you deleted (encrypted copy), so you can restore a mistake', purpose: 'Undo and restore', storage: 'SheCare database, encrypted', retention: '30 days after you delete them, or straight away if you choose “Delete now”. Removed with your account' },
        { name: 'Estimates', examples: 'Estimated period ranges and how they were calculated', purpose: 'Showing clearly labelled estimates', storage: 'SheCare database, separate from your confirmed records', retention: 'Recalculated when your records change; deleted with your account' },
        { name: 'Documents and reports', examples: 'Files you upload, reports and exports you request', purpose: 'Keeping documents with your records and sharing reports you choose to share', storage: storageVendor, retention: `Documents until you delete them; reports ${this.env.REPORT_TTL_DAYS} days; exports ${this.env.EXPORT_TTL_DAYS} days` },
        { name: 'Consent and privacy requests', examples: 'Each consent choice, export and deletion request', purpose: 'Proving your choices were respected', storage: 'SheCare database', retention: 'Kept as an auditable record. After account deletion only a de-identified completion record remains.' },
        { name: 'Security audit log', examples: 'Sign-ins, password changes, record edits (field names only, never values)', purpose: 'Security and correction history', storage: 'SheCare database (append-only)', retention: 'Kept for security; contains no health values' },
      ],
      neverDone: [
        'We never sell, rent or share your health records for advertising.',
        'There are no advertising or third-party tracking scripts in the signed-in app.',
        'Estimates are never saved as confirmed health records.',
        'We never infer pregnancy, a condition or a life stage from your entries.',
      ],
      subprocessors: [
        { name: 'Hostinger', purpose: 'API and database hosting (private server)', region: 'Configured per deployment' },
        { name: 'Cloudflare', purpose: 'DNS, TLS, firewall and private file storage (R2)', region: 'Global edge; R2 bucket region per deployment' },
        { name: 'Vercel', purpose: 'Website hosting (no health data stored)', region: 'Global edge' },
        { name: 'Email provider (SMTP)', purpose: 'Account and reminder emails without health details', region: 'Configured per deployment' },
        ...(this.env.STRIPE_SECRET_KEY ? [{ name: 'Stripe', purpose: 'Payments for optional premium features', region: 'EU/US' }] : []),
        ...(this.env.AI_PROVIDER === 'anthropic' ? [{ name: 'Anthropic', purpose: 'Optional education assistant (only with your consent)', region: 'US' }] : []),
      ],
      deletion: { graceDays: this.env.DELETION_GRACE_DAYS, note: 'During the grace period you can cancel. Afterwards all records, files and sessions are permanently removed. Encrypted backups age out within 30 days.' },
    };
  }

  /* ───────────── worker jobs ───────────── */

  /** Machine-readable (JSON + CSV) and human-readable (README) export bundle (FR-PRIV-03). */
  async buildExport(requestId: string) {
    const req = await this.prisma.dataExportRequest.findUnique({ where: { id: requestId } });
    if (!req || !['requested', 'processing', 'failed'].includes(req.status)) return;
    await this.prisma.dataExportRequest.update({ where: { id: requestId }, data: { status: 'processing', attempts: { increment: 1 } } });
    try {
      const userId = req.userId;
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true, preference: true, goals: true, lifeStages: true, moduleSettings: true, notifPreference: true } });
      const files: Record<string, Uint8Array> = {};
      const data: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        account: { id: user.id, email: user.email, createdAt: user.createdAt, emailVerifiedAt: user.emailVerifiedAt },
        profile: user.profile,
        preferences: user.preference,
        goals: user.goals.map((g) => g.goal),
        lifeStageHistory: user.lifeStages.map((s) => ({ stage: s.stage, startedAt: s.startedAt, endedAt: s.endedAt })),
        modules: user.moduleSettings.map((m) => ({ module: m.module, enabled: m.enabled })),
        notificationPreferences: user.notifPreference,
        consents: (await this.consents(userId)).history,
      };
      const periods = await this.prisma.periodEntry.findMany({ where: { ownerUserId: userId }, include: { flows: true }, orderBy: { startDate: 'asc' } });
      data.periodEntries = periods.map((p) => ({ id: p.id, startDate: toLocalDate(p.startDate), endDate: p.endDate ? toLocalDate(p.endDate) : null, timezone: p.timezone, source: p.source, notes: p.notes, flows: p.flows.map((f) => ({ date: toLocalDate(f.localDate), flow: f.flow })), createdAt: p.createdAt, updatedAt: p.updatedAt }));
      const symptoms = await this.prisma.symptomLog.findMany({ where: { ownerUserId: userId }, include: { symptomDefinition: true, customSymptom: true }, orderBy: { localDate: 'asc' } });
      data.symptomLogs = symptoms.map((s) => ({ id: s.id, symptom: s.symptomDefinition?.name ?? s.customSymptom?.name, localDate: toLocalDate(s.localDate), occurredAt: s.occurredAt, timezone: s.timezone, severity: s.severity, notes: s.notes, tags: s.tags }));
      data.customSymptoms = await this.prisma.userCustomSymptom.findMany({ where: { ownerUserId: userId }, select: { name: true, category: true, archivedAt: true } });
      for (const def of RECORD_RESOURCES) {
        const rows = await this.records.delegate(def).findMany({ where: { ownerUserId: userId }, orderBy: { id: 'asc' } });
        data[def.model] = rows.map((r: Record<string, unknown>) => this.records.serialize(def, r));
      }
      const pregnancies = await this.prisma.pregnancy.findMany({ where: { ownerUserId: userId }, include: { birthRecord: true } });
      data.pregnancies = pregnancies.map((p) => ({ ...p, startedOn: p.startedOn && toLocalDate(p.startedOn), estimatedDueDate: p.estimatedDueDate && toLocalDate(p.estimatedDueDate), endedOn: p.endedOn && toLocalDate(p.endedOn), birthRecord: p.birthRecord && { ...p.birthRecord, notes: this.cipher.decrypt(p.birthRecord.notes) } }));
      data.profiles = {
        fertility: await this.prisma.fertilityProfile.findUnique({ where: { ownerUserId: userId } }),
        menopause: await this.prisma.menopauseProfile.findUnique({ where: { ownerUserId: userId } }),
        nutrition: await this.prisma.nutritionPreference.findUnique({ where: { ownerUserId: userId } }),
      };
      data.estimates = {
        note: 'Estimates are calculations by SheCare, not health records.',
        runs: await this.prisma.predictionRun.findMany({ where: { ownerUserId: userId }, include: { predictions: true }, orderBy: { calculatedAt: 'desc' }, take: 50 }),
      };
      const conversations = await this.prisma.aIConversation.findMany({ where: { ownerUserId: userId }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
      data.assistantConversations = conversations.map((c) => ({ id: c.id, title: c.title, createdAt: c.createdAt, messages: c.messages.map((m) => ({ role: m.role, content: this.cipher.decrypt(m.content), citations: m.citations, createdAt: m.createdAt })) }));
      data.supportTickets = await this.prisma.supportTicket.findMany({ where: { userId }, include: { replies: true } });
      data.documents = await this.prisma.document.findMany({ where: { ownerUserId: userId }, select: { id: true, fileName: true, mimeType: true, sizeBytes: true, category: true, notes: true, status: true, createdAt: true } });
      files['data.json'] = strToU8(JSON.stringify(data, null, 2));

      const all = await this.timeline.collect(userId, '1900-01-01', '2200-12-31', [...RECORD_TYPES], 200_000);
      files['timeline.csv'] = strToU8(toCsv(['date', 'time_utc', 'type', 'title', 'detail', 'notes'], all.map((i) => [i.localDate, i.occurredAt ?? '', RECORD_TYPE_LABELS[i.type], i.title, i.detail ?? '', i.notes ?? ''])));

      let docBytes = 0;
      for (const d of await this.prisma.document.findMany({ where: { ownerUserId: userId, status: 'available' } })) {
        if (docBytes + d.sizeBytes > 200 * 1024 * 1024) break;
        try {
          files[`documents/${d.id}-${d.fileName.replace(/[^\w.\- ]/g, '_')}`] = new Uint8Array(await this.storage.get(d.objectKey));
          docBytes += d.sizeBytes;
        } catch {
          /* object missing: metadata remains in data.json */
        }
      }
      files['README.txt'] = strToU8(readme(user.email, Object.keys(files)));
      const zip = Buffer.from(zipSync(files, { level: 6 }));
      const key = `exports/${userId}/${requestId}.zip`;
      await this.storage.put(key, zip, 'application/zip');
      await this.prisma.dataExportRequest.update({ where: { id: requestId }, data: { status: 'ready', objectKey: key, sizeBytes: zip.length, completedAt: new Date(), expiresAt: new Date(Date.now() + this.env.EXPORT_TTL_DAYS * 86_400_000), error: null } });
      await this.audit.record({ action: 'privacy.export_ready', actorType: 'system', actorId: null, subjectUserId: userId, resourceType: 'export_request', resourceId: requestId, meta: { bytes: zip.length } });
      await this.emails.dispatch({ kind: 'privacy_update', userId }, `privacy_update:${userId}:${requestId}`);
    } catch (e) {
      await this.prisma.dataExportRequest.update({ where: { id: requestId }, data: { status: 'failed', error: 'Export failed; it will be retried automatically.' } });
      throw e;
    }
  }

  /** Permanent purge after the grace period (FR-PRIV-04). Leaves a de-identified, auditable completion record. */
  async purge(requestId: string) {
    const req = await this.prisma.deletionRequest.findUnique({ where: { id: requestId } });
    if (!req || !req.userId || !['confirmed', 'purging', 'failed'].includes(req.status)) return;
    if (req.scheduledPurgeAt.getTime() > Date.now() + 1000) return;
    const userId = req.userId;
    await this.prisma.deletionRequest.update({ where: { id: requestId }, data: { status: 'purging' } });
    try {
      const [docs, reports, exports] = await Promise.all([
        this.prisma.document.findMany({ where: { ownerUserId: userId }, select: { objectKey: true } }),
        this.prisma.healthReport.findMany({ where: { ownerUserId: userId, objectKey: { not: null } }, select: { objectKey: true } }),
        this.prisma.dataExportRequest.findMany({ where: { userId, objectKey: { not: null } }, select: { objectKey: true } }),
      ]);
      const keys = [...docs, ...reports, ...exports].map((o) => o.objectKey!).filter(Boolean);
      for (const k of keys) await this.storage.delete(k);
      const counts: Record<string, number> = {
        periodEntries: await this.prisma.periodEntry.count({ where: { ownerUserId: userId } }),
        symptomLogs: await this.prisma.symptomLog.count({ where: { ownerUserId: userId } }),
        documents: docs.length,
        storageObjects: keys.length,
      };
      for (const def of RECORD_RESOURCES) counts[def.model] = await this.records.delegate(def).count({ where: { ownerUserId: userId } });
      // Cascades remove every owned row, sessions included. DeletionRequest.userId becomes NULL (FK SET NULL).
      await this.prisma.user.delete({ where: { id: userId } });
      await this.prisma.deletionRequest.update({ where: { id: requestId }, data: { status: 'completed', completedAt: new Date(), completionRecord: { purgedAt: new Date().toISOString(), counts } } });
      await this.audit.record({ action: 'privacy.deletion_completed', actorType: 'system', actorId: null, subjectUserId: userId, resourceType: 'deletion_request', resourceId: requestId, meta: { storageObjects: keys.length } });
    } catch (e) {
      await this.prisma.deletionRequest.update({ where: { id: requestId }, data: { status: 'failed', error: (e as Error).message.slice(0, 300) } });
      throw e;
    }
  }

  /** Sweep: purge any confirmed request whose grace period has passed (covers lost delayed jobs). */
  async purgeDue() {
    const due = await this.prisma.deletionRequest.findMany({ where: { status: { in: ['confirmed', 'failed'] }, scheduledPurgeAt: { lte: new Date() }, userId: { not: null } }, select: { id: true } });
    for (const d of due) await this.purge(d.id).catch((e) => this.logger.error(`Purge ${d.id} failed: ${(e as Error).message}`));
    return due.length;
  }
}

function readme(email: string, files: string[]) {
  return `SheCare data export
===================

Account: ${email}
Created: ${new Date().toISOString()}

What is inside
--------------
- data.json     Everything SheCare stores about you, in a machine-readable format.
- timeline.csv  Your confirmed records in date order (opens in any spreadsheet app).
- documents/    Files you uploaded (if any).

Estimates (for example estimated period ranges) are included separately in data.json
under "estimates". They are calculations, not health records.

Files in this export: ${files.length + 1}
`;
}

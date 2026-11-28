import { reportError, scrubMessage } from '../infrastructure/error-reporting';
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import { ENV, type Env } from '../config/configuration';
import { PrismaService } from '../infrastructure/prisma.service';
import { QueueService, QUEUES, redisConnection, type JobPayloads, type QueueName } from '../infrastructure/queue';
import { StorageService } from '../infrastructure/storage';
import { AssistantService } from '../modules/assistant/assistant.service';
import { ContentService } from '../modules/content/content.service';
import { DocumentsService } from '../modules/documents/documents.service';
import { ImportsService } from '../modules/imports/imports.service';
import { EmailJobsService } from '../modules/mailer/email-jobs.service';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { PredictionsService } from '../modules/predictions/predictions.service';
import { PrivacyService } from '../modules/privacy/privacy.service';
import { ReportsService } from '../modules/reports/reports.service';

/**
 * BullMQ processors (§14.5). Jobs are idempotent (handlers re-check state), retried with backoff (queue defaults)
 * and kept in the failed set when exhausted — the dead-letter queue, surfaced in Admin → System health.
 * Payloads hold IDs only.
 */
@Injectable()
export class Processors implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Worker');
  private readonly workers: Worker[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly queues: QueueService,
    private readonly emails: EmailJobsService,
    private readonly predictions: PredictionsService,
    private readonly reports: ReportsService,
    private readonly privacy: PrivacyService,
    private readonly documents: DocumentsService,
    private readonly notifications: NotificationsService,
    private readonly content: ContentService,
    private readonly assistant: AssistantService,
    private readonly imports: ImportsService,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  handlers(): { [N in QueueName]: (data: JobPayloads[N]) => Promise<unknown> } {
    return {
      email: (d) => this.emails.handle(d),
      predictions: (d) => this.predictions.recalculate(d.userId, d.trigger),
      reports: (d) => this.reports.generate(d.reportId),
      privacy: (d) => (d.kind === 'export' ? this.privacy.buildExport(d.requestId) : this.privacy.purge(d.requestId)),
      documents: (d) => this.documents.scan(d.documentId),
      notifications: (d) => (d.kind === 'scan' ? this.notifications.scan() : Promise.resolve()),
      maintenance: (d) => this.maintenance(d.kind),
    };
  }

  async onApplicationBootstrap() {
    const connection = redisConnection(this.env.REDIS_URL);
    const handlers = this.handlers() as Record<QueueName, (data: unknown) => Promise<unknown>>;
    for (const name of Object.values(QUEUES)) {
      const w = new Worker(name, async (job: Job) => handlers[name](job.data), { connection, concurrency: name === 'email' ? 5 : 2 });
      w.on('failed', (job, err) => {
        this.logger.warn(`${name} job ${job?.id} failed (attempt ${job?.attemptsMade}): ${scrubMessage(err.message || err.name)}`);
        // Report only when retries are exhausted (the job lands in the dead-letter set).
        if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) reportError(err, { queue: name, jobName: job.name, dlq: 'true' });
      });
      w.on('error', (err) => this.logger.error(`${name} worker error: ${err.message}`));
      this.workers.push(w);
    }
    // Scheduled jobs (idempotent; one schedule per key regardless of worker count).
    await this.queues.queue('notifications').upsertJobScheduler('reminder-scan', { pattern: '*/15 * * * *' }, { name: 'scan', data: { kind: 'scan' } });
    await this.queues.queue('maintenance').upsertJobScheduler('retention', { pattern: '17 * * * *' }, { name: 'retention', data: { kind: 'retention' } });
    await this.queues.queue('maintenance').upsertJobScheduler('deletion-due', { pattern: '*/30 * * * *' }, { name: 'deletion_due', data: { kind: 'deletion_due' } });
    await this.queues.queue('maintenance').upsertJobScheduler('content-review-due', { pattern: '5 3 * * *' }, { name: 'content_review_due', data: { kind: 'content_review_due' } });
    this.logger.log(`Worker processing ${this.workers.length} queues`);
  }

  async maintenance(kind: JobPayloads['maintenance']['kind']) {
    if (kind === 'deletion_due') return this.privacy.purgeDue();
    if (kind === 'content_review_due') return this.content.markReviewDue();
    return this.retention();
  }

  /** Retention sweeps (FR-PRIV-09, G-07 proposed schedule). */
  async retention() {
    const now = new Date();
    const expiredExports = await this.prisma.dataExportRequest.findMany({ where: { status: { in: ['ready', 'downloaded'] }, expiresAt: { lt: now } } });
    for (const e of expiredExports) {
      if (e.objectKey) await this.storage.delete(e.objectKey);
      await this.prisma.dataExportRequest.update({ where: { id: e.id }, data: { status: 'expired', objectKey: null } });
    }
    const expiredReports = await this.prisma.healthReport.findMany({ where: { status: 'ready', expiresAt: { lt: now } } });
    for (const r of expiredReports) {
      if (r.objectKey) await this.storage.delete(r.objectKey);
      await this.prisma.healthReport.update({ where: { id: r.id }, data: { status: 'expired', objectKey: null } });
    }
    const monthAgo = new Date(now.getTime() - 30 * 86_400_000);
    const sessions = await this.prisma.authSession.deleteMany({ where: { OR: [{ revokedAt: { lt: monthAgo } }, { absoluteExpiresAt: { lt: monthAgo } }, { idleExpiresAt: { lt: monthAgo } }] } });
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const tokens = (await this.prisma.emailVerification.deleteMany({ where: { expiresAt: { lt: weekAgo } } })).count + (await this.prisma.passwordReset.deleteMany({ where: { expiresAt: { lt: weekAgo } } })).count;
    const idem = await this.prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: now } } });
    // Recently deleted: past the 30-day restore window, removed permanently.
    const trash = await this.prisma.deletedRecord.deleteMany({ where: { expiresAt: { lte: now } } });
    const result = {
      exports: expiredExports.length,
      reports: expiredReports.length,
      sessions: sessions.count,
      deletedRecordsPurged: trash.count,
      tokens,
      idempotencyKeys: idem.count,
      abandonedUploads: await this.documents.sweepAbandoned(),
      staleImports: await this.imports.pruneStale(),
      notifications: await this.notifications.prune(),
      conversations: await this.assistant.pruneConversations(),
    };
    this.logger.log(`Retention sweep: ${JSON.stringify(result)}`);
    return result;
  }

  async onModuleDestroy() {
    await Promise.allSettled(this.workers.map((w) => w.close()));
  }
}

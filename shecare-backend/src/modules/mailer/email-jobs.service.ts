import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/configuration';
import { FieldCipher } from '../../common/crypto';
import { MailService, MailTemplates, type MailMessage } from '../../infrastructure/mail';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService, type JobPayloads } from '../../infrastructure/queue';

type EmailJob = JobPayloads['email'];

/**
 * Transactional email jobs (§14.5 `email` queue). Enqueued with an idempotency job ID
 * (`emailType:userId:tokenId`); if Redis is unavailable the email is sent inline so sign-up and
 * password recovery keep working. The worker and the inline path share `handle()`.
 */
@Injectable()
export class EmailJobsService {
  private readonly logger = new Logger(EmailJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly queues: QueueService,
    private readonly cipher: FieldCipher,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** For one-time tokens: the raw token is encrypted before it enters the queue. */
  encryptToken(token: string) {
    return this.cipher.encrypt(token)!;
  }

  async dispatch(job: EmailJob, jobId: string): Promise<void> {
    const queued = await this.queues.add('email', job, { jobId: jobId.replace(/:/g, '_') });
    if (queued) return;
    try {
      await this.handle(job);
    } catch (e) {
      this.logger.error(`Inline email (${job.kind}) failed: ${(e as Error).message}`);
    }
  }

  async handle(job: EmailJob): Promise<void> {
    const app = this.env.APP_URL.replace(/\/+$/, '');
    let to = job.email ?? null;
    if (!to && job.userId) {
      const user = await this.prisma.user.findUnique({ where: { id: job.userId }, select: { email: true } });
      to = user?.email ?? null;
    }
    if (!to) return; // account deleted meanwhile: nothing to send
    const token = job.tokenEnc ? this.cipher.decrypt(job.tokenEnc) : null;
    let msg: MailMessage;
    switch (job.kind) {
      case 'verify_email':
        if (!token) return;
        msg = MailTemplates.verifyEmail(`${app}/verify-email?token=${encodeURIComponent(token)}`);
        break;
      case 'password_reset':
        if (!token) return;
        msg = MailTemplates.passwordReset(`${app}/reset-password?token=${encodeURIComponent(token)}`);
        break;
      case 'password_changed':
        msg = MailTemplates.passwordChanged();
        break;
      case 'notification':
        msg = MailTemplates.notification(app);
        break;
      case 'privacy_update':
        msg = MailTemplates.privacyUpdate(app);
        break;
      case 'support_reply':
        msg = MailTemplates.supportReply(app);
        break;
      default:
        return;
    }
    await this.mail.send({ ...msg, to });
  }
}

@Global()
@Module({ providers: [EmailJobsService], exports: [EmailJobsService] })
export class MailerModule {}

import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import { ENV, type Env } from '../config/configuration';

/** Queue names (§14.5). Payloads hold IDs only, never raw health content. */
export const QUEUES = {
  email: 'email',
  predictions: 'predictions',
  reports: 'reports',
  privacy: 'privacy',
  documents: 'documents',
  notifications: 'notifications',
  maintenance: 'maintenance',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface JobPayloads {
  email: { kind: 'verify_email' | 'password_reset' | 'password_changed' | 'notification' | 'privacy_update' | 'support_reply'; userId?: string; tokenId?: string; email?: string; notificationId?: string; ticketId?: string; /** Encrypted one-time token (FieldCipher); raw tokens never reach Redis. */ tokenEnc?: string };
  predictions: { userId: string; trigger: string };
  reports: { reportId: string };
  privacy: { kind: 'export'; requestId: string } | { kind: 'purge'; requestId: string };
  documents: { documentId: string };
  notifications: { kind: 'scan' } | { kind: 'deliver'; notificationId: string };
  maintenance: { kind: 'retention' | 'content_review_due' | 'deletion_due' };
}

export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null as null,
  };
}

/** Retries with exponential backoff; exhausted jobs stay in the failed set (dead-letter) for alerting (NFR-REL-03). */
const DEFAULTS: Record<QueueName, JobsOptions> = {
  email: { attempts: 5, backoff: { type: 'exponential', delay: 5000 } },
  predictions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
  reports: { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
  privacy: { attempts: 5, backoff: { type: 'exponential', delay: 10000 } },
  documents: { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
  notifications: { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
  maintenance: { attempts: 2, backoff: { type: 'fixed', delay: 60000 } },
};

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly queues = new Map<QueueName, Queue>();
  private readonly connection: ReturnType<typeof redisConnection>;

  constructor(@Inject(ENV) env: Env) {
    this.connection = redisConnection(env.REDIS_URL);
  }

  queue(name: QueueName): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: { ...this.connection, enableOfflineQueue: false }, defaultJobOptions: { ...DEFAULTS[name], removeOnComplete: { age: 3600, count: 1000 }, removeOnFail: { age: 14 * 86400 } } });
      q.on('error', (e) => this.logger.warn(`Queue ${name}: ${e.message}`));
      this.queues.set(name, q);
    }
    return q;
  }

  /**
   * Enqueue with a deterministic job ID (idempotency key from §14.5). Returns false when Redis is
   * unavailable, so callers degrade gracefully (the write already committed; work is retried by sweeps).
   */
  async add<N extends QueueName>(name: N, payload: JobPayloads[N], opts: JobsOptions & { jobId?: string } = {}): Promise<boolean> {
    try {
      await this.queue(name).add(name, payload, opts);
      return true;
    } catch (e) {
      this.logger.warn(`Could not enqueue ${name}: ${(e as Error).message}`);
      return false;
    }
  }

  async counts() {
    const out: Record<string, Record<string, number>> = {};
    for (const name of Object.values(QUEUES)) {
      try {
        out[name] = await this.queue(name).getJobCounts('waiting', 'active', 'delayed', 'failed');
      } catch {
        out[name] = { unavailable: 1 };
      }
    }
    return out;
  }

  async onModuleDestroy() {
    await Promise.allSettled([...this.queues.values()].map((q) => q.close()));
  }
}

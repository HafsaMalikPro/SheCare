import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { QueueService } from '../../infrastructure/queue';

/**
 * Domain events between modules (§12.3: modules never write each other's tables).
 * `PeriodEntryChanged` → debounced prediction recalculation job (FR-CYC-07). Payloads carry IDs only.
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);

  constructor(private readonly queues: QueueService) {}

  periodEntriesChanged(userId: string, trigger = 'period_entry_changed') {
    // Debounced per user: bursts of edits collapse into one recalculation (§14.5).
    void this.queues
      .add('predictions', { userId, trigger }, { deduplication: { id: `pred_${userId}`, ttl: 3000 }, delay: 1500 })
      .then((ok) => !ok && this.logger.warn('Prediction recalculation not queued; it will run on next read'));
  }

  recordChanged(userId: string, type: string) {
    if (type === 'period' || type === 'spotting') this.periodEntriesChanged(userId);
  }
}

@Global()
@Module({ providers: [DomainEvents], exports: [DomainEvents] })
export class EventsModule {}

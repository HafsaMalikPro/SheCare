import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';
import { ENV, type Env } from '../config/configuration';

/**
 * Redis client. Redis is never the source of truth for health data (§21.3); it holds rate-limit
 * counters, short-lived caches and BullMQ queues. Commands fail fast instead of queueing forever.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(ENV) env: Env) {
    this.client = new Redis(env.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 2000 });
    this.client.on('error', (e) => this.logger.warn(`Redis error: ${e.message}`));
  }

  get healthy() {
    return this.client.status === 'ready';
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  /** User-scoped cache keys are always `u:{userId}:{resource}:{version}` (§14.6). */
  static userKey(userId: string, resource: string, version: string | number = 'v1') {
    return `u:${userId}:${resource}:${version}`;
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }
}

/**
 * Throttler storage on Redis with an in-memory fallback, so rate limiting (brute-force defence) keeps
 * working per instance when Redis is unavailable instead of failing open.
 */
@Injectable()
export class ResilientThrottlerStorage implements ThrottlerStorage {
  private readonly memory = new Map<string, { hits: number; expiresAt: number; blockedUntil: number }>();

  constructor(private readonly redis: RedisService) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string) {
    const k = `throttle:${throttlerName}:${key}`;
    if (this.redis.healthy) {
      try {
        const blockKey = `${k}:blocked`;
        const blockedTtl = await this.redis.client.pttl(blockKey);
        if (blockedTtl > 0) return { totalHits: limit + 1, timeToExpire: Math.ceil(blockedTtl / 1000), isBlocked: true, timeToBlockExpire: Math.ceil(blockedTtl / 1000) };
        const [[, hits], [, pttl]] = (await this.redis.client.multi().incr(k).pttl(k).exec()) as [[null, number], [null, number]];
        if (pttl < 0) await this.redis.client.pexpire(k, ttl);
        const timeToExpire = Math.ceil((pttl > 0 ? pttl : ttl) / 1000);
        if (hits > limit) {
          await this.redis.client.set(blockKey, '1', 'PX', blockDuration);
          return { totalHits: hits, timeToExpire, isBlocked: true, timeToBlockExpire: Math.ceil(blockDuration / 1000) };
        }
        return { totalHits: hits, timeToExpire, isBlocked: false, timeToBlockExpire: 0 };
      } catch {
        /* fall through to memory */
      }
    }
    const now = Date.now();
    const rec = this.memory.get(k);
    if (rec && rec.blockedUntil > now) return { totalHits: limit + 1, timeToExpire: Math.ceil((rec.expiresAt - now) / 1000), isBlocked: true, timeToBlockExpire: Math.ceil((rec.blockedUntil - now) / 1000) };
    const entry = rec && rec.expiresAt > now ? rec : { hits: 0, expiresAt: now + ttl, blockedUntil: 0 };
    entry.hits += 1;
    if (entry.hits > limit) entry.blockedUntil = now + blockDuration;
    this.memory.set(k, entry);
    if (this.memory.size > 50_000) this.memory.clear();
    return { totalHits: entry.hits, timeToExpire: Math.ceil((entry.expiresAt - now) / 1000), isBlocked: entry.hits > limit, timeToBlockExpire: entry.hits > limit ? Math.ceil(blockDuration / 1000) : 0 };
  }
}

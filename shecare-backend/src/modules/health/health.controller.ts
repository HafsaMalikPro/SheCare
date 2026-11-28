import { Controller, Get, HttpCode, Res, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/auth-decorators';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService } from '../../infrastructure/queue';
import { RedisService } from '../../infrastructure/redis';

/** Unversioned health endpoints (§14.1). Readiness reports component status only, never details. */
@ApiExcludeController()
@Public()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly queues: QueueService,
  ) {}

  @Get('live')
  @HttpCode(200)
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const database = await this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const redis = await this.redis.ping();
    const queue = redis ? await this.queues.queue('email').getJobCounts('waiting').then(() => true).catch(() => false) : false;
    // The API stays up (read-only history) when Redis is down; readiness only fails without the database.
    res.status(database ? 200 : 503);
    return { status: database ? (redis && queue ? 'ok' : 'degraded') : 'unavailable', components: { database, redis, queue } };
  }
}

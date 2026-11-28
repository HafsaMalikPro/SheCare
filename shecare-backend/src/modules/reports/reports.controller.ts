import { Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createReportSchema, reportPreviewQuerySchema, type CreateReportInput } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZQuery } from '../../common/zod';
import { InsightsService } from '../insights/insights.service';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly insights: InsightsService,
  ) {}

  @Get('reports/preview')
  preview(@CurrentUser() user: AuthUser, @ZQuery(reportPreviewQuerySchema) q: z.infer<typeof reportPreviewQuerySchema>) {
    return this.reports.preview(user, q.from, q.to, q.categories);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('reports')
  @HttpCode(202)
  create(@CurrentUser() user: AuthUser, @ZBody(createReportSchema) body: CreateReportInput) {
    return this.reports.create(user, body);
  }

  @Get('reports')
  list(@CurrentUser() user: AuthUser) {
    return this.reports.list(user);
  }

  /** Status plus a short-lived signed URL when ready (FR-RPT-04/05). */
  @Get('reports/:id')
  get(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.reports.get(user, id);
  }

  @Delete('reports/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.reports.remove(user, id);
  }

  @Get('insights')
  list2(@CurrentUser() user: AuthUser) {
    return this.insights.compute(user);
  }

  @Get('insights/trends')
  trends(@CurrentUser() user: AuthUser, @ZQuery(z.object({ days: z.coerce.number().int().min(7).max(366).default(90) })) q: { days: number }) {
    return this.insights.trends(user, q.days);
  }
}

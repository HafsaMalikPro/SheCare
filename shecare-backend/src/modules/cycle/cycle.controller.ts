import { Body, Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { calendarQuerySchema, createPeriodEntrySchema, updatePeriodEntrySchema, type CreatePeriodEntryInput, listQuerySchema } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth-decorators';
import { CursorPage } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZodValidationPipe, ZQuery } from '../../common/zod';
import { CycleService } from './cycle.service';

// Validated dates: an invalid `from`/`to` is a 400, never a 500.
const listQuery = listQuerySchema;

@ApiTags('cycle')
@Controller()
export class CycleController {
  constructor(private readonly cycle: CycleService) {}

  @Get('cycles')
  cycles(@CurrentUser() user: AuthUser) {
    return this.cycle.cycles(user);
  }

  @Get('cycles/calendar')
  calendar(@CurrentUser() user: AuthUser, @ZQuery(calendarQuerySchema) q: z.infer<typeof calendarQuerySchema>) {
    return this.cycle.calendar(user, q.from, q.to);
  }

  @Get('period-entries')
  async list(@CurrentUser() user: AuthUser, @ZQuery(listQuery) q: z.infer<typeof listQuery>) {
    const page = await this.cycle.list(user, q);
    return new CursorPage(page.data, page.nextCursor);
  }

  /** Idempotent with an `Idempotency-Key` header (§11.3). */
  @Post('period-entries')
  create(@CurrentUser() user: AuthUser, @ZBody(createPeriodEntrySchema) body: CreatePeriodEntryInput) {
    return this.cycle.create(user, body);
  }

  @Get('period-entries/:id')
  get(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.cycle.get(user, id);
  }

  @Get('period-entries/:id/history')
  history(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.cycle.history(user, id);
  }

  @Patch('period-entries/:id')
  update(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Body() raw: unknown) {
    const body = new ZodValidationPipe(updatePeriodEntrySchema).transform(raw);
    return this.cycle.update(user, id, body, new Set(Object.keys((raw ?? {}) as object)));
  }

  @Delete('period-entries/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.cycle.remove(user, id);
  }
}

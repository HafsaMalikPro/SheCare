import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { timelineQuerySchema, type TimelineQuery } from 'shecare-shared';
import { CurrentUser } from '../../common/auth-decorators';
import { CursorPage } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { ZQuery } from '../../common/zod';
import { TimelineService } from './timeline.service';

@ApiTags('timeline')
@Controller('timeline')
export class TimelineController {
  constructor(private readonly timeline: TimelineService) {}

  /** `?from=&to=&types=&q=&cursor=&limit=` → `{ data, meta: { nextCursor, hasMore } }` (FR-TML-02/03). */
  @Get()
  async list(@CurrentUser() user: AuthUser, @ZQuery(timelineQuerySchema) q: TimelineQuery) {
    const page = await this.timeline.page(user, q);
    return new CursorPage(page.data, page.nextCursor);
  }
}

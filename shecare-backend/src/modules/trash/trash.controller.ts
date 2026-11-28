import { Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam } from '../../common/zod';
import { TrashService } from './trash.service';

/** Recently deleted (30-day restore window). Verified members only; every item is owner-scoped (and RLS-protected). */
@ApiTags('trash')
@Controller('trash')
export class TrashController {
  constructor(private readonly trash: TrashService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.trash.list(user.id);
  }

  @Post(':id/restore')
  restore(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.trash.restore(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async purge(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.trash.purge(user.id, id);
  }
}

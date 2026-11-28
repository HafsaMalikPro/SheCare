import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { importCommitSchema, importCreateSchema } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { ImportsService } from './imports.service';

@ApiTags('import')
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.imports.list(user);
  }

  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @Post()
  create(@CurrentUser() user: AuthUser, @ZBody(importCreateSchema) body: z.infer<typeof importCreateSchema>) {
    return this.imports.create(user, body);
  }

  @Post(':id/preview')
  @HttpCode(200)
  preview(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(z.object({ mapping: z.record(z.string(), z.string().max(120)) })) body: { mapping: Record<string, string> }) {
    return this.imports.preview(user, id, body.mapping);
  }

  @Post(':id/commit')
  @HttpCode(200)
  commit(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(importCommitSchema) body: z.infer<typeof importCommitSchema>) {
    return this.imports.commit(user, id, body.mapping, body.skipDuplicates);
  }

  @Post(':id/undo')
  @HttpCode(200)
  undo(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.imports.undo(user, id);
  }
}

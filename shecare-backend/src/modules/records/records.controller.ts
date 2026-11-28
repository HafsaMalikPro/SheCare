import { listQuerySchema } from 'shecare-shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Type } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth-decorators';
import { CursorPage } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZodValidationPipe } from '../../common/zod';
import { RECORD_RESOURCES, type RecordResourceDef } from './registry';
import { RecordsService } from './records.service';

// Validated dates: an invalid `from`/`to` is a 400, never a 500.
const listQuery = listQuerySchema;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parentOf(def: RecordResourceDef, params: Record<string, string>) {
  if (!def.parent) return undefined;
  const id = params.parentId;
  return id && UUID_RE.test(id) ? id.toLowerCase() : '00000000-0000-0000-0000-000000000000';
}

/** Builds a thin REST controller for a registry resource: GET list, POST, GET/PATCH/DELETE :id, GET :id/history. */
function recordController(def: RecordResourceDef): Type<unknown> {
  @ApiTags(def.module)
  @Controller(def.path)
  class RecordController {
    constructor(readonly records: RecordsService) {}

    @Get()
    async list(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(listQuery)) q: z.infer<typeof listQuery>, @Param() params: Record<string, string>) {
      const page = await this.records.list(def, user, q, parentOf(def, params));
      return new CursorPage(page.data, page.nextCursor);
    }

    @Post()
    create(@CurrentUser() user: AuthUser, @Body() body: unknown, @Param() params: Record<string, string>) {
      return this.records.create(def, user, body, parentOf(def, params));
    }

    @Get(':id')
    get(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Param() params: Record<string, string>) {
      return this.records.get(def, user, id, parentOf(def, params));
    }

    @Get(':id/history')
    history(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
      return this.records.history(def, user, id);
    }

    @Patch(':id')
    update(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Body() body: unknown, @Param() params: Record<string, string>) {
      return this.records.update(def, user, id, body, parentOf(def, params));
    }

    @Delete(':id')
    @HttpCode(204)
    async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Param() params: Record<string, string>) {
      await this.records.remove(def, user, id, parentOf(def, params));
    }
  }
  Object.defineProperty(RecordController, 'name', { value: `${def.model[0].toUpperCase()}${def.model.slice(1)}Controller` });
  return RecordController;
}

export const RECORD_CONTROLLERS = RECORD_RESOURCES.map(recordController);

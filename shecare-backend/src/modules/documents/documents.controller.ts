import { Controller, Delete, Get, HttpCode, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { promises as fs } from 'fs';
import { dirname } from 'path';
import { documentCompleteSchema, documentUploadSchema } from 'shecare-shared';
import type { z } from 'zod';
import { CurrentUser, Public } from '../../common/auth-decorators';
import { AppError, Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { StorageService } from '../../infrastructure/storage';
import { DocumentsService } from './documents.service';

@ApiTags('documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.docs.list(user);
  }

  /** Type and size validated before a URL is issued (FR-DOC-02). */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('upload-url')
  uploadUrl(@CurrentUser() user: AuthUser, @ZBody(documentUploadSchema) body: z.infer<typeof documentUploadSchema>) {
    return this.docs.uploadUrl(user, body);
  }

  @Post('complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthUser, @ZBody(documentCompleteSchema) body: z.infer<typeof documentCompleteSchema>) {
    return this.docs.complete(user, body.documentId);
  }

  @Get(':id/download-url')
  download(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.docs.downloadUrl(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.docs.remove(user, id);
  }
}

/**
 * Local storage driver endpoint (development only): HMAC-signed, expiring PUT/GET URLs, the same contract as
 * R2 presigned URLs. With the `s3` driver these URLs are never issued, so the endpoint answers 404.
 */
@ApiTags('documents')
@Public()
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @ApiExcludeEndpoint()
  @Put(':token')
  @HttpCode(200)
  async put(@Param('token') token: string, @Req() req: Request) {
    if (this.storage.driver !== 'local') throw Errors.notFound();
    const p = this.storage.verify(token, 'put');
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw Errors.badRequest('EMPTY_UPLOAD', 'The file is empty');
    if (p.maxBytes && body.length > p.maxBytes) throw new AppError('PAYLOAD_TOO_LARGE', 'The file is larger than declared', 413);
    if (p.mimeType && req.headers['content-type'] !== p.mimeType) throw Errors.badRequest('CONTENT_TYPE_MISMATCH', 'The file type does not match');
    const path = this.storage.localPath(p.key);
    await fs.mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await fs.writeFile(path, body, { mode: 0o600 });
    return { stored: true };
  }

  @ApiExcludeEndpoint()
  @Get(':token')
  async get(@Param('token') token: string, @Res() res: Response) {
    if (this.storage.driver !== 'local') throw Errors.notFound();
    const p = this.storage.verify(token, 'get');
    const buf = await this.storage.get(p.key).catch(() => null);
    if (!buf) throw Errors.notFound('File');
    res.setHeader('Content-Type', p.mimeType ?? 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${p.fileName ?? 'file'}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  }
}

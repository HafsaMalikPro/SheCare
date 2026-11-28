import { Injectable, Logger } from '@nestjs/common';
import type { Document } from '@prisma/client';
import { randomUUID } from 'crypto';
import { DOCUMENT_MAX_BYTES, type DocumentDto } from 'shecare-shared';
import type { z } from 'zod';
import type { documentUploadSchema } from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { MalwareScanner } from '../../infrastructure/malware-scanner';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService } from '../../infrastructure/queue';
import { StorageService } from '../../infrastructure/storage';

/** Documents (FR-DOC-*, §11.6). The database stores the private object key, never a URL (DI-8). */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queues: QueueService,
    private readonly scanner: MalwareScanner,
    private readonly audit: AuditService,
  ) {}

  dto(d: Document): DocumentDto {
    return { id: d.id, fileName: d.fileName, mimeType: d.mimeType, sizeBytes: d.sizeBytes, category: d.category, notes: d.notes, status: d.status, rejectionReason: d.rejectionReason, createdAt: d.createdAt.toISOString() };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.document.findMany({ where: { ownerUserId: user.id, status: { not: 'pending_upload' } }, orderBy: { createdAt: 'desc' } });
    return rows.map((d) => this.dto(d));
  }

  async uploadUrl(user: AuthUser, input: z.infer<typeof documentUploadSchema>) {
    const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[input.mimeType];
    const objectKey = `documents/${user.id}/${randomUUID()}.${ext}`;
    const doc = await this.prisma.document.create({
      data: { ownerUserId: user.id, fileName: input.fileName.replace(/[\\/\0]/g, '_'), mimeType: input.mimeType, sizeBytes: input.sizeBytes, objectKey, category: input.category, notes: input.notes ?? null },
    });
    const upload = await this.storage.signedUpload(objectKey, input.mimeType, input.sizeBytes);
    await this.audit.record({ action: 'document.upload_started', subjectUserId: user.id, resourceType: 'document', resourceId: doc.id });
    return { documentId: doc.id, upload };
  }

  async complete(user: AuthUser, documentId: string) {
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, ownerUserId: user.id } });
    if (!doc) throw Errors.notFound('Document');
    if (doc.status !== 'pending_upload') return this.dto(doc);
    const head = await this.storage.head(doc.objectKey);
    if (!head) throw Errors.conflict('UPLOAD_MISSING', 'We could not find the uploaded file. Please upload it again.');
    if (head.size > DOCUMENT_MAX_BYTES || head.size !== doc.sizeBytes) {
      await this.reject(doc, 'The uploaded file size does not match what was declared');
      throw Errors.invalid('UPLOAD_SIZE_MISMATCH', 'The uploaded file size does not match. Please try again.');
    }
    const updated = await this.prisma.document.update({ where: { id: doc.id }, data: { status: 'pending_scan' } });
    await this.audit.record({ action: 'document.uploaded', subjectUserId: user.id, resourceType: 'document', resourceId: doc.id });
    const queued = await this.queues.add('documents', { documentId: doc.id }, { jobId: `scan_${doc.id}` });
    if (!queued) await this.scan(doc.id).catch((e) => this.logger.error(`Inline scan failed: ${(e as Error).message}`));
    return this.dto(queued ? updated : ((await this.prisma.document.findUnique({ where: { id: doc.id } })) ?? updated));
  }

  private async reject(doc: Document, reason: string) {
    await this.storage.delete(doc.objectKey);
    await this.prisma.document.update({ where: { id: doc.id }, data: { status: 'rejected', rejectionReason: reason } });
    await this.audit.record({ action: 'document.rejected', actorType: 'system', actorId: null, subjectUserId: doc.ownerUserId, resourceType: 'document', resourceId: doc.id });
  }

  /** Worker: magic-byte check + malware scan. Rejected files are deleted from storage (§14.5). */
  async scan(documentId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.status !== 'pending_scan') return;
    const buf = await this.storage.get(doc.objectKey);
    const result = await this.scanner.scan(buf, doc.mimeType);
    if (!result.clean) return this.reject(doc, result.reason ?? 'The file did not pass the safety check');
    const { createHash } = await import('crypto');
    await this.prisma.document.update({ where: { id: doc.id }, data: { status: 'available', scanEngine: result.engine, sha256: createHash('sha256').update(buf).digest('hex') } });
  }

  async downloadUrl(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, ownerUserId: user.id } });
    if (!doc) throw Errors.notFound('Document');
    if (doc.status !== 'available') throw Errors.conflict('DOCUMENT_NOT_AVAILABLE', doc.status === 'pending_scan' ? 'This file is still being checked.' : 'This file is not available.');
    const url = await this.storage.signedDownload(doc.objectKey, doc.fileName, doc.mimeType);
    await this.prisma.documentAccessLog.create({ data: { documentId: doc.id, ownerUserId: user.id, actorUserId: user.id, action: 'download_url_issued' } });
    return url;
  }

  async remove(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, ownerUserId: user.id } });
    if (!doc) throw Errors.notFound('Document');
    await this.storage.delete(doc.objectKey);
    await this.prisma.document.delete({ where: { id } });
    await this.audit.record({ action: 'document.deleted', subjectUserId: user.id, resourceType: 'document', resourceId: id });
  }

  /** Sweep abandoned uploads (signed URL expired, never completed). */
  async sweepAbandoned() {
    const stale = await this.prisma.document.findMany({ where: { status: 'pending_upload', createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } } });
    for (const d of stale) {
      await this.storage.delete(d.objectKey);
      await this.prisma.document.delete({ where: { id: d.id } });
    }
    return stale.length;
  }
}

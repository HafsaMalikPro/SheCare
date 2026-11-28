import { TrashService } from '../trash/trash.service';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Prisma } from '@prisma/client';
import {
  fromLocalDate, localTimeOf, todayIn, toLocalDate, zonedToUtc,
  type BatchSymptomLogInput, type SymptomLogDto,
} from 'shecare-shared';
import type { z } from 'zod';
import type { createSymptomLogSchema, customSymptomSchema, symptomFavouriteSchema, symptomTemplateSchema, updateCustomSymptomSchema, updateSymptomLogSchema } from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService, changedFieldNames } from '../../infrastructure/audit';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';
import { decodeCursor, encodeCursor } from '../records/records.service';

type LogRow = Prisma.SymptomLogGetPayload<{ include: { symptomDefinition: true; customSymptom: true } }>;
const include = { symptomDefinition: true, customSymptom: true } as const;

/** Symptom logging (FR-SYM-*): only date and symptom are required; multiple entries per day are allowed. */
@Injectable()
export class SymptomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly trash: TrashService,
  ) {}

  toDto(r: LogRow): SymptomLogDto {
    return {
      id: r.id,
      symptomDefinitionId: r.symptomDefinitionId,
      customSymptomId: r.customSymptomId,
      name: r.symptomDefinition?.name ?? r.customSymptom?.name ?? 'Symptom',
      category: r.symptomDefinition?.category ?? r.customSymptom?.category ?? 'other',
      localDate: toLocalDate(r.localDate),
      occurredAt: r.occurredAt?.toISOString() ?? null,
      timezone: r.timezone,
      severity: r.severity,
      notes: r.notes,
      tags: r.tags,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
    };
  }

  definitions() {
    return this.prisma.symptomDefinition.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }], select: { id: true, code: true, name: true, category: true } });
  }

  private assertNotFuture(user: AuthUser, localDate: string) {
    if (localDate > todayIn(user.timezone)) throw Errors.invalid('DATE_IN_FUTURE', 'This date is in the future. You can add it on the day it happens.', [{ field: 'localDate', issue: 'future date' }]);
  }

  /** Symptom references must be an active catalog entry or one of the caller's own custom symptoms. */
  private async assertRefs(tx: Tx, userId: string, refs: { symptomDefinitionId?: string | null; customSymptomId?: string | null }[]) {
    const defIds = [...new Set(refs.map((r) => r.symptomDefinitionId).filter(Boolean) as string[])];
    const customIds = [...new Set(refs.map((r) => r.customSymptomId).filter(Boolean) as string[])];
    if (defIds.length && (await tx.symptomDefinition.count({ where: { id: { in: defIds }, active: true } })) !== defIds.length) throw Errors.notFound('Symptom');
    if (customIds.length && (await tx.userCustomSymptom.count({ where: { id: { in: customIds }, ownerUserId: userId } })) !== customIds.length) throw Errors.notFound('Symptom');
  }

  async list(user: AuthUser, q: { from?: string; to?: string; cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.prisma.symptomLog.findMany({
      where: {
        ownerUserId: user.id,
        ...(q.from || q.to ? { localDate: { ...(q.from ? { gte: fromLocalDate(q.from) } : {}), ...(q.to ? { lte: fromLocalDate(q.to) } : {}) } } : {}),
        ...(c ? { OR: [{ localDate: { lt: fromLocalDate(c.d) } }, { localDate: fromLocalDate(c.d), id: { lt: c.id } }] } : {}),
      },
      include,
      orderBy: [{ localDate: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return { data: page.map((r) => this.toDto(r)), nextCursor: rows.length > q.limit && last ? encodeCursor({ d: toLocalDate(last.localDate), id: last.id }) : null };
  }

  async create(user: AuthUser, input: z.infer<typeof createSymptomLogSchema>) {
    this.assertNotFuture(user, input.localDate);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertRefs(tx, user.id, [input]);
      const r = await tx.symptomLog.create({
        data: {
          ownerUserId: user.id,
          symptomDefinitionId: input.symptomDefinitionId ?? null,
          customSymptomId: input.customSymptomId ?? null,
          localDate: fromLocalDate(input.localDate),
          occurredAt: input.time ? zonedToUtc(input.localDate, input.time, user.timezone) : null,
          timezone: user.timezone,
          severity: input.severity ?? null,
          notes: input.notes ?? null,
          tags: input.tags ?? [],
        },
        include,
      });
      await this.audit.record({ action: 'symptom.created', subjectUserId: user.id, resourceType: 'symptom', resourceId: r.id }, tx);
      return r;
    });
    return this.toDto(row);
  }

  /** One submission logs several symptoms atomically (FR-SYM-06). */
  async batch(user: AuthUser, input: BatchSymptomLogInput) {
    this.assertNotFuture(user, input.localDate);
    const keys = input.items.map((i) => i.symptomDefinitionId ?? `c:${i.customSymptomId}`);
    if (new Set(keys).size !== keys.length) throw Errors.invalid('DUPLICATE_SYMPTOM', 'Each symptom can appear once per submission. Add another entry for a separate episode.');
    const batchId = randomUUID();
    const occurredAt = input.time ? zonedToUtc(input.localDate, input.time, user.timezone) : null;
    const rows = await this.prisma.$transaction(async (tx) => {
      await this.assertRefs(tx, user.id, input.items);
      const created: LogRow[] = [];
      for (const item of input.items) {
        created.push(
          await tx.symptomLog.create({
            data: { ownerUserId: user.id, symptomDefinitionId: item.symptomDefinitionId ?? null, customSymptomId: item.customSymptomId ?? null, localDate: fromLocalDate(input.localDate), occurredAt, timezone: user.timezone, severity: item.severity ?? null, notes: input.notes ?? null, batchId },
            include,
          }),
        );
      }
      await this.audit.record({ action: 'symptom.batch_created', subjectUserId: user.id, resourceType: 'symptom_batch', resourceId: batchId, meta: { count: created.length } }, tx);
      return created;
    });
    return rows.map((r) => this.toDto(r));
  }

  async update(user: AuthUser, id: string, input: z.infer<typeof updateSymptomLogSchema>, sent: Set<string>) {
    if (input.localDate) this.assertNotFuture(user, input.localDate);
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.symptomLog.findFirst({ where: { id, ownerUserId: user.id } });
      if (!existing) throw Errors.notFound('Symptom entry');
      if (existing.version !== input.version) throw Errors.versionConflict(existing.version);
      const localDate = input.localDate ?? toLocalDate(existing.localDate);
      const time = sent.has('time') ? (input.time ?? null) : existing.occurredAt ? localTimeOf(existing.occurredAt, existing.timezone) : null;
      const data: Prisma.SymptomLogUpdateManyMutationInput = {
        localDate: fromLocalDate(localDate),
        occurredAt: time ? zonedToUtc(localDate, time, existing.timezone) : null,
        ...(sent.has('severity') ? { severity: input.severity ?? null } : {}),
        ...(sent.has('notes') ? { notes: input.notes ?? null } : {}),
        ...(sent.has('tags') ? { tags: input.tags ?? [] } : {}),
      };
      const changed = changedFieldNames(existing, data as Record<string, unknown>);
      const res = await tx.symptomLog.updateMany({ where: { id, ownerUserId: user.id, version: input.version }, data: { ...data, version: { increment: 1 } } });
      if (res.count !== 1) throw Errors.versionConflict(existing.version + 1);
      await this.audit.record({ action: 'symptom.updated', subjectUserId: user.id, resourceType: 'symptom', resourceId: id, changedFields: changed }, tx);
      return tx.symptomLog.findFirstOrThrow({ where: { id, ownerUserId: user.id }, include });
    });
    return this.toDto(row);
  }

  async remove(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.symptomLog.findFirst({ where: { id, ownerUserId: user.id }, include: { symptomDefinition: { select: { name: true } }, customSymptom: { select: { name: true } } } });
      if (!existing) throw Errors.notFound('Symptom entry');
      const name = existing.symptomDefinition?.name ?? existing.customSymptom?.name ?? 'Symptom';
      await this.trash.snapshot(tx, user.id, 'symptom', 'symptomLog', id, `${name} · ${existing.localDate.toISOString().slice(0, 10)}`);
      const res = await tx.symptomLog.deleteMany({ where: { id, ownerUserId: user.id } });
      if (res.count !== 1) throw Errors.notFound('Symptom entry');
      await this.audit.record({ action: 'symptom.deleted', subjectUserId: user.id, resourceType: 'symptom', resourceId: id }, tx);
    });
  }

  async history(user: AuthUser, id: string) {
    const h = await this.audit.history(user.id, 'symptom', id);
    if (!h.length) throw Errors.notFound('Symptom entry');
    return h;
  }

  /* custom symptoms (FR-SYM-02) */

  listCustom(user: AuthUser) {
    return this.prisma.userCustomSymptom.findMany({ where: { ownerUserId: user.id }, orderBy: { name: 'asc' }, select: { id: true, name: true, category: true, archivedAt: true, createdAt: true } });
  }

  async createCustom(user: AuthUser, input: z.infer<typeof customSymptomSchema>) {
    const exists = await this.prisma.userCustomSymptom.findFirst({ where: { ownerUserId: user.id, name: { equals: input.name, mode: 'insensitive' } } });
    if (exists) throw Errors.conflict('CUSTOM_SYMPTOM_EXISTS', 'You already have a symptom with this name.');
    const row = await this.prisma.userCustomSymptom.create({ data: { ownerUserId: user.id, name: input.name, category: input.category } });
    await this.audit.record({ action: 'custom_symptom.created', subjectUserId: user.id, resourceType: 'custom_symptom', resourceId: row.id });
    return row;
  }

  async updateCustom(user: AuthUser, id: string, input: z.infer<typeof updateCustomSymptomSchema>) {
    const existing = await this.prisma.userCustomSymptom.findFirst({ where: { id, ownerUserId: user.id } });
    if (!existing) throw Errors.notFound('Custom symptom');
    const row = await this.prisma.userCustomSymptom.update({
      where: { id },
      data: { ...(input.name ? { name: input.name } : {}), ...(input.category ? { category: input.category } : {}), ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}) },
    });
    await this.audit.record({ action: 'custom_symptom.updated', subjectUserId: user.id, resourceType: 'custom_symptom', resourceId: id, changedFields: Object.keys(input) });
    return row;
  }

  /** Deleting a custom symptom that has entries would delete history, so it is archived instead. */
  async removeCustom(user: AuthUser, id: string) {
    const existing = await this.prisma.userCustomSymptom.findFirst({ where: { id, ownerUserId: user.id }, include: { _count: { select: { logs: true } } } });
    if (!existing) throw Errors.notFound('Custom symptom');
    if (existing._count.logs > 0) {
      await this.prisma.userCustomSymptom.update({ where: { id }, data: { archivedAt: new Date() } });
      return { archived: true, deleted: false };
    }
    await this.prisma.userCustomSymptom.delete({ where: { id } });
    await this.audit.record({ action: 'custom_symptom.deleted', subjectUserId: user.id, resourceType: 'custom_symptom', resourceId: id });
    return { archived: false, deleted: true };
  }

  /* templates and favourites (FR-SYM-03) */

  async templates(user: AuthUser) {
    const rows = await this.prisma.symptomTemplate.findMany({ where: { ownerUserId: user.id }, include: { items: { include: { symptomDefinition: true, customSymptom: true } } }, orderBy: { name: 'asc' } });
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      items: t.items.map((i) => ({ symptomDefinitionId: i.symptomDefinitionId, customSymptomId: i.customSymptomId, name: i.symptomDefinition?.name ?? i.customSymptom?.name ?? 'Symptom' })),
    }));
  }

  async createTemplate(user: AuthUser, input: z.infer<typeof symptomTemplateSchema>) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertRefs(tx, user.id, input.items);
      await tx.symptomTemplate.create({ data: { ownerUserId: user.id, name: input.name, items: { create: input.items.map((i) => ({ symptomDefinitionId: i.symptomDefinitionId ?? null, customSymptomId: i.customSymptomId ?? null })) } } });
    });
    return this.templates(user);
  }

  async updateTemplate(user: AuthUser, id: string, input: z.infer<typeof symptomTemplateSchema>) {
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.symptomTemplate.findFirst({ where: { id, ownerUserId: user.id } });
      if (!t) throw Errors.notFound('Template');
      await this.assertRefs(tx, user.id, input.items);
      await tx.symptomTemplateItem.deleteMany({ where: { templateId: id } });
      await tx.symptomTemplate.update({ where: { id }, data: { name: input.name, items: { create: input.items.map((i) => ({ symptomDefinitionId: i.symptomDefinitionId ?? null, customSymptomId: i.customSymptomId ?? null })) } } });
    });
    return this.templates(user);
  }

  async removeTemplate(user: AuthUser, id: string) {
    const r = await this.prisma.symptomTemplate.deleteMany({ where: { id, ownerUserId: user.id } });
    if (r.count !== 1) throw Errors.notFound('Template');
  }

  async favourites(user: AuthUser) {
    const rows = await this.prisma.symptomFavourite.findMany({ where: { ownerUserId: user.id }, include: { symptomDefinition: true, customSymptom: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((f) => ({ id: f.id, symptomDefinitionId: f.symptomDefinitionId, customSymptomId: f.customSymptomId, name: f.symptomDefinition?.name ?? f.customSymptom?.name ?? 'Symptom' }));
  }

  async addFavourite(user: AuthUser, input: z.infer<typeof symptomFavouriteSchema>) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertRefs(tx, user.id, [input]);
      const exists = await tx.symptomFavourite.findFirst({ where: { ownerUserId: user.id, symptomDefinitionId: input.symptomDefinitionId ?? null, customSymptomId: input.customSymptomId ?? null } });
      if (!exists) await tx.symptomFavourite.create({ data: { ownerUserId: user.id, symptomDefinitionId: input.symptomDefinitionId ?? null, customSymptomId: input.customSymptomId ?? null } });
    });
    return this.favourites(user);
  }

  async removeFavourite(user: AuthUser, id: string) {
    const r = await this.prisma.symptomFavourite.deleteMany({ where: { id, ownerUserId: user.id } });
    if (r.count !== 1) throw Errors.notFound('Favourite');
  }
}

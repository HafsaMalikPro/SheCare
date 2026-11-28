import { Injectable } from '@nestjs/common';
import { fromLocalDate, isValidLocalDate, localTimeOf, todayIn, toLocalDate, zonedToUtc, type RecordType } from 'shecare-shared';
import { z } from 'zod';
import { FieldCipher } from '../../common/crypto';
import { TrashService } from '../trash/trash.service';
import { AppError, Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService, changedFieldNames } from '../../infrastructure/audit';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';
import { DomainEvents } from '../events/domain-events';
import { includeFor, type RecordResourceDef } from './registry';

type Row = Record<string, any>;

export interface ListQuery {
  from?: string;
  to?: string;
  cursor?: string;
  limit: number;
}

const FORBIDDEN_KEYS = new Set(['id', 'ownerUserId', 'createdAt', 'updatedAt', 'timezone', 'occurredAt']);

/**
 * Generic owner-scoped health-record service. Every query includes `ownerUserId`, so an unscoped read cannot be
 * expressed (§14.2); records owned by someone else are indistinguishable from missing ones (404).
 */
@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cipher: FieldCipher,
    private readonly flags: FeatureFlagService,
    private readonly events: DomainEvents,
    private readonly trash: TrashService,
  ) {}

  delegate(def: RecordResourceDef, tx?: Tx): any {
    return ((tx ?? this.prisma) as any)[def.model];
  }

  async assertAvailable(def: RecordResourceDef) {
    if (def.flag) await this.flags.require(def.flag, `${def.label} tracking is not available yet`);
  }

  /** Row → API shape: calendar dates as YYYY-MM-DD, instants as ISO, decimals as numbers, encrypted fields decrypted. */
  serialize(def: RecordResourceDef, row: Row): Row {
    const out: Row = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === 'ownerUserId') continue;
      if (v instanceof Date) out[k] = def.dateKeys.includes(k) ? toLocalDate(v) : v.toISOString();
      else if (v !== null && typeof v === 'object' && 'toNumber' in v) out[k] = (v as { toNumber(): number }).toNumber();
      else out[k] = v;
    }
    for (const f of def.encrypted ?? []) if (out[f]) out[f] = this.cipher.decrypt(out[f]);
    if ('occurredAt' in row) out.time = row.occurredAt ? localTimeOf(row.occurredAt, row.timezone) : null;
    if (def.localDateFrom && 'localDate' in out) out[def.localDateFrom] = out.localDate;
    return out;
  }

  /** API input → Prisma data. */
  private toData(def: RecordResourceDef, input: Row, timezone: string, existing?: Row): Row {
    const data: Row = {};
    for (const [k, v] of Object.entries(input)) {
      if (FORBIDDEN_KEYS.has(k) || k === 'version' || k === 'time') continue;
      const target = def.localDateFrom === k ? 'localDate' : k;
      if (def.dateKeys.includes(target) || /(?:On|Date)$/.test(target)) data[target] = v == null ? null : isValidLocalDate(v) ? fromLocalDate(v) : v;
      else data[target] = v;
    }
    for (const f of def.encrypted ?? []) if (f in data) data[f] = this.cipher.encrypt(data[f]);
    if ('time' in input || ('localDate' in data && existing && 'occurredAt' in existing)) {
      const localDate = (input.localDate ?? (existing ? toLocalDate(existing.localDate) : undefined)) as string | undefined;
      const time = 'time' in input ? input.time : existing?.occurredAt ? localTimeOf(existing.occurredAt, existing.timezone) : null;
      const tz = existing?.timezone ?? timezone;
      if (localDate && hasOccurredAt(def)) data.occurredAt = time ? zonedToUtc(localDate, time, tz) : null;
    }
    return data;
  }

  private validate(schema: z.ZodType, value: unknown) {
    const r = (schema instanceof z.ZodObject ? schema.strict() : schema).safeParse(value);
    if (!r.success) {
      throw new AppError('VALIDATION_FAILED', 'Some fields need attention', 400, r.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', issue: i.message })));
    }
    return r.data as Row;
  }

  private checkDates(def: RecordResourceDef, data: Row, user: AuthUser) {
    const today = todayIn(user.timezone);
    for (const key of def.dateKeys) {
      const v = data[key];
      if (!(v instanceof Date)) continue;
      if (!def.allowFuture && toLocalDate(v) > today) throw Errors.invalid('DATE_IN_FUTURE', 'This date is in the future. You can add it on the day it happens.', [{ field: key === 'localDate' && def.localDateFrom ? def.localDateFrom : key, issue: 'future date' }]);
    }
    if (data.endedOn instanceof Date && data.localDate instanceof Date && data.endedOn < data.localDate) {
      throw Errors.invalid('INVALID_DATE_RANGE', 'The end date must be on or after the start date.', [{ field: 'endedOn', issue: 'before start' }]);
    }
  }

  private async checkReferences(def: RecordResourceDef, data: Row, ownerUserId: string, tx: Tx) {
    for (const ref of def.references ?? []) {
      const id = data[ref.field];
      if (!id) continue;
      const found = await (tx as any)[ref.model].findFirst({ where: { id, ownerUserId }, select: { id: true } });
      if (!found) throw Errors.notFound(ref.label);
    }
  }

  async assertParent(def: RecordResourceDef, ownerUserId: string, parentId: string | undefined, tx?: Tx) {
    if (!def.parent) return;
    const found = parentId ? await ((tx ?? this.prisma) as any)[def.parent.model].findFirst({ where: { id: parentId, ownerUserId }, select: { id: true } }) : null;
    if (!found) throw Errors.notFound(def.parent.label);
  }

  private scope(def: RecordResourceDef, ownerUserId: string, parentId?: string): Row {
    return { ownerUserId, ...(def.parent && parentId ? { [def.parent.field]: parentId } : {}) };
  }

  async list(def: RecordResourceDef, user: AuthUser, q: ListQuery, parentId?: string) {
    await this.assertAvailable(def);
    await this.assertParent(def, user.id, parentId);
    const hasDate = def.dateKeys.includes('localDate');
    const where: Row = this.scope(def, user.id, parentId);
    if (hasDate && (q.from || q.to)) where.localDate = { ...(q.from ? { gte: fromLocalDate(q.from) } : {}), ...(q.to ? { lte: fromLocalDate(q.to) } : {}) };
    const cursor = decodeCursor(q.cursor);
    if (cursor) {
      where.OR = hasDate
        ? [{ localDate: { lt: fromLocalDate(cursor.d) } }, { localDate: fromLocalDate(cursor.d), id: { lt: cursor.id } }]
        : [{ id: { lt: cursor.id } }];
    }
    const rows: Row[] = await this.delegate(def).findMany({
      where,
      orderBy: hasDate ? [{ localDate: 'desc' }, { id: 'desc' }] : [{ id: 'desc' }],
      take: q.limit + 1,
      include: includeFor(def),
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    const next = rows.length > q.limit && last ? encodeCursor({ d: hasDate ? toLocalDate(last.localDate) : '', id: last.id }) : null;
    return { data: page.map((r) => this.serialize(def, r)), nextCursor: next };
  }

  async get(def: RecordResourceDef, user: AuthUser, id: string, parentId?: string) {
    await this.assertAvailable(def);
    const row = await this.delegate(def).findFirst({ where: { id, ...this.scope(def, user.id, parentId) }, include: includeFor(def) });
    if (!row) throw Errors.notFound(def.label);
    return this.serialize(def, row);
  }

  async create(def: RecordResourceDef, user: AuthUser, body: unknown, parentId?: string) {
    await this.assertAvailable(def);
    const input = this.validate(def.create, body);
    if (def.localDateFrom && !input[def.localDateFrom]) input[def.localDateFrom] = todayIn(user.timezone);
    if (!def.dateKeys.includes('localDate') && !def.localDateFrom) delete input.localDate;
    const data = this.toData(def, input, user.timezone);
    if (def.dateKeys.includes('localDate') && !data.localDate) data.localDate = fromLocalDate(todayIn(user.timezone));
    this.checkDates(def, data, user);
    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertParent(def, user.id, parentId, tx);
      await this.checkReferences(def, data, user.id, tx);
      const row = await this.delegate(def, tx).create({
        data: { ...data, ownerUserId: user.id, ...(hasTimezone(def) ? { timezone: user.timezone } : {}), ...(def.parent && parentId ? { [def.parent.field]: parentId } : {}) },
        include: includeFor(def),
      });
      await this.audit.record({ action: `${def.type}.created`, subjectUserId: user.id, resourceType: def.type, resourceId: row.id, changedFields: Object.keys(data) }, tx);
      return row;
    });
    this.events.recordChanged(user.id, def.type);
    return this.serialize(def, created);
  }

  async update(def: RecordResourceDef, user: AuthUser, id: string, body: unknown, parentId?: string) {
    await this.assertAvailable(def);
    const patch = this.validate(def.update, body);
    // Only keys the client actually sent are changed (defaults in schemas never overwrite stored values).
    const sent = new Set(Object.keys((body ?? {}) as object));
    for (const k of Object.keys(patch)) if (!sent.has(k)) delete patch[k];
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing: Row | null = await this.delegate(def, tx).findFirst({ where: { id, ...this.scope(def, user.id, parentId) } });
      if (!existing) throw Errors.notFound(def.label);
      if (existing.version !== patch.version) throw Errors.versionConflict(existing.version);
      // Re-validate the merged record with the full create schema so cross-field rules still hold.
      const current = this.serialize(def, existing);
      const merged: Row = {};
      for (const key of Object.keys((def.create as z.ZodObject).shape ?? {})) if (key in current || key in patch) merged[key] = key in patch ? patch[key] : current[key];
      this.validate(def.create, stripNulls(merged, def.create));
      const data = this.toData(def, Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'version')), user.timezone, existing);
      this.checkDates(def, { ...existing, ...data }, user);
      await this.checkReferences(def, data, user.id, tx);
      const changed = changedFieldNames(existing, data);
      const res = await this.delegate(def, tx).updateMany({ where: { id, ownerUserId: user.id, version: patch.version }, data: { ...data, version: { increment: 1 } } });
      if (res.count !== 1) throw Errors.versionConflict(existing.version + 1);
      await this.audit.record({ action: `${def.type}.updated`, subjectUserId: user.id, resourceType: def.type, resourceId: id, changedFields: changed }, tx);
      return this.delegate(def, tx).findFirst({ where: { id, ownerUserId: user.id }, include: includeFor(def) });
    });
    this.events.recordChanged(user.id, def.type);
    return this.serialize(def, updated);
  }

  async remove(def: RecordResourceDef, user: AuthUser, id: string, parentId?: string) {
    await this.assertAvailable(def);
    await this.prisma.$transaction(async (tx) => {
      const existing = await this.delegate(def, tx).findFirst({ where: { id, ...this.scope(def, user.id, parentId) }, include: includeFor(def) });
      if (!existing) throw Errors.notFound(def.label);
      // Recently deleted (UC-03): restorable for 30 days.
      if (def.type !== 'clinician') await this.trash.snapshot(tx, user.id, def.type as RecordType, def.model, id, TrashService.labelFor(def.type as RecordType, existing, def.label));
      const res = await this.delegate(def, tx).deleteMany({ where: { id, ...this.scope(def, user.id, parentId) } });
      if (res.count !== 1) throw Errors.notFound(def.label);
      await this.audit.record({ action: `${def.type}.deleted`, subjectUserId: user.id, resourceType: def.type, resourceId: id }, tx);
    });
    this.events.recordChanged(user.id, def.type);
  }

  async history(def: RecordResourceDef, user: AuthUser, id: string) {
    const entries = await this.audit.history(user.id, def.type, id);
    if (entries.length === 0) throw Errors.notFound(def.label);
    return entries;
  }
}

const OCCURRED_AT_MODELS = new Set(['moodLog', 'healthMetric', 'bBTLog', 'lHTest', 'pregnancyAppointment', 'feedingLog', 'pumpingLog', 'menopauseSymptomEpisode', 'triggerObservation', 'medicationLog', 'appointment', 'exerciseLog']);
function hasOccurredAt(def: RecordResourceDef) {
  return OCCURRED_AT_MODELS.has(def.model);
}
function hasTimezone(def: RecordResourceDef) {
  return def.model !== 'clinicianReference';
}

/** Nullable stored values become undefined when the create schema field is not nullable (e.g. defaults). */
function stripNulls(value: Row, schema: z.ZodType): Row {
  const shape = (schema as z.ZodObject).shape ?? {};
  const out: Row = {};
  for (const [k, v] of Object.entries(value)) {
    if (v === null && shape[k] && !shape[k].safeParse(null).success) continue;
    out[k] = v;
  }
  return out;
}

export function encodeCursor(c: { d: string; id: string; t?: string }): string {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

export function decodeCursor(raw: string | undefined): { d: string; id: string; t?: string } | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString()) as { d: string; id: string; t?: string };
    if (typeof c.id !== 'string' || !/^[0-9a-f-]{36}$/.test(c.id) || (c.d && !isValidLocalDate(c.d))) throw new Error('bad');
    return c;
  } catch {
    throw Errors.badRequest('INVALID_CURSOR', 'The page cursor is invalid. Start again from the first page.');
  }
}

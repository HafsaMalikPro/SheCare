import { TrashService } from '../trash/trash.service';
import { Injectable } from '@nestjs/common';
import type { FlowObservation, PeriodEntry } from '@prisma/client';
import {
  addDays, diffDays, eachDay, fromLocalDate, todayIn, toLocalDate,
  type CalendarItem, type CreatePeriodEntryInput, type CycleDto, type PeriodEntryDto, type UpdatePeriodEntryInput,
} from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService, changedFieldNames } from '../../infrastructure/audit';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';
import { DomainEvents } from '../events/domain-events';
import { PredictionsService } from '../predictions/predictions.service';
import { decodeCursor, encodeCursor } from '../records/records.service';

const MAX_PERIOD_DAYS = 45;
const MAX_CALENDAR_DAYS = 400;

type Entry = PeriodEntry & { flows: FlowObservation[] };

/** Confirmed periods (FR-CYC-*). Every change is audited and emits PeriodEntryChanged; other entries are never rewritten. */
@Injectable()
export class CycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly predictions: PredictionsService,
    private readonly trash: TrashService,
  ) {}

  toDto(e: Entry): PeriodEntryDto {
    return {
      id: e.id,
      startDate: toLocalDate(e.startDate),
      endDate: e.endDate ? toLocalDate(e.endDate) : null,
      timezone: e.timezone,
      source: e.source,
      notes: e.notes,
      version: e.version,
      flows: [...e.flows].sort((a, b) => a.localDate.getTime() - b.localDate.getTime()).map((f) => ({ id: f.id, localDate: toLocalDate(f.localDate), flow: f.flow as PeriodEntryDto['flows'][number]['flow'] })),
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    };
  }

  private validateRange(user: AuthUser, start: string, end: string | null | undefined, flows?: { localDate: string }[]) {
    const today = todayIn(user.timezone);
    if (start > today) throw Errors.invalid('DATE_IN_FUTURE', 'A period cannot start in the future.', [{ field: 'startDate', issue: 'future date' }]);
    if (end) {
      if (end < start) throw Errors.invalid('INVALID_DATE_RANGE', 'The end date must be on or after the start date.', [{ field: 'endDate', issue: 'before start' }]);
      if (end > today) throw Errors.invalid('DATE_IN_FUTURE', 'The end date cannot be in the future. Leave it empty while your period is ongoing.', [{ field: 'endDate', issue: 'future date' }]);
      if (diffDays(start, end) + 1 > MAX_PERIOD_DAYS) throw Errors.invalid('PERIOD_TOO_LONG', `A single entry can cover up to ${MAX_PERIOD_DAYS} days. If bleeding lasts longer, please speak to a clinician and record it as separate entries.`);
    }
    for (const f of flows ?? []) {
      if (f.localDate < start || f.localDate > (end ?? today)) throw Errors.invalid('FLOW_OUTSIDE_PERIOD', 'Flow days must fall within the period dates.', [{ field: 'flows', issue: f.localDate }]);
    }
  }

  private async assertNoOverlap(tx: Tx, userId: string, start: string, end: string | null | undefined, excludeId?: string) {
    const clash = await tx.periodEntry.findFirst({
      where: {
        ownerUserId: userId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        startDate: { lte: fromLocalDate(end ?? start) },
        OR: [{ endDate: { gte: fromLocalDate(start) } }, { endDate: null, startDate: { gte: fromLocalDate(start) } }],
      },
      select: { startDate: true },
    });
    if (clash) {
      const d = toLocalDate(clash.startDate);
      throw Errors.conflict('PERIOD_ENTRY_OVERLAP', `This period overlaps the one you recorded starting ${d}.`, [{ field: 'startDate', issue: `overlaps ${d}` }]);
    }
  }

  async list(user: AuthUser, q: { from?: string; to?: string; cursor?: string; limit: number }) {
    const cursor = decodeCursor(q.cursor);
    const rows = await this.prisma.periodEntry.findMany({
      where: {
        ownerUserId: user.id,
        ...(q.from || q.to ? { startDate: { ...(q.from ? { gte: fromLocalDate(q.from) } : {}), ...(q.to ? { lte: fromLocalDate(q.to) } : {}) } } : {}),
        ...(cursor ? { OR: [{ startDate: { lt: fromLocalDate(cursor.d) } }, { startDate: fromLocalDate(cursor.d), id: { lt: cursor.id } }] } : {}),
      },
      include: { flows: true },
      orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return { data: page.map((e) => this.toDto(e)), nextCursor: rows.length > q.limit && last ? encodeCursor({ d: toLocalDate(last.startDate), id: last.id }) : null };
  }

  async get(user: AuthUser, id: string) {
    const e = await this.prisma.periodEntry.findFirst({ where: { id, ownerUserId: user.id }, include: { flows: true } });
    if (!e) throw Errors.notFound('Period');
    return this.toDto(e);
  }

  async create(user: AuthUser, input: CreatePeriodEntryInput) {
    this.validateRange(user, input.startDate, input.endDate, input.flows);
    const entry = await this.prisma.$transaction(async (tx) => {
      await this.assertNoOverlap(tx, user.id, input.startDate, input.endDate);
      const e = await tx.periodEntry.create({
        data: {
          ownerUserId: user.id,
          startDate: fromLocalDate(input.startDate),
          endDate: input.endDate ? fromLocalDate(input.endDate) : null,
          timezone: user.timezone,
          // "My period started" from an estimate is still a user-confirmed action (FR-PRED-10).
          source: input.source,
          notes: input.notes ?? null,
          flows: input.flows?.length ? { create: input.flows.map((f) => ({ ownerUserId: user.id, localDate: fromLocalDate(f.localDate), flow: f.flow })) } : undefined,
        },
        include: { flows: true },
      });
      await this.audit.record({ action: 'period.created', subjectUserId: user.id, resourceType: 'period', resourceId: e.id, changedFields: ['startDate', ...(input.endDate ? ['endDate'] : []), ...(input.notes ? ['notes'] : []), ...(input.flows?.length ? ['flows'] : [])], meta: { source: input.source } }, tx);
      return e;
    });
    this.events.periodEntriesChanged(user.id);
    return this.toDto(entry);
  }

  async update(user: AuthUser, id: string, input: UpdatePeriodEntryInput, sentKeys: Set<string>) {
    const entry = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.periodEntry.findFirst({ where: { id, ownerUserId: user.id }, include: { flows: true } });
      if (!existing) throw Errors.notFound('Period');
      if (existing.version !== input.version) throw Errors.versionConflict(existing.version);
      const start = input.startDate ?? toLocalDate(existing.startDate);
      const end = sentKeys.has('endDate') ? (input.endDate ?? null) : existing.endDate ? toLocalDate(existing.endDate) : null;
      const flows = input.flows ?? existing.flows.map((f) => ({ localDate: toLocalDate(f.localDate), flow: f.flow }));
      this.validateRange(user, start, end, flows);
      await this.assertNoOverlap(tx, user.id, start, end, id);
      const data = { startDate: fromLocalDate(start), endDate: end ? fromLocalDate(end) : null, ...(sentKeys.has('notes') ? { notes: input.notes ?? null } : {}) };
      const changed = changedFieldNames(existing, data);
      const res = await tx.periodEntry.updateMany({ where: { id, ownerUserId: user.id, version: input.version }, data: { ...data, version: { increment: 1 } } });
      if (res.count !== 1) throw Errors.versionConflict(existing.version + 1);
      if (input.flows) {
        await tx.flowObservation.deleteMany({ where: { periodEntryId: id, ownerUserId: user.id } });
        if (input.flows.length) await tx.flowObservation.createMany({ data: input.flows.map((f) => ({ ownerUserId: user.id, periodEntryId: id, localDate: fromLocalDate(f.localDate), flow: f.flow })) });
        changed.push('flows');
      } else {
        // Keep flow days consistent when the period is shortened.
        await tx.flowObservation.deleteMany({ where: { periodEntryId: id, OR: [{ localDate: { lt: fromLocalDate(start) } }, ...(end ? [{ localDate: { gt: fromLocalDate(end) } }] : [])] } });
      }
      await this.audit.record({ action: 'period.updated', subjectUserId: user.id, resourceType: 'period', resourceId: id, changedFields: changed }, tx);
      return tx.periodEntry.findFirstOrThrow({ where: { id, ownerUserId: user.id }, include: { flows: true } });
    });
    this.events.periodEntriesChanged(user.id);
    return this.toDto(entry);
  }

  async remove(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.periodEntry.findFirst({ where: { id, ownerUserId: user.id } });
      if (!existing) throw Errors.notFound('Period');
      const end = existing.endDate ? ` – ${existing.endDate.toISOString().slice(0, 10)}` : '';
      await this.trash.snapshot(tx, user.id, 'period', 'periodEntry', id, `Period ${existing.startDate.toISOString().slice(0, 10)}${end}`);
      const res = await tx.periodEntry.deleteMany({ where: { id, ownerUserId: user.id } });
      if (res.count !== 1) throw Errors.notFound('Period');
      await this.audit.record({ action: 'period.deleted', subjectUserId: user.id, resourceType: 'period', resourceId: id }, tx);
    });
    this.events.periodEntriesChanged(user.id);
  }

  async history(user: AuthUser, id: string) {
    const entries = await this.audit.history(user.id, 'period', id);
    if (!entries.length) throw Errors.notFound('Period');
    return entries;
  }

  /** Cycle history derived from confirmed entries only (FR-CYC-06). The latest cycle is open (length null). */
  async cycles(user: AuthUser): Promise<CycleDto[]> {
    const rows = await this.prisma.periodEntry.findMany({ where: { ownerUserId: user.id }, orderBy: { startDate: 'asc' }, select: { id: true, startDate: true, endDate: true } });
    return rows
      .map((r, i) => {
        const start = toLocalDate(r.startDate);
        const next = rows[i + 1] ? toLocalDate(rows[i + 1].startDate) : null;
        return {
          periodEntryId: r.id,
          startDate: start,
          endDate: next ? addDays(next, -1) : null,
          lengthDays: next ? diffDays(start, next) : null,
          periodLengthDays: r.endDate ? diffDays(start, toLocalDate(r.endDate)) + 1 : null,
        };
      })
      .reverse();
  }

  /** Calendar items, each typed as confirmed or estimated (FR-CYC-01). Uses the same local-date logic as timeline and reports. */
  async calendar(user: AuthUser, from: string, to: string): Promise<{ items: CalendarItem[]; today: string; ongoingPeriodId: string | null }> {
    if (to < from) throw Errors.invalid('INVALID_DATE_RANGE', 'The end of the range must be after the start.');
    if (diffDays(from, to) > MAX_CALENDAR_DAYS) throw Errors.invalid('RANGE_TOO_LARGE', `Choose a range of up to ${MAX_CALENDAR_DAYS} days.`);
    const [entries, spotting, estimated] = await Promise.all([
      this.prisma.periodEntry.findMany({
        where: { ownerUserId: user.id, startDate: { lte: fromLocalDate(to) }, OR: [{ endDate: { gte: fromLocalDate(from) } }, { endDate: null, startDate: { gte: fromLocalDate(addDays(from, -MAX_PERIOD_DAYS)) } }] },
        include: { flows: true },
      }),
      this.prisma.spottingEntry.findMany({ where: { ownerUserId: user.id, localDate: { gte: fromLocalDate(from), lte: fromLocalDate(to) } } }),
      this.predictions.estimatedDays(user, from, to),
    ]);
    const today = todayIn(user.timezone);
    const items: CalendarItem[] = [];
    let ongoing: string | null = null;
    for (const e of entries) {
      const start = toLocalDate(e.startDate);
      const end = e.endDate ? toLocalDate(e.endDate) : start;
      if (!e.endDate && diffDays(start, today) < MAX_PERIOD_DAYS) ongoing = e.id;
      const flowByDay = new Map(e.flows.map((f) => [toLocalDate(f.localDate), f.flow]));
      const days = new Set([...eachDay(start, end), ...flowByDay.keys()]);
      for (const d of [...days].sort()) if (d >= from && d <= to) items.push({ kind: 'confirmed_period', status: 'confirmed', date: d, periodEntryId: e.id, flow: flowByDay.get(d) ?? null });
    }
    for (const s of spotting) items.push({ kind: 'spotting', status: 'confirmed', date: toLocalDate(s.localDate), spottingId: s.id });
    const confirmedDays = new Set(items.filter((i) => i.kind === 'confirmed_period').map((i) => i.date));
    for (const est of estimated) if (!confirmedDays.has(est.date)) items.push({ kind: 'estimated_period', status: 'estimated', date: est.date, predictionId: est.predictionId, confidence: est.confidence });
    items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return { items, today, ongoingPeriodId: ongoing };
  }
}

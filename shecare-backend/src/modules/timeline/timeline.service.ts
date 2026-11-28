import { Injectable } from '@nestjs/common';
import { fromLocalDate, RECORD_TYPES, toLocalDate, type RecordType, type TimelineItem } from 'shecare-shared';
import type { AuthUser } from '../../common/request-context';
import { Errors } from '../../common/errors';
import { PrismaService } from '../../infrastructure/prisma.service';
import { includeFor, RECORD_RESOURCES, type RecordResourceDef } from '../records/registry';
import { decodeCursor, encodeCursor, RecordsService } from '../records/records.service';

type Row = Record<string, any>;

export interface TimelineFilter {
  from?: string;
  to?: string;
  types?: RecordType[];
  q?: string;
  cursor?: string;
  limit: number;
}

interface Source {
  type: RecordType;
  model: string;
  dateField: string;
  search: string[];
  include?: Record<string, unknown>;
  /** Extra text search conditions (e.g. symptom names). */
  searchExtra?: (q: string) => Row[];
  map: (r: Row) => Omit<TimelineItem, 'id' | 'type' | 'status' | 'updatedAt' | 'edited'>;
}

const ellipsis = (s: string | null | undefined, n = 280) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : (s ?? null));

/**
 * Unified chronological history (FR-TML-*): confirmed records only, newest first, keyset-paginated across all
 * record tables with one (localDate, id) cursor. The same source definitions feed reports and export, so date
 * and timezone logic is identical everywhere (FR-TML-05).
 */
@Injectable()
export class TimelineService {
  readonly sources: Source[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly records: RecordsService,
  ) {
    const generic = RECORD_RESOURCES.filter((d) => d.timeline !== false && (RECORD_TYPES as readonly string[]).includes(d.type)).map((d) => this.fromDef(d));
    this.sources = [
      {
        type: 'period',
        model: 'periodEntry',
        dateField: 'startDate',
        search: ['notes'],
        include: { flows: true },
        map: (r) => {
          const start = toLocalDate(r.startDate);
          const end = r.endDate ? toLocalDate(r.endDate) : null;
          const flows = (r.flows as { flow: string }[]).map((f) => f.flow.replace('_', ' '));
          return {
            localDate: start,
            occurredAt: null,
            title: end ? (end === start ? 'Period (1 day)' : `Period ${start} → ${end}`) : 'Period started',
            detail: [r.source === 'import' ? 'Imported' : null, flows.length ? `Flow: ${[...new Set(flows)].join(', ')}` : null, end ? null : 'No end date recorded'].filter(Boolean).join(' · ') || null,
            notes: ellipsis(r.notes),
            resourcePath: `/period-entries/${r.id}`,
          };
        },
      },
      {
        type: 'symptom',
        model: 'symptomLog',
        dateField: 'localDate',
        search: ['notes'],
        include: { symptomDefinition: { select: { name: true } }, customSymptom: { select: { name: true } } },
        searchExtra: (q) => [{ symptomDefinition: { name: { contains: q, mode: 'insensitive' } } }, { customSymptom: { name: { contains: q, mode: 'insensitive' } } }],
        map: (r) => ({
          localDate: toLocalDate(r.localDate),
          occurredAt: r.occurredAt?.toISOString() ?? null,
          title: r.symptomDefinition?.name ?? r.customSymptom?.name ?? 'Symptom',
          detail: r.severity ? `Severity ${r.severity}/5` : null,
          notes: ellipsis(r.notes),
          resourcePath: `/symptoms/${r.id}`,
        }),
      },
      ...generic,
    ];
  }

  private fromDef(def: RecordResourceDef): Source {
    return {
      type: def.type as RecordType,
      model: def.model,
      dateField: 'localDate',
      search: (def.search ?? []).filter((f) => !(def.encrypted ?? []).includes(f)),
      include: includeFor(def),
      map: (r) => {
        const s = this.records.serialize(def, r);
        const path = def.parent ? def.path.replace(':parentId', r[def.parent.field]) : def.path;
        return { localDate: s.localDate, occurredAt: r.occurredAt?.toISOString() ?? null, title: def.title(s), detail: def.detail(s), notes: ellipsis(s.notes), resourcePath: `/${path}/${r.id}` };
      },
    };
  }

  private where(src: Source, userId: string, f: { from?: string; to?: string; q?: string; before?: { d: string; id: string } | null }): Row {
    const where: Row = { ownerUserId: userId };
    const and: Row[] = [];
    if (f.from || f.to) where[src.dateField] = { ...(f.from ? { gte: fromLocalDate(f.from) } : {}), ...(f.to ? { lte: fromLocalDate(f.to) } : {}) };
    if (f.before) and.push({ OR: [{ [src.dateField]: { lt: fromLocalDate(f.before.d) } }, { [src.dateField]: fromLocalDate(f.before.d), id: { lt: f.before.id } }] });
    if (f.q) {
      const ors = [...src.search.map((field) => ({ [field]: { contains: f.q, mode: 'insensitive' } })), ...(src.searchExtra?.(f.q) ?? [])];
      if (!ors.length) return { id: '00000000-0000-0000-0000-000000000000' };
      and.push({ OR: ors });
    }
    if (and.length) where.AND = and;
    return where;
  }

  private toItem(src: Source, r: Row): TimelineItem {
    return { id: r.id, type: src.type, status: 'confirmed', ...src.map(r), updatedAt: r.updatedAt.toISOString(), edited: (r.version ?? 1) > 1 };
  }

  private selected(types?: RecordType[]) {
    return types?.length ? this.sources.filter((s) => types.includes(s.type)) : this.sources;
  }

  async page(user: AuthUser, f: TimelineFilter): Promise<{ data: TimelineItem[]; nextCursor: string | null }> {
    if (f.from && f.to && f.to < f.from) throw Errors.invalid('INVALID_DATE_RANGE', 'The end of the range must be after the start.');
    const before = decodeCursor(f.cursor);
    const batches = await Promise.all(
      this.selected(f.types).map(async (src) => {
        const rows: Row[] = await (this.prisma as any)[src.model].findMany({
          where: this.where(src, user.id, { ...f, before }),
          orderBy: [{ [src.dateField]: 'desc' }, { id: 'desc' }],
          take: f.limit + 1,
          include: src.include,
        });
        return rows.map((r) => this.toItem(src, r));
      }),
    );
    const merged = batches.flat().sort((a, b) => (a.localDate === b.localDate ? (a.id < b.id ? 1 : -1) : a.localDate < b.localDate ? 1 : -1));
    const page = merged.slice(0, f.limit);
    const last = page[page.length - 1];
    return { data: page, nextCursor: merged.length > f.limit && last ? encodeCursor({ d: last.localDate, id: last.id }) : null };
  }

  /** Everything in a range for reports and export, oldest first (bounded). */
  async collect(userId: string, from: string, to: string, types: RecordType[], max = 20_000): Promise<TimelineItem[]> {
    const batches = await Promise.all(
      this.selected(types).map(async (src) => {
        const rows: Row[] = await (this.prisma as any)[src.model].findMany({
          where: this.where(src, userId, { from, to }),
          orderBy: [{ [src.dateField]: 'asc' }, { id: 'asc' }],
          take: max,
          include: src.include,
        });
        return rows.map((r) => this.toItem(src, r));
      }),
    );
    return batches.flat().sort((a, b) => (a.localDate === b.localDate ? (a.id < b.id ? -1 : 1) : a.localDate < b.localDate ? -1 : 1)).slice(0, max);
  }
}

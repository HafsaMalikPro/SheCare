import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { diffDays, fromLocalDate, isValidLocalDate, todayIn, toLocalDate } from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService } from '../../infrastructure/prisma.service';
import { DomainEvents } from '../events/domain-events';
import { parseCsv } from '../reports/csv';

type Kind = 'periods' | 'symptoms';
type DateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY';
const FIELDS: Record<Kind, { key: string; required: boolean; hints: string[] }[]> = {
  periods: [
    { key: 'startDate', required: true, hints: ['start', 'start date', 'period start', 'date', 'first day'] },
    { key: 'endDate', required: false, hints: ['end', 'end date', 'period end', 'last day'] },
    { key: 'notes', required: false, hints: ['notes', 'note', 'comment'] },
  ],
  symptoms: [
    { key: 'date', required: true, hints: ['date', 'day', 'logged'] },
    { key: 'symptom', required: true, hints: ['symptom', 'name', 'type'] },
    { key: 'severity', required: false, hints: ['severity', 'intensity', 'level'] },
    { key: 'notes', required: false, hints: ['notes', 'note', 'comment'] },
  ],
};

interface PreviewRow {
  row: number;
  values: Record<string, string | number | null>;
  errors: string[];
  duplicate: boolean;
}

/**
 * Historical CSV import (FR-IMP-*): upload → preview with column mapping and duplicate detection → commit.
 * Imported rows are tagged with the import job and can be undone as one batch. Nothing is written before commit.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly flags: FeatureFlagService,
    private readonly events: DomainEvents,
  ) {}

  async create(user: AuthUser, input: { kind: Kind; fileName: string; csv: string }) {
    await this.flags.require('csv_import');
    const rows = parseCsv(input.csv);
    if (rows.length < 2) throw Errors.invalid('CSV_EMPTY', 'The file needs a header row and at least one data row.');
    if (rows.length > 5001) throw Errors.invalid('CSV_TOO_LARGE', 'Import up to 5,000 rows at a time.');
    const headers = rows[0].map((h) => h.trim()).slice(0, 50);
    const job = await this.prisma.importJob.create({ data: { ownerUserId: user.id, kind: input.kind, fileName: input.fileName, rawCsv: input.csv, rowCount: rows.length - 1, headers } });
    const lower = headers.map((h) => h.toLowerCase());
    const suggested: Record<string, string> = {};
    for (const f of FIELDS[input.kind]) {
      const idx = lower.findIndex((h) => f.hints.includes(h)) ?? -1;
      const fuzzy = idx >= 0 ? idx : lower.findIndex((h) => f.hints.some((hint) => h.includes(hint)));
      if (fuzzy >= 0) suggested[f.key] = headers[fuzzy];
    }
    return { id: job.id, kind: job.kind, fileName: job.fileName, rowCount: job.rowCount, headers, fields: FIELDS[input.kind], suggestedMapping: { ...suggested, dateFormat: guessFormat(rows.slice(1, 20), headers.indexOf(suggested.startDate ?? suggested.date ?? '')) } };
  }

  private async job(user: AuthUser, id: string) {
    const job = await this.prisma.importJob.findFirst({ where: { id, ownerUserId: user.id } });
    if (!job) throw Errors.notFound('Import');
    return job;
  }

  async preview(user: AuthUser, id: string, mapping: Record<string, string>) {
    const job = await this.job(user, id);
    if (job.status !== 'uploaded' && job.status !== 'previewed') throw Errors.conflict('IMPORT_CLOSED', 'This import has already been committed or undone.');
    const rows = await this.parse(user, job.kind as Kind, job.rawCsv ?? '', mapping);
    await this.prisma.importJob.update({ where: { id }, data: { status: 'previewed', mapping: mapping as Prisma.InputJsonValue } });
    return { id, total: rows.length, valid: rows.filter((r) => !r.errors.length).length, duplicates: rows.filter((r) => r.duplicate).length, invalid: rows.filter((r) => r.errors.length).length, rows: rows.slice(0, 200) };
  }

  private async parse(user: AuthUser, kind: Kind, csv: string, mapping: Record<string, string>): Promise<PreviewRow[]> {
    const rows = parseCsv(csv);
    const headers = rows[0].map((h) => h.trim());
    for (const f of FIELDS[kind]) {
      if (f.required && !mapping[f.key]) throw Errors.invalid('MAPPING_INCOMPLETE', `Choose a column for "${f.key}".`);
      if (mapping[f.key] && !headers.includes(mapping[f.key])) throw Errors.invalid('MAPPING_INVALID', `Column "${mapping[f.key]}" is not in the file.`);
    }
    const fmt = (mapping.dateFormat as DateFormat) ?? 'YYYY-MM-DD';
    const col = (r: string[], key: string) => (mapping[key] ? (r[headers.indexOf(mapping[key])] ?? '').trim() : '');
    const today = todayIn(user.timezone);
    const out: PreviewRow[] = [];
    if (kind === 'periods') {
      const existing = await this.prisma.periodEntry.findMany({ where: { ownerUserId: user.id }, select: { startDate: true, endDate: true } });
      const ranges = existing.map((e) => [toLocalDate(e.startDate), toLocalDate(e.endDate ?? e.startDate)] as const);
      rows.slice(1).forEach((r, i) => {
        const errors: string[] = [];
        const start = toIso(col(r, 'startDate'), fmt);
        const endRaw = col(r, 'endDate');
        const end = endRaw ? toIso(endRaw, fmt) : null;
        if (!start) errors.push('Start date is not a valid date');
        if (endRaw && !end) errors.push('End date is not a valid date');
        if (start && start > today) errors.push('Start date is in the future');
        if (start && end && end < start) errors.push('End date is before the start date');
        if (start && end && diffDays(start, end) > 44) errors.push('Period longer than 45 days');
        const s = start ?? '';
        const e = end ?? s;
        const duplicate = Boolean(start) && (ranges.some(([a, b]) => a <= e && b >= s) || out.some((o) => !o.errors.length && (o.values.startDate as string) <= e && ((o.values.endDate as string | null) ?? (o.values.startDate as string)) >= s));
        out.push({ row: i + 2, values: { startDate: start, endDate: end, notes: col(r, 'notes') || null }, errors, duplicate });
      });
    } else {
      const defs = await this.prisma.symptomDefinition.findMany({ select: { name: true, code: true } });
      const known = new Set(defs.flatMap((d) => [d.name.toLowerCase(), d.code]));
      const existing = await this.prisma.symptomLog.findMany({ where: { ownerUserId: user.id }, select: { localDate: true, symptomDefinition: { select: { name: true } }, customSymptom: { select: { name: true } } } });
      const keys = new Set(existing.map((e) => `${toLocalDate(e.localDate)}|${(e.symptomDefinition?.name ?? e.customSymptom?.name ?? '').toLowerCase()}`));
      rows.slice(1).forEach((r, i) => {
        const errors: string[] = [];
        const date = toIso(col(r, 'date'), fmt);
        const symptom = col(r, 'symptom').slice(0, 60);
        const sevRaw = col(r, 'severity');
        const severity = sevRaw ? Number(sevRaw) : null;
        if (!date) errors.push('Date is not valid');
        if (date && date > today) errors.push('Date is in the future');
        if (!symptom) errors.push('Symptom is empty');
        if (severity !== null && (!Number.isInteger(severity) || severity < 1 || severity > 5)) errors.push('Severity must be 1–5');
        const key = `${date}|${symptom.toLowerCase()}`;
        out.push({ row: i + 2, values: { date, symptom, severity, notes: col(r, 'notes') || null, newCustomSymptom: symptom && !known.has(symptom.toLowerCase()) ? 1 : 0 }, errors, duplicate: keys.has(key) });
        keys.add(key);
      });
    }
    return out;
  }

  async commit(user: AuthUser, id: string, mapping: Record<string, string>, skipDuplicates: boolean) {
    const job = await this.job(user, id);
    if (job.status === 'committed') throw Errors.conflict('IMPORT_ALREADY_COMMITTED', 'This import was already committed.');
    if (job.status === 'undone') throw Errors.conflict('IMPORT_CLOSED', 'This import was undone. Upload the file again to re-import.');
    const rows = (await this.parse(user, job.kind as Kind, job.rawCsv ?? '', mapping)).filter((r) => !r.errors.length && !(skipDuplicates && r.duplicate));
    if (job.kind === 'periods' && rows.some((r) => r.duplicate)) throw Errors.conflict('PERIOD_ENTRY_OVERLAP', 'Some periods overlap ones you already recorded. Keep "skip duplicates" on.');
    let created = 0;
    await this.prisma.$transaction(
      async (tx) => {
        if (job.kind === 'periods') {
          for (const r of rows) {
            await tx.periodEntry.create({ data: { ownerUserId: user.id, startDate: fromLocalDate(r.values.startDate as string), endDate: r.values.endDate ? fromLocalDate(r.values.endDate as string) : null, timezone: user.timezone, source: 'import', notes: (r.values.notes as string) ?? null, importJobId: id } });
            created++;
          }
        } else {
          const defs = await tx.symptomDefinition.findMany();
          const customs = new Map((await tx.userCustomSymptom.findMany({ where: { ownerUserId: user.id } })).map((c) => [c.name.toLowerCase(), c.id]));
          for (const r of rows) {
            const name = r.values.symptom as string;
            const def = defs.find((d) => d.name.toLowerCase() === name.toLowerCase() || d.code === name.toLowerCase());
            let customId: string | null = null;
            if (!def) {
              customId = customs.get(name.toLowerCase()) ?? null;
              if (!customId) {
                customId = (await tx.userCustomSymptom.create({ data: { ownerUserId: user.id, name } })).id;
                customs.set(name.toLowerCase(), customId);
              }
            }
            await tx.symptomLog.create({ data: { ownerUserId: user.id, symptomDefinitionId: def?.id ?? null, customSymptomId: customId, localDate: fromLocalDate(r.values.date as string), timezone: user.timezone, severity: (r.values.severity as number | null) ?? null, notes: (r.values.notes as string) ?? null, importJobId: id } });
            created++;
          }
        }
        await tx.importJob.update({ where: { id }, data: { status: 'committed', committedAt: new Date(), mapping: mapping as Prisma.InputJsonValue, rawCsv: null, result: { created } } });
      },
      { timeout: 60_000 },
    );
    await this.audit.record({ action: 'import.committed', subjectUserId: user.id, resourceType: 'import_job', resourceId: id, meta: { created, kind: job.kind } });
    if (job.kind === 'periods') this.events.periodEntriesChanged(user.id, 'import');
    return { id, created };
  }

  async undo(user: AuthUser, id: string) {
    const job = await this.job(user, id);
    if (job.status !== 'committed') throw Errors.conflict('IMPORT_NOT_COMMITTED', 'Only committed imports can be undone.');
    const removed = await this.prisma.$transaction(async (tx) => {
      const n = job.kind === 'periods' ? (await tx.periodEntry.deleteMany({ where: { ownerUserId: user.id, importJobId: id } })).count : (await tx.symptomLog.deleteMany({ where: { ownerUserId: user.id, importJobId: id } })).count;
      await tx.importJob.update({ where: { id }, data: { status: 'undone', undoneAt: new Date() } });
      return n;
    });
    await this.audit.record({ action: 'import.undone', subjectUserId: user.id, resourceType: 'import_job', resourceId: id, meta: { removed } });
    if (job.kind === 'periods') this.events.periodEntriesChanged(user.id, 'import_undo');
    return { id, removed };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.importJob.findMany({ where: { ownerUserId: user.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, kind: true, fileName: true, status: true, rowCount: true, result: true, createdAt: true, committedAt: true, undoneAt: true } });
    return rows;
  }

  /** Uncommitted CSV contents are deleted after 24 hours (data minimisation). */
  async pruneStale() {
    const r = await this.prisma.importJob.updateMany({ where: { status: { in: ['uploaded', 'previewed'] }, createdAt: { lt: new Date(Date.now() - 86_400_000) } }, data: { rawCsv: null, status: 'failed' } });
    return r.count;
  }
}

function toIso(v: string, fmt: DateFormat): string | null {
  const s = v.trim();
  let y: string, m: string, d: string;
  if (fmt === 'YYYY-MM-DD') {
    const r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    if (!r) return null;
    [, y, m, d] = r;
  } else {
    const r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
    if (!r) return null;
    [d, m] = fmt === 'DD/MM/YYYY' ? [r[1], r[2]] : [r[2], r[1]];
    y = r[3];
  }
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidLocalDate(iso) ? iso : null;
}

function guessFormat(rows: string[][], idx: number): DateFormat {
  if (idx < 0) return 'YYYY-MM-DD';
  const vals = rows.map((r) => r[idx] ?? '');
  if (vals.some((v) => /^\d{4}-/.test(v))) return 'YYYY-MM-DD';
  if (vals.some((v) => /^(1[3-9]|2\d|3[01])[/.-]/.test(v))) return 'DD/MM/YYYY';
  if (vals.some((v) => /^\d{1,2}[/.-](1[3-9]|2\d|3[01])[/.-]/.test(v))) return 'MM/DD/YYYY';
  return 'DD/MM/YYYY';
}

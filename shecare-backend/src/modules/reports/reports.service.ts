import { Inject, Injectable, Logger } from '@nestjs/common';
import type { HealthReport } from '@prisma/client';
import { createHash } from 'crypto';
import PDFDocument from 'pdfkit';
import {
  diffDays, fromLocalDate, PREDICTION_DISCLAIMER, RECORD_TYPE_LABELS, todayIn, toLocalDate,
  type CreateReportInput, type RecordType, type ReportDto, type ReportPreview, type TimelineItem,
} from 'shecare-shared';
import { ENV, type Env } from '../../config/configuration';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { QueueService } from '../../infrastructure/queue';
import { StorageService } from '../../infrastructure/storage';
import { EntitlementService } from '../billing/entitlements.service';
import { median } from '../predictions/engine';
import { TimelineService } from '../timeline/timeline.service';
import { toCsv } from './csv';

const MAX_RANGE_DAYS = 3 * 366;
export const REPORT_CAVEATS = [
  'This report contains only the records you selected and entered yourself, for the date range shown.',
  'It is an organised summary for conversations with your clinician. It is not a diagnosis or medical advice.',
  'Gaps may mean nothing was recorded, not that nothing happened.',
  'Estimated dates are never included as recorded events.',
];

/**
 * Reports (FR-RPT-*): preview first, then asynchronous generation into private storage; download through a
 * short-lived signed URL after an ownership check. Basic reports are always free (FR-RPT-06).
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly timeline: TimelineService,
    private readonly storage: StorageService,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private checkRange(user: AuthUser, from: string, to: string) {
    if (to < from) throw Errors.invalid('INVALID_DATE_RANGE', 'The end date must be on or after the start date.', [{ field: 'to', issue: 'before from' }]);
    if (diffDays(from, to) > MAX_RANGE_DAYS) throw Errors.invalid('RANGE_TOO_LARGE', 'Choose a range of up to 3 years.');
    if (from > todayIn(user.timezone)) throw Errors.invalid('DATE_IN_FUTURE', 'The range starts in the future.');
  }

  async preview(user: AuthUser, from: string, to: string, categories: RecordType[]): Promise<ReportPreview> {
    this.checkRange(user, from, to);
    const items = await this.timeline.collect(user.id, from, to, categories);
    return {
      from,
      to,
      timezone: user.timezone,
      totalRecords: items.length,
      caveats: REPORT_CAVEATS,
      sections: categories.map((type) => {
        const rows = items.filter((i) => i.type === type);
        return { type, label: RECORD_TYPE_LABELS[type], count: rows.length, sample: rows.slice(-5).map((r) => ({ localDate: r.localDate, title: r.title, detail: r.detail })) };
      }),
    };
  }

  private async dto(r: HealthReport): Promise<ReportDto> {
    const expired = r.status === 'ready' && r.expiresAt && r.expiresAt.getTime() < Date.now();
    const ready = r.status === 'ready' && !expired && r.objectKey;
    return {
      id: r.id,
      from: toLocalDate(r.fromDate),
      to: toLocalDate(r.toDate),
      categories: r.categories as RecordType[],
      format: r.format as 'pdf' | 'csv',
      template: r.template as 'basic' | 'doctor',
      status: expired ? 'expired' : r.status,
      sizeBytes: r.sizeBytes,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      download: ready ? await this.storage.signedDownload(r.objectKey!, fileName(r), r.format === 'pdf' ? 'application/pdf' : 'text/csv').then((u) => ({ url: u.url, expiresAt: u.expiresAt })) : null,
      error: r.error,
    };
  }

  async create(user: AuthUser, input: CreateReportInput) {
    this.checkRange(user, input.from, input.to);
    if (input.template === 'doctor') await this.entitlements.require(user.id, 'detailed_doctor_report');
    const report = await this.prisma.healthReport.create({
      data: { ownerUserId: user.id, fromDate: fromLocalDate(input.from), toDate: fromLocalDate(input.to), categories: [...new Set(input.categories)], format: input.format, template: input.template, includeNotes: input.includeNotes, timezone: user.timezone },
    });
    await this.audit.record({ action: 'report.requested', subjectUserId: user.id, resourceType: 'report', resourceId: report.id, meta: { format: input.format, template: input.template } });
    const queued = await this.queues.add('reports', { reportId: report.id }, { jobId: `report_${report.id}` });
    if (!queued) await this.generate(report.id).catch((e) => this.logger.error(`Inline report failed: ${(e as Error).message}`));
    return this.get(user, report.id);
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.healthReport.findMany({ where: { ownerUserId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return Promise.all(rows.map((r) => this.dto(r)));
  }

  async get(user: AuthUser, id: string) {
    const r = await this.prisma.healthReport.findFirst({ where: { id, ownerUserId: user.id } });
    if (!r) throw Errors.notFound('Report');
    if (r.status === 'ready') await this.audit.record({ action: 'report.download_url_issued', subjectUserId: user.id, resourceType: 'report', resourceId: id });
    return this.dto(r);
  }

  async remove(user: AuthUser, id: string) {
    const r = await this.prisma.healthReport.findFirst({ where: { id, ownerUserId: user.id } });
    if (!r) throw Errors.notFound('Report');
    if (r.objectKey) await this.storage.delete(r.objectKey);
    await this.prisma.healthReport.delete({ where: { id } });
    await this.audit.record({ action: 'report.deleted', subjectUserId: user.id, resourceType: 'report', resourceId: id });
  }

  /** Worker job (idempotent by report ID). Output depends only on the stored request and the records (FR-RPT-07). */
  async generate(reportId: string) {
    const r = await this.prisma.healthReport.findUnique({ where: { id: reportId } });
    if (!r || r.status === 'ready') return;
    await this.prisma.healthReport.update({ where: { id: reportId }, data: { status: 'processing', attempts: { increment: 1 } } });
    try {
      const from = toLocalDate(r.fromDate);
      const to = toLocalDate(r.toDate);
      const items = await this.timeline.collect(r.ownerUserId, from, to, r.categories as RecordType[]);
      const body = r.format === 'csv' ? this.csv(items, r.includeNotes) : await this.pdf(r, items);
      const key = `reports/${r.ownerUserId}/${r.id}.${r.format}`;
      await this.storage.put(key, body, r.format === 'pdf' ? 'application/pdf' : 'text/csv');
      await this.prisma.healthReport.update({
        where: { id: reportId },
        data: { status: 'ready', objectKey: key, sizeBytes: body.length, contentHash: createHash('sha256').update(JSON.stringify(items.map((i) => [i.id, i.localDate, i.title, i.detail, r.includeNotes ? i.notes : null]))).digest('hex'), completedAt: new Date(), expiresAt: new Date(Date.now() + this.env.REPORT_TTL_DAYS * 86_400_000), error: null },
      });
    } catch (e) {
      await this.prisma.healthReport.update({ where: { id: reportId }, data: { status: 'failed', error: 'The report could not be generated. It will be retried automatically; you can also request it again.' } });
      throw e;
    }
  }

  csv(items: TimelineItem[], includeNotes: boolean): Buffer {
    const headers = ['date', 'time_utc', 'category', 'record', 'details', ...(includeNotes ? ['notes'] : []), 'edited'];
    return Buffer.from(toCsv(headers, items.map((i) => [i.localDate, i.occurredAt ?? '', RECORD_TYPE_LABELS[i.type], i.title, i.detail ?? '', ...(includeNotes ? [i.notes ?? ''] : []), i.edited ? 'yes' : 'no'])), 'utf8');
  }

  private pdf(r: HealthReport, items: TimelineItem[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'SheCare health record summary', Creator: 'SheCare', CreationDate: r.createdAt, ModDate: r.createdAt } });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      const sage = '#355E50';
      const from = toLocalDate(r.fromDate);
      const to = toLocalDate(r.toDate);
      doc.fillColor(sage).fontSize(20).text('SheCare', { continued: true }).fillColor('#282D2A').fontSize(14).text(r.template === 'doctor' ? '  ·  Summary for your clinician' : '  ·  Health record summary');
      doc.moveDown(0.3).fontSize(10).fillColor('#5b625e').text(`Date range: ${from} to ${to} (dates in ${r.timezone})   ·   Records: ${items.length}   ·   Prepared: ${toLocalDate(r.createdAt)}`);
      doc.moveDown(0.8).fillColor('#7a5a1e').fontSize(9).text(REPORT_CAVEATS.join(' '), { align: 'left' });
      doc.moveDown(0.8);

      if (r.template === 'doctor') this.doctorSummary(doc, items, sage);

      const types = r.categories as RecordType[];
      for (const type of types) {
        const rows = items.filter((i) => i.type === type);
        if (doc.y > 720) doc.addPage();
        doc.moveDown(0.5).fillColor(sage).fontSize(13).text(`${RECORD_TYPE_LABELS[type]} (${rows.length})`);
        doc.moveTo(48, doc.y + 2).lineTo(547, doc.y + 2).strokeColor('#DCE9DF').stroke();
        doc.moveDown(0.4).fillColor('#282D2A').fontSize(9.5);
        if (!rows.length) doc.fillColor('#5b625e').text('No records in this range.');
        for (const i of rows) {
          if (doc.y > 770) doc.addPage();
          doc.fillColor('#282D2A').font('Helvetica-Bold').text(i.localDate, { continued: true, width: 495 }).font('Helvetica').text(`   ${i.title}${i.detail ? ` — ${i.detail}` : ''}${i.edited ? '  (edited)' : ''}`);
          if (r.includeNotes && i.notes) doc.fillColor('#5b625e').fontSize(8.5).text(`Note: ${i.notes}`, { indent: 12 }).fontSize(9.5);
        }
      }
      doc.moveDown(1).fillColor('#5b625e').fontSize(8).text(`${PREDICTION_DISCLAIMER} SheCare does not diagnose conditions or recommend treatment.`);
      doc.end();
    });
  }

  /** Doctor-ready summary block: counts and patterns from the selected records only. */
  private doctorSummary(doc: PDFKit.PDFDocument, items: TimelineItem[], sage: string) {
    const periods = items.filter((i) => i.type === 'period');
    const lengths = periods.slice(1).map((p, i) => diffDays(periods[i].localDate, p.localDate)).filter((l) => l >= 15 && l <= 90);
    const symptomCounts = new Map<string, number>();
    for (const s of items.filter((i) => i.type === 'symptom' || i.type === 'menopause_episode')) symptomCounts.set(s.title, (symptomCounts.get(s.title) ?? 0) + 1);
    const lines: string[] = [];
    if (periods.length) lines.push(`Periods recorded: ${periods.length}${lengths.length ? `; cycle lengths ${Math.min(...lengths)}–${Math.max(...lengths)} days (median ${median(lengths)}, ${lengths.length} complete cycles)` : ''}.`);
    if (symptomCounts.size) lines.push(`Most logged symptoms: ${[...symptomCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, c]) => `${n} (${c})`).join(', ')}.`);
    const meds = items.filter((i) => i.type === 'medication' || i.type === 'treatment');
    if (meds.length) lines.push(`Medications and treatments recorded: ${[...new Set(meds.map((m) => m.title.replace(/^Started /, '')))].join(', ')}.`);
    const conditions = items.filter((i) => i.type === 'condition');
    if (conditions.length) lines.push(`Conditions the user reports: ${conditions.map((c) => c.title).join(', ')}.`);
    const appts = items.filter((i) => i.type === 'appointment');
    if (appts.length) lines.push(`Appointments recorded: ${appts.length}.`);
    if (!lines.length) return;
    doc.fillColor(sage).fontSize(13).text('Summary');
    doc.moveDown(0.3).fillColor('#282D2A').fontSize(10);
    for (const l of lines) doc.text(`•  ${l}`);
    doc.moveDown(0.6);
  }
}

function fileName(r: HealthReport) {
  return `shecare-report-${toLocalDate(r.fromDate)}-to-${toLocalDate(r.toDate)}.${r.format}`;
}

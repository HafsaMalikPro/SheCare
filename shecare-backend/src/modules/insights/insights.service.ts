import { Injectable } from '@nestjs/common';
import { addDays, diffDays, fromLocalDate, todayIn, toLocalDate, type InsightDto } from 'shecare-shared';
import type { AuthUser } from '../../common/request-context';
import { PrismaService } from '../../infrastructure/prisma.service';
import { median } from '../predictions/engine';

interface Draft {
  kind: string;
  title: string;
  body: string;
  sampleSize: number;
  from: string | null;
  to: string | null;
  caveats: string[];
  evidence: { resourceType: string; resourceId: string }[];
  premium?: boolean;
}

const WINDOW_DAYS = 90;
const NO_CAUSATION = 'This describes your records only. It does not show cause and effect and is not a diagnosis.';

/**
 * Basic insights (FR-INS-*): descriptive summaries with sample size, date range, caveats and evidence links.
 * They never diagnose or claim causation (FR-INS-03). The persisted snapshot links each insight to its records.
 */
@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  async compute(user: AuthUser): Promise<InsightDto[]> {
    const to = todayIn(user.timezone);
    const from = addDays(to, -WINDOW_DAYS + 1);
    const range = { gte: fromLocalDate(from), lte: fromLocalDate(to) };
    const [periods, symptoms, moods, sleeps] = await Promise.all([
      this.prisma.periodEntry.findMany({ where: { ownerUserId: user.id }, orderBy: { startDate: 'asc' }, select: { id: true, startDate: true, endDate: true } }),
      this.prisma.symptomLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { id: true, localDate: true, severity: true, symptomDefinition: { select: { name: true } }, customSymptom: { select: { name: true } } } }),
      this.prisma.moodLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { id: true, localDate: true, mood: true } }),
      this.prisma.sleepLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { id: true, localDate: true, durationMinutes: true, quality: true } }),
    ]);
    const drafts: Draft[] = [];

    const lengths = periods.slice(1).map((p, i) => ({ len: diffDays(toLocalDate(periods[i].startDate), toLocalDate(p.startDate)), id: periods[i].id })).filter((c) => c.len >= 15 && c.len <= 90);
    if (lengths.length >= 2) {
      const ls = lengths.map((l) => l.len);
      drafts.push({
        kind: 'cycle_variability',
        title: 'Your recorded cycle lengths',
        body: `Across ${ls.length} complete cycles your cycles ranged from ${Math.min(...ls)} to ${Math.max(...ls)} days (median ${median(ls)}). ${Math.max(...ls) - Math.min(...ls) > 7 ? 'They vary by more than a week, which is common and worth mentioning to a clinician if it concerns you.' : 'They have been fairly consistent.'}`,
        sampleSize: ls.length,
        from: toLocalDate(periods[0].startDate),
        to: toLocalDate(periods[periods.length - 1].startDate),
        caveats: ['Only cycles between 15 and 90 days are included; missing entries make cycles look longer.', NO_CAUSATION],
        evidence: lengths.map((l) => ({ resourceType: 'period', resourceId: l.id })),
      });
    } else {
      drafts.push({ kind: 'cycle_variability', title: 'Cycle pattern', body: 'Not enough data yet: record at least three periods to see how your cycle lengths vary.', sampleSize: lengths.length, from: null, to: null, caveats: ['A menstrual cycle is not required to use SheCare.'], evidence: [] });
    }

    if (symptoms.length) {
      const counts = new Map<string, { n: number; ids: string[]; sev: number[]; days: Set<string> }>();
      for (const s of symptoms) {
        const name = s.symptomDefinition?.name ?? s.customSymptom?.name ?? 'Symptom';
        const c = counts.get(name) ?? { n: 0, ids: [], sev: [], days: new Set() };
        c.n++;
        c.ids.push(s.id);
        c.days.add(toLocalDate(s.localDate));
        if (s.severity) c.sev.push(s.severity);
        counts.set(name, c);
      }
      const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3);
      drafts.push({
        kind: 'symptom_frequency',
        title: 'Most frequently logged symptoms',
        body: top.map(([name, c]) => `${name}: ${c.n} ${c.n === 1 ? 'entry' : 'entries'} on ${c.days.size} ${c.days.size === 1 ? 'day' : 'days'}${c.sev.length ? `, average severity ${(c.sev.reduce((a, b) => a + b, 0) / c.sev.length).toFixed(1)}/5` : ''}`).join('. ') + '.',
        sampleSize: symptoms.length,
        from,
        to,
        caveats: ['Counts reflect what you logged, not every time a symptom happened.', NO_CAUSATION],
        evidence: top.flatMap(([, c]) => c.ids.slice(0, 50)).map((id) => ({ resourceType: 'symptom', resourceId: id })),
      });
    }

    if (sleeps.length >= 3) {
      const avg = sleeps.reduce((a, s) => a + s.durationMinutes, 0) / sleeps.length;
      const q = sleeps.filter((s) => s.quality).map((s) => s.quality!);
      drafts.push({
        kind: 'sleep_summary',
        title: 'Sleep over the last 90 days',
        body: `On ${sleeps.length} nights you logged, you slept on average ${Math.floor(avg / 60)} h ${Math.round(avg % 60)} min${q.length ? `, with an average quality of ${(q.reduce((a, b) => a + b, 0) / q.length).toFixed(1)}/5` : ''}.`,
        sampleSize: sleeps.length,
        from,
        to,
        caveats: ['Nights without an entry are not included.', NO_CAUSATION],
        evidence: sleeps.slice(0, 100).map((s) => ({ resourceType: 'sleep', resourceId: s.id })),
      });
    }

    if (moods.length >= 3) {
      const avg = moods.reduce((a, m) => a + m.mood, 0) / moods.length;
      drafts.push({
        kind: 'mood_summary',
        title: 'Mood over the last 90 days',
        body: `Across ${moods.length} mood entries your average was ${avg.toFixed(1)} out of 5. ${moods.filter((m) => m.mood <= 2).length} entries were 2 or lower.`,
        sampleSize: moods.length,
        from,
        to,
        caveats: ['If you are struggling with your mood, please reach out to a clinician or a local support line.', NO_CAUSATION],
        evidence: moods.slice(0, 100).map((m) => ({ resourceType: 'mood', resourceId: m.id })),
      });
    }

    // Persist the snapshot with its evidence (FR-INS-02). Replace atomically, one recompute per user at a time: two
    // concurrent requests (dashboard + insights page) would otherwise each delete only the rows they can see and both
    // insert, doubling every insight. The advisory lock is transaction-scoped and released at COMMIT/ROLLBACK.
    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`insights:${user.id}`}, 0))`;
      await tx.insight.deleteMany({ where: { ownerUserId: user.id } });
      for (const d of drafts) {
        await tx.insight.create({
          data: {
            ownerUserId: user.id,
            kind: d.kind,
            title: d.title,
            body: d.body,
            sampleSize: d.sampleSize,
            fromDate: d.from ? fromLocalDate(d.from) : null,
            toDate: d.to ? fromLocalDate(d.to) : null,
            caveats: d.caveats,
            premium: d.premium ?? false,
            evidence: d.evidence.length ? { create: d.evidence } : undefined,
          },
        });
      }
      return tx.insight.findMany({ where: { ownerUserId: user.id }, include: { evidence: true }, orderBy: { computedAt: 'asc' } });
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      sampleSize: r.sampleSize,
      from: r.fromDate ? toLocalDate(r.fromDate) : null,
      to: r.toDate ? toLocalDate(r.toDate) : null,
      caveats: r.caveats,
      evidence: r.evidence.map((e) => ({ resourceType: e.resourceType, resourceId: e.resourceId })),
      computedAt: r.computedAt.toISOString(),
      premium: r.premium,
    }));
  }

  /** Daily series for charts (sample size + date range shown in the UI; §13.5). */
  async trends(user: AuthUser, days: number) {
    const to = todayIn(user.timezone);
    const from = addDays(to, -days + 1);
    const range = { gte: fromLocalDate(from), lte: fromLocalDate(to) };
    const [sleeps, moods, symptoms, cycles, bbt] = await Promise.all([
      this.prisma.sleepLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { localDate: true, durationMinutes: true, quality: true }, orderBy: { localDate: 'asc' } }),
      this.prisma.moodLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { localDate: true, mood: true }, orderBy: { localDate: 'asc' } }),
      this.prisma.symptomLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { localDate: true, severity: true }, orderBy: { localDate: 'asc' } }),
      this.prisma.periodEntry.findMany({ where: { ownerUserId: user.id }, select: { startDate: true }, orderBy: { startDate: 'asc' } }),
      this.prisma.bBTLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { localDate: true, temperature: true, unit: true, disturbed: true }, orderBy: { localDate: 'asc' } }),
    ]);
    const byDay = <T>(rows: T[], key: (r: T) => Date, val: (r: T[]) => number | null) => {
      const g = new Map<string, T[]>();
      for (const r of rows) {
        const d = toLocalDate(key(r));
        g.set(d, [...(g.get(d) ?? []), r]);
      }
      return [...g.entries()].map(([date, rs]) => ({ date, value: val(rs), count: rs.length }));
    };
    return {
      from,
      to,
      sleep: { sampleSize: sleeps.length, points: byDay(sleeps, (s) => s.localDate, (rs) => Math.round(rs.reduce((a, s) => a + s.durationMinutes, 0) / rs.length) / 60) },
      mood: { sampleSize: moods.length, points: byDay(moods, (m) => m.localDate, (rs) => +(rs.reduce((a, m) => a + m.mood, 0) / rs.length).toFixed(2)) },
      symptoms: { sampleSize: symptoms.length, points: byDay(symptoms, (s) => s.localDate, (rs) => rs.length) },
      cycleLengths: {
        sampleSize: Math.max(0, cycles.length - 1),
        points: cycles.slice(1).map((c, i) => ({ date: toLocalDate(cycles[i].startDate), value: diffDays(toLocalDate(cycles[i].startDate), toLocalDate(c.startDate)), count: 1 })),
      },
      bbt: { sampleSize: bbt.length, points: bbt.map((b) => ({ date: toLocalDate(b.localDate), value: b.temperature.toNumber(), unit: b.unit, disturbed: b.disturbed, count: 1 })) },
    };
  }
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { InsightDto } from 'shecare-shared';
import { TrendChart, type Point } from '@/components/charts/trend-chart';
import { Badge, Card, Chip } from '@/components/ui/primitives';
import { EmptyState, PageHeader, QueryView } from '@/components/ui/states';
import { api } from '@/lib/api';
import { formatLocalDate } from '@/lib/utils';

interface Trends { from: string; to: string; sleep: { sampleSize: number; points: Point[] }; mood: { sampleSize: number; points: Point[] }; symptoms: { sampleSize: number; points: Point[] }; cycleLengths: { sampleSize: number; points: Point[] }; bbt: { sampleSize: number; points: Point[] } }

export default function InsightsPage() {
  const [days, setDays] = useState(90);
  const insights = useQuery({ queryKey: ['insights'], queryFn: () => api.get<InsightDto[]>('/insights') });
  const trends = useQuery({ queryKey: ['insights', 'trends', days], queryFn: () => api.get<Trends>('/insights/trends', { query: { days } }) });
  return (
    <>
      <PageHeader title="Insights" description="Descriptions of what you recorded — with sample size, date range and caveats. Never a diagnosis, never cause and effect." />
      <QueryView query={insights} empty={(d) => (d.length ? null : <EmptyState title="No insights yet" body="Add a few entries and come back." />)}>
        {(d) => (
          <div className="grid gap-4 md:grid-cols-2">
            {d.map((i) => (
              <Card key={i.id}>
                <div className="flex items-start justify-between gap-2"><h2 className="font-sans text-lg font-semibold">{i.title}</h2>{i.premium && <Badge tone="lavender">Premium</Badge>}</div>
                <p className="mt-2 text-[15px] leading-relaxed">{i.body}</p>
                <p className="mt-3 text-xs text-muted">Sample: {i.sampleSize}{i.from ? ` · ${formatLocalDate(i.from)} – ${formatLocalDate(i.to)}` : ''} · {i.evidence.length} linked records</p>
                <ul className="mt-2 list-disc ps-5 text-xs text-muted">{i.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
              </Card>
            ))}
          </div>
        )}
      </QueryView>
      <div className="mt-10 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Trends</h2>
        <div className="flex gap-2" role="group" aria-label="Time range">{[30, 90, 180, 365].map((d) => <Chip key={d} selected={days === d} onClick={() => setDays(d)}>{d === 365 ? '1 year' : `${d} days`}</Chip>)}</div>
      </div>
      <QueryView query={trends}>
        {(t) => (
          <div className="grid gap-4 lg:grid-cols-2">
            <TrendChart title="Cycle length" unit="days" kind="bar" points={t.cycleLengths.points} sampleSize={t.cycleLengths.sampleSize} from={t.cycleLengths.points[0]?.date ?? t.from} to={t.to} caveat="From confirmed periods only (all history). Missing entries make cycles look longer." />
            <TrendChart title="Sleep" unit="h" points={t.sleep.points} sampleSize={t.sleep.sampleSize} from={t.from} to={t.to} caveat="Nights without an entry are gaps, not zero." yDomain={[0, 'auto']} />
            <TrendChart title="Mood (1–5)" unit="/5" points={t.mood.points} sampleSize={t.mood.sampleSize} from={t.from} to={t.to} caveat="Daily average of your mood entries." yDomain={[1, 5]} />
            <TrendChart title="Symptom entries per day" unit="entries" kind="bar" points={t.symptoms.points} sampleSize={t.symptoms.sampleSize} from={t.from} to={t.to} caveat="Counts what you logged, not every time a symptom happened." />
            {t.bbt.sampleSize > 0 && <TrendChart title="Basal body temperature" unit={t.bbt.points[0] && 'unit' in t.bbt.points[0] ? `°${(t.bbt.points[0] as Point & { unit: string }).unit}` : '°'} points={t.bbt.points} sampleSize={t.bbt.sampleSize} from={t.from} to={t.to} caveat="Readings marked “possibly disturbed” are shown in the table. BBT is not contraception." />}
          </div>
        )}
      </QueryView>
    </>
  );
}

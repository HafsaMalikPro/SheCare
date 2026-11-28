'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info, RefreshCw, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import type { PredictionDto, PredictionExplanation } from 'shecare-shared';
import { useInvalidateRecords } from '@/components/layout/quick-log';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, RecordStatusBadge } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, formatLocalDate } from '@/lib/utils';

export function usePrediction() {
  return useQuery({ queryKey: ['prediction'], queryFn: () => api.get<PredictionDto>('/predictions/period') });
}

/** Explanation (§13.4): range, confidence, inputs used, missing data, method version, last calculated, disclaimer. */
export function ExplanationDialog({ id, open, onOpenChange }: { id: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ['prediction-explanation', id], queryFn: () => api.get<PredictionExplanation>(`/predictions/${id}/explanation`), enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="How this estimate was calculated" wide>
      {q.isPending ? <LoadingState rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="space-y-5 text-[15px]">
          <p className="leading-relaxed">{q.data.summary}</p>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ['Cycles used', q.data.statistics.count],
              ['Median', q.data.statistics.medianDays ? `${q.data.statistics.medianDays} days` : '—'],
              ['Range', q.data.statistics.minDays ? `${q.data.statistics.minDays}–${q.data.statistics.maxDays} days` : '—'],
              ['Data', q.data.sufficiency],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-xl bg-sand/70 p-3"><dt className="text-muted">{k}</dt><dd className="mt-0.5 font-semibold capitalize">{v}</dd></div>
            ))}
          </dl>
          {q.data.cyclesUsed.length > 0 && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-semibold">Confirmed cycles used</h3>
              <table className="w-full text-sm">
                <caption className="sr-only">Cycles used in this estimate</caption>
                <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Started</th><th className="py-1 font-medium">Next period</th><th className="py-1 text-right font-medium">Length</th></tr></thead>
                <tbody>{q.data.cyclesUsed.map((c) => <tr key={c.startDate} className="border-t border-line/70"><td className="py-1.5">{formatLocalDate(c.startDate)}</td><td>{formatLocalDate(c.nextStartDate)}</td><td className="text-right">{c.lengthDays} days</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {q.data.cyclesExcluded.length > 0 && (
            <div><h3 className="mb-1 font-sans text-sm font-semibold">Left out</h3><ul className="list-disc ps-5 text-sm text-muted">{q.data.cyclesExcluded.map((c) => <li key={c.startDate}>{formatLocalDate(c.startDate)} ({c.lengthDays} days): {c.reason}</li>)}</ul></div>
          )}
          {q.data.missingData.length > 0 && <div><h3 className="mb-1 font-sans text-sm font-semibold">What’s missing</h3><ul className="list-disc ps-5 text-sm text-muted">{q.data.missingData.map((m) => <li key={m}>{m}</li>)}</ul></div>}
          <div><h3 className="mb-1 font-sans text-sm font-semibold">Caveats</h3><ul className="list-disc ps-5 text-sm text-muted">{q.data.caveats.map((c) => <li key={c}>{c}</li>)}</ul></div>
          <p className="text-xs text-muted">Method {q.data.methodVersion} · calculated {formatInstant(q.data.calculatedAt)}. {q.data.settingsUsed.typicalCycleLength ? `Your typical cycle setting: ${q.data.settingsUsed.typicalCycleLength} days.` : ''}</p>
          <p className="rounded-xl border border-amber-300 bg-amber-300/15 p-3 text-sm text-amber-800">{q.data.disclaimer}</p>
        </div>
      )}
    </Dialog>
  );
}

export function PredictionCard({ compact, today }: { compact?: boolean; today: string }) {
  const q = usePrediction();
  const [explain, setExplain] = useState(false);
  const qc = useQueryClient();
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const recalc = useMutation({ mutationFn: () => api.post<PredictionDto>('/predictions/recalculate'), onSuccess: (d) => qc.setQueryData(['prediction'], d), onError: (e) => toast.error(errorMessage(e)) });
  const started = useMutation({
    mutationFn: () => api.post('/period-entries', { startDate: today, source: 'from_estimate_prompt' }, { idempotencyKey: idemKey }),
    onSuccess: async () => { renewIdemKey(); toast.success('Recorded. Your period start is now a confirmed entry.'); await invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (q.isPending) return <Card><LoadingState rows={1} /></Card>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} compact />;
  const p = q.data;
  if (p.status === 'paused') {
    // The member is tracking a pregnancy she recorded herself: no window, no estimate styling.
    return (
      <Card>
        <p className="font-display text-xl font-semibold">Estimates are paused</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{p.reason}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/my/pregnancy" className="inline-flex h-9 items-center px-2 text-sm font-medium text-sage-700 underline underline-offset-4">Pregnancy records</Link>
        </div>
      </Card>
    );
  }
  if (p.status === 'off') {
    // The user switched estimates off: no window, no confidence, no estimate styling. Logging still works.
    return (
      <Card>
        <p className="font-display text-xl font-semibold">Estimates are off</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{p.reason}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/settings?tab=profile" className="inline-flex h-9 items-center px-2 text-sm font-medium text-sage-700 underline underline-offset-4">Turn estimates on</Link>
          {!compact && <Button size="sm" onClick={() => started.mutate()} loading={started.isPending}>My period started today</Button>}
        </div>
      </Card>
    );
  }
  return (
    <Card className="relative overflow-hidden border-lavender-300">
      <div className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-lavender-300/60 blur-2xl" aria-hidden />
      <div className="relative">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <RecordStatusBadge status="estimated" />
          {p.confidence && <Badge tone="neutral">{p.confidence} confidence</Badge>}
        </div>
        {p.status === 'estimate' ? (
          <>
            <p className="text-sm text-muted">Next period, estimated window</p>
            <p className="mt-1 font-display text-2xl font-semibold">{formatLocalDate(p.rangeStart, { day: 'numeric', month: 'short' })} – {formatLocalDate(p.rangeEnd, { day: 'numeric', month: 'short' })}</p>
          </>
        ) : (
          <>
            <p className="font-display text-xl font-semibold">Not enough data for an estimate</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{p.reason}</p>
          </>
        )}
        {!compact && p.status === 'estimate' && <p className="mt-2 text-sm leading-relaxed text-muted">{p.reason}</p>}
        <p className="mt-3 text-xs text-muted">{p.calculatedAt ? `Last calculated ${formatInstant(p.calculatedAt)} · ${p.methodVersion}` : null}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {p.id && <Button size="sm" variant="outline" onClick={() => setExplain(true)}><Info className="h-4 w-4" /> Why this estimate?</Button>}
          {!compact && <Button size="sm" variant="ghost" onClick={() => recalc.mutate()} loading={recalc.isPending}><RefreshCw className="h-4 w-4" /> Recalculate</Button>}
          {compact ? (
            <Link href="/cycle" className="inline-flex h-9 items-center px-2 text-sm font-medium text-sage-700 underline underline-offset-4">Open calendar</Link>
          ) : (
            <Button size="sm" onClick={() => started.mutate()} loading={started.isPending}><Sparkles className="h-4 w-4" /> My period started today</Button>
          )}
        </div>
        {!compact && <p className="mt-3 text-xs text-muted">{p.disclaimer}</p>}
      </div>
      {p.id && <ExplanationDialog id={p.id} open={explain} onOpenChange={setExplain} />}
    </Card>
  );
}

'use client';

import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { History, Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { eachDay, FLOW_LEVELS, type AuditHistoryItem, type CycleDto, type PeriodEntryDto } from 'shecare-shared';
import { useInvalidateRecords } from '@/components/layout/quick-log';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, Field, Input, RecordStatusBadge, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { undoDelete } from '@/lib/undo-delete';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatInstant, formatLocalDate, pretty } from '@/lib/utils';

type Flow = (typeof FLOW_LEVELS)[number];

/** Create / edit a confirmed period with optional per-day flow. Backdating allowed; edits carry the version. */
export function PeriodForm({ entry, today, defaultStart, onDone }: { entry?: PeriodEntryDto; today: string; defaultStart?: string; onDone: () => void }) {
  const [start, setStart] = useState(entry?.startDate ?? defaultStart ?? today);
  const [end, setEnd] = useState(entry?.endDate ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [flows, setFlows] = useState<Record<string, Flow>>(() => Object.fromEntries((entry?.flows ?? []).map((f) => [f.localDate, f.flow])));
  const [error, setError] = useState<string | null>(null);
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const days = start && (end || start) >= start ? eachDay(start, end || (start <= today ? (start < today ? start : today) : start)).slice(0, 15) : [];
  const save = useMutation({
    mutationFn: () => {
      const body = { startDate: start, endDate: end || null, notes: notes || null, flows: Object.entries(flows).filter(([d]) => d >= start && d <= (end || start)).map(([localDate, flow]) => ({ localDate, flow })) };
      return entry ? api.patch<PeriodEntryDto>(`/period-entries/${entry.id}`, { ...body, version: entry.version }) : api.post<PeriodEntryDto>('/period-entries', body, { idempotencyKey: idemKey });
    },
    onSuccess: async () => {
      renewIdemKey();
      toast.success(entry ? 'Period updated. Estimates will recalculate.' : 'Period saved.');
      await invalidate();
      onDone();
    },
    onError: (e) => setError(e instanceof ApiError && e.code === 'VERSION_CONFLICT' ? 'This period was changed elsewhere. Close and reopen it to see the latest version.' : errorMessage(e)),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Started">{(p) => <Input {...p} type="date" required max={today} value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Ended" optional hint="Leave empty while ongoing">{(p) => <Input {...p} type="date" min={start} max={today} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
      {days.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Flow by day <span className="font-normal text-muted">(optional)</span></legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {days.map((d) => (
              <label key={d} className="flex items-center justify-between gap-3 rounded-xl bg-sand/60 px-3 py-2 text-sm">
                <span>{formatLocalDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <Select className="h-9 w-36" value={flows[d] ?? ''} onChange={(e) => setFlows((f) => { const n = { ...f }; if (e.target.value) n[d] = e.target.value as Flow; else delete n[d]; return n; })} aria-label={`Flow on ${d}`}>
                  <option value="">—</option>
                  {FLOW_LEVELS.map((l) => <option key={l} value={l}>{pretty(l)}</option>)}
                </Select>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label="Notes" optional>{(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      {error && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-300/15 p-3 text-sm text-amber-800">{error}</p>}
      <div className="flex justify-end"><Button type="submit" loading={save.isPending}>{entry ? 'Save changes' : 'Save period'}</Button></div>
    </form>
  );
}

function PeriodHistory({ id, open, onOpenChange }: { id: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ['history', 'period', id], queryFn: () => api.get<AuditHistoryItem[]>(`/period-entries/${id}/history`), enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Correction history">
      {q.isPending ? <LoadingState rows={2} /> : q.isError ? <ErrorState error={q.error} /> : (
        <ol className="space-y-2">{q.data.map((h) => <li key={h.id} className="rounded-xl border border-line bg-white p-3 text-sm"><span className="font-medium">{pretty(h.action.split('.')[1])}</span><span className="block text-muted">{formatInstant(h.createdAt)}{h.changedFields.length ? ` · ${h.changedFields.map(pretty).join(', ')}` : ''}</span></li>)}</ol>
      )}
    </Dialog>
  );
}

export function PeriodList({ today }: { today: string }) {
  const q = useInfiniteQuery({
    queryKey: ['period-entries'],
    queryFn: ({ pageParam }) => api.page<PeriodEntryDto>('/period-entries', { query: { limit: 20, cursor: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta.nextCursor ?? undefined,
  });
  const cycles = useQuery({ queryKey: ['cycles'], queryFn: () => api.get<CycleDto[]>('/cycles') });
  const lengthById = useMemo(() => new Map((cycles.data ?? []).map((c) => [c.periodEntryId, c.lengthDays])), [cycles.data]);
  const [editing, setEditing] = useState<PeriodEntryDto | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const invalidate = useInvalidateRecords();
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/period-entries/${id}`),
    onSuccess: async (_r, id) => {
      setDeleting(null);
      toast.success('Deleted. Estimates will recalculate.', { action: { label: 'Undo', onClick: () => void undoDelete(id).then(async (ok) => { if (ok) { toast.success('Period restored'); await invalidate(); } else toast.error('This period can no longer be restored.'); }).catch((e) => toast.error(errorMessage(e))) } });
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-muted">Add, backdate, correct or delete any period. Only these confirmed entries are used for estimates.</p>
        <Button onClick={() => setAdding(true)}>Add a period</Button>
      </div>
      {q.isPending ? <LoadingState /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <EmptyState title="No periods recorded" body="Add your most recent period — or past ones from memory or another app. You can import a CSV in Settings." action={<Button onClick={() => setAdding(true)}>Add a period</Button>} />
      ) : (
        <ul className="space-y-2.5">
          {rows.map((e) => (
            <li key={e.id}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{formatLocalDate(e.startDate)}{e.endDate && e.endDate !== e.startDate ? ` – ${formatLocalDate(e.endDate)}` : ''}</p>
                    <RecordStatusBadge status="confirmed" />
                    {e.source === 'import' && <Badge>Imported</Badge>}
                    {e.version > 1 && <Badge>Edited</Badge>}
                    {!e.endDate && <Badge tone="blush">No end date</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">{lengthById.get(e.id) ? `Cycle ${lengthById.get(e.id)} days` : 'Current cycle'}{e.flows.length ? ` · flow recorded on ${e.flows.length} day${e.flows.length > 1 ? 's' : ''}` : ''}</p>
                  {e.notes && <p className="mt-1 text-sm">{e.notes}</p>}
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label="Edit period" onClick={() => setEditing(e)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Correction history" onClick={() => setHistory(e.id)}><History className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Delete period" onClick={() => setDeleting(e.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && <div className="text-center"><Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Load older periods</Button></div>}
      <Dialog open={adding} onOpenChange={setAdding} title="Add a period" description="Backdating is fine. Estimates recalculate from your confirmed entries.">{adding && <PeriodForm today={today} onDone={() => setAdding(false)} />}</Dialog>
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} title="Edit period">{editing && <PeriodForm entry={editing} today={today} onDone={() => setEditing(null)} />}</Dialog>
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this period?" body="It will be removed from your calendar, timeline and reports, and estimates will recalculate. The deletion is kept in your audit history." confirmLabel="Delete" danger loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting)} />
      {history && <PeriodHistory id={history} open onOpenChange={(o) => !o && setHistory(null)} />}
    </div>
  );
}

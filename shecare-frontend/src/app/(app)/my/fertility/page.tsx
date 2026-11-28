'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { TrendChart } from '@/components/charts/trend-chart';
import { ModuleGate } from '@/components/layout/app-shell';
import { Button, Card, CardTitle, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { Notice, PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';

function Journey() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fertility-profile'], queryFn: () => api.get<{ status: string; startedOn: string | null; notes: string | null } | null>('/fertility/profile') });
  const [v, setV] = useSyncedState(q.data, (d) => (d ? { status: d.status, startedOn: d.startedOn ?? '', notes: d.notes ?? '' } : { status: 'active', startedOn: '', notes: '' }));
  const save = useMutation({ mutationFn: () => api.put('/fertility/profile', { status: v.status, startedOn: v.startedOn || null, notes: v.notes || null }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['fertility-profile'] }); toast.success('Saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card className="max-w-2xl">
      <CardTitle>Your trying-to-conceive journey</CardTitle>
      <p className="mb-4 text-sm text-muted">Created only if you choose. Pause or end it any time — your records stay.</p>
      <div className="space-y-4">
        <Field label="Status">{(p) => <Select {...p} value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}><option value="active">Active</option><option value="paused">Paused</option><option value="ended">Ended</option></Select>}</Field>
        <Field label="Started" optional>{(p) => <Input {...p} type="date" value={v.startedOn} onChange={(e) => setV({ ...v, startedOn: e.target.value })} />}</Field>
        <Field label="Notes" optional>{(p) => <Textarea {...p} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />}</Field>
        <Button onClick={() => save.mutate()} loading={save.isPending}>{q.data ? 'Save' : 'Start journey'}</Button>
      </div>
    </Card>
  );
}

function BbtChart() {
  const q = useInfiniteQuery({ queryKey: ['records', '/fertility/bbt', 'chart'], queryFn: () => api.page<{ localDate: string; temperature: number; unit: string; disturbed: boolean }>('/fertility/bbt', { query: { limit: 100 } }), initialPageParam: undefined as string | undefined, getNextPageParam: () => undefined });
  const rows = (q.data?.pages[0]?.data ?? []).slice().reverse();
  if (rows.length < 2) return null;
  return <div className="mb-5"><TrendChart title="Basal body temperature" unit={`°${rows[0].unit}`} points={rows.map((r) => ({ date: r.localDate, value: r.temperature, disturbed: r.disturbed }))} sampleSize={rows.length} from={rows[0].localDate} to={rows.at(-1)!.localDate} caveat="A sustained rise can suggest ovulation has already happened; it cannot predict it, and readings can be disturbed. Not contraception." /></div>;
}

export default function FertilityPage() {
  return (
    <ModuleGate module="fertility" label="Fertility signals">
      <PageHeader title="Fertility" description="Optional signals, each timestamped and editable, shown with what they can and can’t tell you." />
      <div className="mb-5"><Notice tone="caution">SheCare is not contraception and not a fertility method. It never guarantees conception or tells you which days are “safe”.</Notice></div>
      <Tabs urlParam="tab" tabs={[
        { value: 'bbt', label: 'Temperature', content: <><BbtChart /><RecordWorkspace cfg={RECORDS.bbt} /></> },
        { value: 'lh', label: 'LH tests', content: <RecordWorkspace cfg={RECORDS.lh} intro="An LH test detects a hormone surge that often comes before ovulation. A positive result is not a guarantee." /> },
        { value: 'cm', label: 'Cervical mucus', content: <RecordWorkspace cfg={RECORDS.cm} /> },
        { value: 'notes', label: 'Notes', content: <RecordWorkspace cfg={RECORDS.fertilityLog} /> },
        { value: 'journey', label: 'Journey', content: <Journey /> },
      ]} />
    </ModuleGate>
  );
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { use, useState } from 'react';
import { toast } from 'sonner';
import { ModuleGate } from '@/components/layout/app-shell';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, CardTitle, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { ErrorState, LoadingState, PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { DELIVERY_TYPES, pregnancyAppointments, pregnancyEvents } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';
import { formatLocalDate, pretty } from '@/lib/utils';
import type { PregnancyDto } from '@/features/pregnancy/types';

function BirthRecord({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['birth', id], queryFn: () => api.get<{ localDate: string | null; deliveryType: string | null; notes: string | null } | null>(`/pregnancies/${id}/birth-record`) });
  const [v, setV] = useSyncedState(q.data, (d) => (d ? { localDate: d.localDate ?? '', deliveryType: d.deliveryType ?? '', notes: d.notes ?? '' } : { localDate: '', deliveryType: '', notes: '' }));
  const save = useMutation({ mutationFn: () => api.put(`/pregnancies/${id}/birth-record`, { localDate: v.localDate || null, deliveryType: v.deliveryType || null, notes: v.notes || null }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['birth', id] }); toast.success('Saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card className="max-w-2xl">
      <CardTitle>Birth record</CardTitle>
      <p className="mb-4 text-sm text-muted">Only if and when you want to add it. Notes are encrypted.</p>
      <div className="space-y-4">
        <Field label="Date" optional>{(p) => <Input {...p} type="date" value={v.localDate} onChange={(e) => setV({ ...v, localDate: e.target.value })} />}</Field>
        <Field label="Type of delivery" optional>{(p) => <Select {...p} value={v.deliveryType} onChange={(e) => setV({ ...v, deliveryType: e.target.value })}><option value="">—</option>{DELIVERY_TYPES.map((d) => <option key={d} value={d}>{pretty(d)}</option>)}</Select>}</Field>
        <Field label="Notes" optional>{(p) => <Textarea {...p} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />}</Field>
        <Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>
      </div>
    </Card>
  );
}

export default function PregnancyDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pregnancy', id], queryFn: () => api.get<PregnancyDto>(`/pregnancies/${id}`) });
  const [ending, setEnding] = useState(false);
  const [endedOn, setEndedOn] = useState('');
  const update = useMutation({ mutationFn: (body: Record<string, unknown>) => api.patch(`/pregnancies/${id}`, { ...body, version: q.data!.version }), onSuccess: () => { setEnding(false); qc.invalidateQueries({ queryKey: ['pregnancy', id] }); qc.invalidateQueries({ queryKey: ['pregnancies'] }); toast.success('Saved. All records are kept.'); }, onError: (e) => toast.error(errorMessage(e)) });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;
  return (
    <ModuleGate module="pregnancy" label="Pregnancy">
      <Link href="/my/pregnancy" className="text-sm text-sage-700 underline underline-offset-4">← All pregnancy records</Link>
      <div className="mt-3"><PageHeader title={p.label ?? 'Pregnancy'} description={<>{p.startedOn ? `From ${formatLocalDate(p.startedOn)}` : 'Start date not set'}{p.endedOn ? ` to ${formatLocalDate(p.endedOn)}` : ''}{p.estimatedDueDate ? ` · estimated due ${formatLocalDate(p.estimatedDueDate)}` : ''} <Badge tone={p.status === 'active' ? 'sage' : 'neutral'}>{pretty(p.status)}</Badge></>} actions={p.status === 'active' ? <Button variant="outline" onClick={() => setEnding(true)}>Close this record</Button> : <Button variant="ghost" onClick={() => update.mutate({ status: 'active', endedOn: null })}>Reopen</Button>} /></div>
      <Tabs urlParam="tab" tabs={[
        { value: 'events', label: 'Events', content: <RecordWorkspace cfg={pregnancyEvents(id)} /> },
        { value: 'appts', label: 'Appointments', content: <RecordWorkspace cfg={pregnancyAppointments(id)} /> },
        { value: 'birth', label: 'Birth record', content: <BirthRecord id={id} /> },
      ]} />
      <Dialog open={ending} onOpenChange={setEnding} title="Close this pregnancy record" description="Closing records an end date. Nothing is deleted, and you choose what, if anything, to note about why." footer={<Button onClick={() => update.mutate({ status: 'ended', endedOn: endedOn || null })} loading={update.isPending}>Close record</Button>}>
        <Field label="End date" optional hint="Defaults to today">{(f) => <Input {...f} type="date" value={endedOn} onChange={(e) => setEndedOn(e.target.value)} />}</Field>
      </Dialog>
    </ModuleGate>
  );
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { MENOPAUSE_STAGES } from 'shecare-shared';
import { ModuleGate } from '@/components/layout/app-shell';
import { Button, buttonStyles, Card, CardTitle, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';
import { pretty } from '@/lib/utils';

function Profile() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['menopause-profile'], queryFn: () => api.get<{ stage: string; lastPeriodDate: string | null; notes: string | null } | null>('/menopause/profile') });
  const [v, setV] = useSyncedState(q.data, (d) => (d ? { stage: d.stage, lastPeriodDate: d.lastPeriodDate ?? '', notes: d.notes ?? '' } : { stage: 'unsure', lastPeriodDate: '', notes: '' }));
  const save = useMutation({ mutationFn: () => api.patch('/menopause/profile', { stage: v.stage, lastPeriodDate: v.lastPeriodDate || null, notes: v.notes || null }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['menopause-profile'] }); toast.success('Saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card className="max-w-2xl">
      <CardTitle>Your stage, as you describe it</CardTitle>
      <div className="space-y-4">
        <Field label="Stage">{(p) => <Select {...p} value={v.stage} onChange={(e) => setV({ ...v, stage: e.target.value })}>{MENOPAUSE_STAGES.map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</Select>}</Field>
        <Field label="Last period" optional>{(p) => <Input {...p} type="date" value={v.lastPeriodDate} onChange={(e) => setV({ ...v, lastPeriodDate: e.target.value })} />}</Field>
        <Field label="Notes" optional>{(p) => <Textarea {...p} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />}</Field>
        <Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>
      </div>
    </Card>
  );
}

export default function MenopausePage() {
  return (
    <ModuleGate module="menopause" label="Perimenopause & menopause">
      <PageHeader title="Perimenopause & menopause" description="Log several episodes a day, note possible triggers and keep a treatment timeline. No menstrual cycle needed." actions={<Link href="/reports" className={buttonStyles({ variant: 'outline' })}>Trend report for my clinician</Link>} />
      <Tabs urlParam="tab" tabs={[
        { value: 'episodes', label: 'Symptom episodes', content: <RecordWorkspace cfg={RECORDS.menoEpisode} addLabel="Log an episode" /> },
        { value: 'triggers', label: 'Possible triggers', content: <RecordWorkspace cfg={RECORDS.trigger} intro="Noting what was happening around an episode can help you and your clinician spot patterns. It doesn’t prove a cause." /> },
        { value: 'treatments', label: 'Treatments', content: <RecordWorkspace cfg={RECORDS.treatment} intro="A timeline of what you’ve tried. SheCare never recommends treatment changes." /> },
        { value: 'sleep', label: 'Sleep', content: <RecordWorkspace cfg={RECORDS.sleep} /> },
        { value: 'profile', label: 'Stage', content: <Profile /> },
      ]} />
    </ModuleGate>
  );
}

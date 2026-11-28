'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ModuleGate } from '@/components/layout/app-shell';
import { Button, Card, CardTitle, Field, Input, Textarea } from '@/components/ui/primitives';
import { PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';

function Preferences() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['nutrition-pref'], queryFn: () => api.get<{ dietaryPattern: string | null; allergies: string[]; notes: string | null } | null>('/wellness/nutrition-preferences') });
  const [v, setV] = useSyncedState(q.data, (d) => (d ? { dietaryPattern: d.dietaryPattern ?? '', allergies: d.allergies.join(', '), notes: d.notes ?? '' } : { dietaryPattern: '', allergies: '', notes: '' }));
  const save = useMutation({ mutationFn: () => api.put('/wellness/nutrition-preferences', { dietaryPattern: v.dietaryPattern || null, allergies: v.allergies.split(',').map((s) => s.trim()).filter(Boolean), notes: v.notes || null }), onSuccess: () => { toast.success('Saved'); qc.invalidateQueries({ queryKey: ['nutrition-pref'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card className="max-w-2xl">
      <CardTitle>Nutrition preferences</CardTitle>
      <div className="space-y-4">
        <Field label="Dietary pattern" optional>{(p) => <Input {...p} value={v.dietaryPattern} onChange={(e) => setV({ ...v, dietaryPattern: e.target.value })} placeholder="e.g. vegetarian" />}</Field>
        <Field label="Allergies or intolerances" optional hint="Separate with commas">{(p) => <Input {...p} value={v.allergies} onChange={(e) => setV({ ...v, allergies: e.target.value })} />}</Field>
        <Field label="Notes" optional>{(p) => <Textarea {...p} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />}</Field>
        <Button onClick={() => save.mutate()} loading={save.isPending}>Save preferences</Button>
      </div>
    </Card>
  );
}

export default function Page() {
  return (
    <ModuleGate module="wellness" label="Hydration, exercise & nutrition">
      <PageHeader title="Hydration, activity & meals" description="Simple, optional logs. SheCare doesn’t score your food or set targets." />
      <Tabs urlParam="tab" tabs={[
        { value: 'hydration', label: 'Hydration', content: <RecordWorkspace cfg={RECORDS.hydration} addLabel="Add water" /> },
        { value: 'exercise', label: 'Activity', content: <RecordWorkspace cfg={RECORDS.exercise} /> },
        { value: 'nutrition', label: 'Meals', content: <RecordWorkspace cfg={RECORDS.nutrition} /> },
        { value: 'prefs', label: 'Preferences', content: <Preferences /> },
      ]} />
    </ModuleGate>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { CycleDto } from 'shecare-shared';
import { TrendChart } from '@/components/charts/trend-chart';
import { ModuleGate } from '@/components/layout/app-shell';
import { buttonStyles, Card, CardTitle } from '@/components/ui/primitives';
import { Notice, PageHeader, QueryView } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { api } from '@/lib/api';

function Variability() {
  const q = useQuery({ queryKey: ['cycles'], queryFn: () => api.get<CycleDto[]>('/cycles') });
  return (
    <QueryView query={q}>
      {(cycles) => {
        const done = cycles.filter((c) => c.lengthDays !== null).reverse();
        const lengths = done.map((c) => c.lengthDays!);
        return (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <TrendChart title="Cycle length over time" unit="days" kind="bar" points={done.map((c) => ({ date: c.startDate, value: c.lengthDays }))} sampleSize={done.length} from={done[0]?.startDate ?? '2026-01-01'} to={done.at(-1)?.startDate ?? '2026-01-01'} caveat="From your confirmed periods. Long gaps can mean an entry is missing." />
            <Card>
              <CardTitle>Your observed range</CardTitle>
              {lengths.length < 2 ? <p className="text-sm text-muted">Record at least three periods to see how much your cycles vary.</p> : (
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {[['Shortest', Math.min(...lengths)], ['Longest', Math.max(...lengths)], ['Spread', Math.max(...lengths) - Math.min(...lengths)], ['Cycles', lengths.length]].map(([k, v]) => <div key={String(k)} className="rounded-xl bg-sand/60 p-3"><dt className="text-muted">{k}</dt><dd className="text-xl font-semibold">{v}{k !== 'Cycles' ? ' d' : ''}</dd></div>)}
                </dl>
              )}
              <Link href="/cycle" className={buttonStyles({ variant: 'outline', size: 'sm', className: 'mt-4' })}>Manage periods</Link>
            </Card>
          </div>
        );
      }}
    </QueryView>
  );
}

export default function PcosPage() {
  return (
    <ModuleGate module="pcos" label="PCOS & irregular cycles">
      <PageHeader title="PCOS & irregular cycles" description="A flexible record for variable cycles, symptom clusters and lifestyle notes — ready to take to an appointment." />
      <div className="mb-5"><Notice>SheCare never diagnoses PCOS or any condition. Anything under “Reported conditions” is what you choose to record.</Notice></div>
      <Tabs urlParam="tab" tabs={[
        { value: 'variability', label: 'Cycle variability', content: <Variability /> },
        { value: 'journal', label: 'Journal', content: <RecordWorkspace cfg={RECORDS.pcosJournal} /> },
        { value: 'conditions', label: 'Reported conditions', content: <RecordWorkspace cfg={RECORDS.condition} addLabel="Add a condition you report" /> },
        { value: 'metrics', label: 'Measurements', content: <RecordWorkspace cfg={RECORDS.metric} /> },
      ]} />
    </ModuleGate>
  );
}

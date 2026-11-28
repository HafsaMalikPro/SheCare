'use client';

import { useState } from 'react';
import type { CalendarItem } from 'shecare-shared';
import { ModuleGate } from '@/components/layout/app-shell';
import { SymptomQuickLog } from '@/components/layout/quick-log';
import { Dialog } from '@/components/ui/dialog';
import { Button, Card, RecordStatusBadge } from '@/components/ui/primitives';
import { PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { CycleCalendar } from '@/features/cycle/cycle-calendar';
import { PeriodForm, PeriodList } from '@/features/cycle/periods';
import { PredictionCard } from '@/features/cycle/prediction-card';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';
import { useMe } from '@/hooks/use-me';
import { formatLocalDate, todayLocal } from '@/lib/utils';

export default function CyclePage() {
  const me = useMe();
  const today = todayLocal(me.data?.profile.timezone ?? 'UTC');
  const [day, setDay] = useState<{ date: string; items: CalendarItem[] } | null>(null);
  const [mode, setMode] = useState<'menu' | 'period' | 'symptoms'>('menu');
  const close = () => { setDay(null); setMode('menu'); };
  return (
    <ModuleGate module="cycle" label="Cycle calendar">
      <PageHeader title="Cycle" description="Your confirmed periods and, separately, SheCare’s estimate. Tap a day to add or review entries." />
      <Tabs urlParam="tab" tabs={[
        { value: 'calendar', label: 'Calendar', content: (
          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <Card><CycleCalendar today={today} onSelectDay={(date, items) => setDay({ date, items })} /></Card>
            <PredictionCard today={today} />
          </div>
        ) },
        { value: 'periods', label: 'Period history', content: <PeriodList today={today} /> },
        { value: 'spotting', label: 'Spotting', content: <RecordWorkspace cfg={RECORDS.spotting} intro="Spotting is recorded separately from your periods and is not used for estimates." /> },
      ]} />
      <Dialog open={Boolean(day)} onOpenChange={(o) => !o && close()} title={day ? formatLocalDate(day.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''} wide={mode === 'symptoms'}>
        {day && mode === 'menu' && (
          <div className="space-y-4">
            {day.items.length === 0 && <p className="text-sm text-muted">Nothing recorded on this day.</p>}
            {day.items.map((i, idx) => (
              <div key={idx} className="flex items-center justify-between rounded-xl bg-sand/60 p-3 text-sm">
                <span>{i.kind === 'confirmed_period' ? `Period${i.flow ? ` · ${i.flow.replace('_', ' ')} flow` : ''}` : i.kind === 'spotting' ? 'Spotting' : 'Estimated period window'}</span>
                <RecordStatusBadge status={i.status} />
              </div>
            ))}
            {day.items.some((i) => i.kind === 'estimated_period') && <p className="text-xs text-muted">Estimated days are never saved as records. If your period started, add it — that creates a confirmed entry.</p>}
            {day.date <= today ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {!day.items.some((i) => i.kind === 'confirmed_period') && <Button onClick={() => setMode('period')}>Add a period starting this day</Button>}
                {me.data?.modules.symptoms && <Button variant="outline" onClick={() => setMode('symptoms')}>Log symptoms for this day</Button>}
              </div>
            ) : <p className="text-sm text-muted">You can add records for this day when it arrives.</p>}
          </div>
        )}
        {day && mode === 'period' && <PeriodForm today={today} defaultStart={day.date} onDone={close} />}
        {day && mode === 'symptoms' && <SymptomQuickLog tz={me.data?.profile.timezone ?? 'UTC'} defaultDate={day.date} onDone={close} />}
      </Dialog>
    </ModuleGate>
  );
}

'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { Notice, PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function Page() {
  return (
    <ModuleGate module="medications" label="Medications">
      <PageHeader title="Medications" description="What you take and when you took it. For organisation only." />
      <div className="mb-5"><Notice>SheCare never recommends starting, stopping or changing a medication or dose. Please speak to your prescriber or pharmacist about any change.</Notice></div>
      <Tabs urlParam="tab" tabs={[
        { value: 'meds', label: 'Medications', content: <RecordWorkspace cfg={RECORDS.medication} /> },
        { value: 'doses', label: 'Dose log', content: <RecordWorkspace cfg={RECORDS.medicationLog} addLabel="Log a dose" /> },
      ]} />
    </ModuleGate>
  );
}

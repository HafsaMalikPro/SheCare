'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function Page() {
  return (
    <ModuleGate module="appointments" label="Appointments">
      <PageHeader title="Appointments" description="Keep upcoming and past appointments with the questions you want to ask. Create a report from Reports to bring along." />
      <Tabs urlParam="tab" tabs={[
        { value: 'appts', label: 'Appointments', content: <RecordWorkspace cfg={RECORDS.appointment} /> },
        { value: 'clinicians', label: 'Clinicians', content: <RecordWorkspace cfg={RECORDS.clinician} /> },
      ]} />
    </ModuleGate>
  );
}

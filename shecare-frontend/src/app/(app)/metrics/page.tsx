'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/ui/states';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function Page() {
  return (
    <ModuleGate module="metrics" label="Health measurements">
      <PageHeader title="Health measurements" description="Blood pressure, heart rate and weight, with explicit units. SheCare records values; it does not interpret them." />
      <RecordWorkspace cfg={RECORDS.metric} />
    </ModuleGate>
  );
}

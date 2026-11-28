'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/ui/states';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function Page() {
  return (
    <ModuleGate module="sleep" label="Sleep">
      <PageHeader title="Sleep" description="Duration, quality and wake-ups. Trends appear in Insights with their sample size." />
      <RecordWorkspace cfg={RECORDS.sleep} />
    </ModuleGate>
  );
}

'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/ui/states';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function Page() {
  return (
    <ModuleGate module="mood" label="Mood">
      <PageHeader title="Mood" description="Notice how you’ve been feeling over time. Several entries a day are fine, and skipping days is fine too." />
      <RecordWorkspace cfg={RECORDS.mood} />
    </ModuleGate>
  );
}

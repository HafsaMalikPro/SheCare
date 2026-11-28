'use client';

import { ModuleGate } from '@/components/layout/app-shell';
import { Notice, PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { RECORDS } from '@/features/records/configs';
import { RecordWorkspace } from '@/features/records/record-workspace';

export default function PostpartumPage() {
  return (
    <ModuleGate module="postpartum" label="Postpartum">
      <PageHeader title="Postpartum" description="A recovery record centred on you, plus feeding and pumping if helpful. Skip days whenever you need to." />
      <div className="mb-5"><Notice>If you’re finding things hard — physically or emotionally — please talk to your midwife, GP or a local support line. You don’t have to wait for an appointment.</Notice></div>
      <Tabs urlParam="tab" tabs={[
        { value: 'recovery', label: 'Recovery', content: <RecordWorkspace cfg={RECORDS.postpartum} addLabel="Add a check-in" /> },
        { value: 'feeding', label: 'Feeding', content: <RecordWorkspace cfg={RECORDS.feeding} /> },
        { value: 'pumping', label: 'Pumping', content: <RecordWorkspace cfg={RECORDS.pumping} /> },
        { value: 'mood', label: 'Mood', content: <RecordWorkspace cfg={RECORDS.mood} /> },
        { value: 'sleep', label: 'Sleep', content: <RecordWorkspace cfg={RECORDS.sleep} /> },
      ]} />
    </ModuleGate>
  );
}

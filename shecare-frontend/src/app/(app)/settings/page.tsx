'use client';

import { Suspense } from 'react';
import { PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { ImportSection } from '@/features/account/import-section';
import { Sessions } from '@/features/account/sessions';
import { ModulesSection, NotificationsSection, ProfileSection, SecuritySection, SubscriptionSection, SupportSection } from '@/features/account/settings-sections';
import { useMe } from '@/hooks/use-me';

function SettingsInner() {
  const me = useMe();
  if (!me.data) return null;
  return (
    <>
      <PageHeader title="Settings" description="Profile, units, modules, notifications and account security." />
      <Tabs urlParam="tab" tabs={[
        { value: 'profile', label: 'Profile & units', content: <ProfileSection me={me.data} /> },
        { value: 'modules', label: 'Modules & life stages', content: <ModulesSection me={me.data} /> },
        { value: 'notifications', label: 'Notifications', content: <NotificationsSection /> },
        { value: 'account', label: 'Email & password', content: <SecuritySection me={me.data} /> },
        { value: 'devices', label: 'Devices', content: <Sessions /> },
        { value: 'import', label: 'Import', content: <ImportSection /> },
        { value: 'subscription', label: 'Subscription', content: <SubscriptionSection /> },
        { value: 'support', label: 'Support', content: <SupportSection /> },
      ]} />
    </>
  );
}

export default function SettingsPage() {
  return <Suspense><SettingsInner /></Suspense>;
}

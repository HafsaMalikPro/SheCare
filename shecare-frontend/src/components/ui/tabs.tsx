'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import { useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';

export interface TabDef {
  value: string;
  label: string;
  content: ReactNode;
}

interface TabsProps {
  tabs: TabDef[];
  defaultValue?: string;
  /** Keep the active tab in `?<param>=` so sections are linkable and survive reloads (e.g. /cycle?tab=periods). */
  urlParam?: string;
}

function TabsView({ tabs, defaultValue, onChange }: { tabs: TabDef[]; defaultValue?: string; onChange?: (v: string) => void }) {
  const initial = tabs.some((t) => t.value === defaultValue) ? defaultValue : tabs[0]?.value;
  return (
    <TabsPrimitive.Root defaultValue={initial} onValueChange={onChange}>
      <TabsPrimitive.List aria-label="Sections" className="mb-6 flex gap-1 overflow-x-auto rounded-full border border-line bg-white p-1">
        {tabs.map((t) => (
          <TabsPrimitive.Trigger key={t.value} value={t.value} className="rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap text-muted data-[state=active]:bg-sage-700 data-[state=active]:text-white">
            {t.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {tabs.map((t) => (
        <TabsPrimitive.Content key={t.value} value={t.value} className="focus:outline-none">
          {t.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}

function UrlTabs({ tabs, defaultValue, urlParam }: TabsProps & { urlParam: string }) {
  const params = useSearchParams();
  const fromUrl = params.get(urlParam) ?? undefined;
  const onChange = (v: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set(urlParam, v);
    // Replace, not push: switching sections should not fill the back stack.
    window.history.replaceState(window.history.state, '', url);
  };
  return <TabsView tabs={tabs} defaultValue={fromUrl ?? defaultValue} onChange={onChange} />;
}

export function Tabs({ tabs, defaultValue, urlParam }: TabsProps) {
  if (!urlParam) return <TabsView tabs={tabs} defaultValue={defaultValue} />;
  return (
    <Suspense fallback={<TabsView tabs={tabs} defaultValue={defaultValue} />}>
      <UrlTabs tabs={tabs} defaultValue={defaultValue} urlParam={urlParam} />
    </Suspense>
  );
}

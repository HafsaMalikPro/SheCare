import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';

/** Private health routes: noindex + no-store (FR-WEB-03); no third-party scripts. */
export const metadata: Metadata = { robots: { index: false, follow: false }, title: { default: 'My record', template: '%s · SheCare' } };
export const dynamic = 'force-dynamic';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

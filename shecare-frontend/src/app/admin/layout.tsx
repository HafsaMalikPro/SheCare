import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from './admin-shell';

export const metadata: Metadata = { robots: { index: false, follow: false }, title: { default: 'Admin', template: '%s · SheCare admin' } };
export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}

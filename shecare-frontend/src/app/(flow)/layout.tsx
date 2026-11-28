import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Logo } from '@/components/marketing/site-chrome';

export const metadata: Metadata = { robots: { index: false, follow: false }, title: 'Set up' };
export const dynamic = 'force-dynamic';

export default function FlowLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-sage-50 to-ivory">
      <header className="mx-auto flex h-16 max-w-3xl items-center px-4"><Logo /></header>
      <main id="main" className="mx-auto max-w-3xl px-4 pb-16">{children}</main>
    </div>
  );
}

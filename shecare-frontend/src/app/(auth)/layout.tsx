import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/marketing/site-chrome';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-ivory">
      <div className="pointer-events-none absolute -top-48 -right-40 h-[560px] w-[560px] rounded-full bg-blush-100 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -left-40 h-[480px] w-[480px] rounded-full bg-sage-100/70 blur-3xl" aria-hidden />
      <div className="relative mx-auto flex min-h-dvh max-w-md flex-col px-4 py-8">
        <Logo className="mx-auto" />
        <main id="main" className="my-auto py-10">
          {children}
        </main>
        <p className="text-center text-xs text-muted">
          <Link href="/privacy-security" className="underline underline-offset-2">Privacy</Link> · <Link href="/medical-disclaimer" className="underline underline-offset-2">Medical disclaimer</Link> · <Link href="/help" className="underline underline-offset-2">Help</Link>
        </p>
      </div>
    </div>
  );
}

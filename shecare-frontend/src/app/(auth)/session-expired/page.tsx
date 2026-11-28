'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { buttonStyles } from '@/components/ui/primitives';
import { safeReturnTo } from '@/lib/utils';
import { AuthCard } from '../auth-card';

/** Session recovery (§6.3, FR-AUTH-09): unsaved drafts are kept in this tab and restored after sign-in. */
function Expired() {
  const returnTo = safeReturnTo(useSearchParams().get('returnTo'));
  return (
    <AuthCard title="Your session ended" subtitle="For your privacy, SheCare signs you out after a period of inactivity.">
      <p className="text-sm leading-relaxed text-muted">Anything you were typing has been kept in this browser tab. Sign in again to pick up where you left off.</p>
      <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className={buttonStyles({ size: 'lg', className: 'mt-5 w-full' })}>Sign in again</Link>
    </AuthCard>
  );
}

export default function Page() {
  return <Suspense><Expired /></Suspense>;
}

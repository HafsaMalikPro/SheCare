'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { buttonStyles } from '@/components/ui/primitives';
import { LoadingState, Notice } from '@/components/ui/states';
import { api, errorMessage, readCookie } from '@/lib/api';
import { AuthCard } from '../auth-card';

function Verify() {
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'working' | 'done' | 'error'>(token ? 'working' : 'error');
  const [message, setMessage] = useState(token ? '' : 'This link is missing its token.');
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || !token) return;
    ran.current = true;
    api.post('/auth/verify-email', { token }).then(() => setState('done')).catch((e) => {
      setState('error');
      setMessage(errorMessage(e));
    });
  }, [token]);
  const signedIn = readCookie('sc_auth') === '1';
  if (state === 'working') return <AuthCard title="Confirming your email"><LoadingState rows={1} /></AuthCard>;
  if (state === 'done')
    return (
      <AuthCard title="Email confirmed" subtitle="Thank you — you can now add health records.">
        <Link href={signedIn ? '/onboarding' : '/login'} className={buttonStyles({ size: 'lg', className: 'w-full' })}>{signedIn ? 'Continue setup' : 'Sign in'}</Link>
      </AuthCard>
    );
  return (
    <AuthCard title="We couldn’t confirm your email">
      <Notice tone="caution">{message}</Notice>
      <Link href={signedIn ? '/settings?tab=account' : '/login'} className={buttonStyles({ variant: 'outline', className: 'mt-4 w-full' })}>{signedIn ? 'Send a new link' : 'Sign in to request a new link'}</Link>
    </AuthCard>
  );
}

export default function Page() {
  return <Suspense><Verify /></Suspense>;
}

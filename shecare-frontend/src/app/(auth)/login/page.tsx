'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { loginSchema, type MeResponse } from 'shecare-shared';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { meKey } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api';
import { useZodForm } from '@/lib/forms';
import { safeReturnTo } from '@/lib/utils';
import { AuthCard } from '../auth-card';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const { register, formState } = form;
  const returnTo = safeReturnTo(params.get('returnTo'));
  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await api.post<{ user: MeResponse }>('/auth/login', values, { quiet401: true });
      qc.setQueryData(meKey, res.user);
      const dest = !res.user.onboardingCompleted && res.user.emailVerified && !params.get('returnTo') ? '/onboarding' : returnTo;
      router.replace(dest);
    } catch (e) {
      setError(errorMessage(e));
    }
  });
  return (
    <AuthCard title="Welcome back" subtitle={params.get('reset') ? 'Your password was reset. Sign in with your new password.' : 'Sign in to your SheCare record.'} footer={<>New to SheCare? <Link href="/register" className="font-medium text-sage-700 underline underline-offset-4">Create a free account</Link></>}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email" error={formState.errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" inputMode="email" {...register('email')} />}</Field>
        <Field label="Password" error={formState.errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="current-password" {...register('password')} />}</Field>
        {error && <Notice tone="caution">{error}</Notice>}
        <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>Sign in</Button>
        <p className="text-center text-sm"><Link href="/forgot-password" className="text-sage-700 underline underline-offset-4">Forgot your password?</Link></p>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

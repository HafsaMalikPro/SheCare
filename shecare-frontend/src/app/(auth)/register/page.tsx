'use client';

import Link from 'next/link';
import { useState } from 'react';
import { registerSchema } from 'shecare-shared';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/forms';
import { AuthCard } from '../auth-card';

export default function RegisterPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
  const form = useZodForm(registerSchema, { defaultValues: { email: '', password: '', timezone: tz } as never });
  const { register, formState } = form;
  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.post('/auth/register', values);
      setDone(values.email);
    } catch (e) {
      if (!applyServerErrors(form, e)) setError(errorMessage(e));
    }
  });
  if (done)
    return (
      <AuthCard title="Check your inbox" subtitle={<>We sent a confirmation link to <strong>{done}</strong>. It expires in 24 hours.</>} footer={<Link href="/login" className="font-medium text-sage-700 underline underline-offset-4">Continue to sign in</Link>}>
        <p className="text-sm text-muted">You can sign in now and finish setup — adding health records unlocks once your email is confirmed.</p>
      </AuthCard>
    );
  return (
    <AuthCard title="Create your free account" subtitle="Your records stay private and under your control." footer={<>Already have an account? <Link href="/login" className="font-medium text-sage-700 underline underline-offset-4">Sign in</Link></>}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email" error={formState.errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
        <Field label="Password" hint="At least 10 characters. A short phrase works well." error={formState.errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...register('password')} />}</Field>
        <label className="flex gap-3 text-sm leading-relaxed">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-sage-700" {...register('ageConfirmed')} />
          <span>I am 18 or over.</span>
        </label>
        {formState.errors.ageConfirmed && <p role="alert" className="text-xs font-medium text-danger">{formState.errors.ageConfirmed.message}</p>}
        <label className="flex gap-3 text-sm leading-relaxed">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-sage-700" {...register('acceptTerms')} />
          <span>I have read the <Link href="/privacy-security" className="underline">privacy notice</Link> and <Link href="/medical-disclaimer" className="underline">medical disclaimer</Link>. SheCare is not a diagnostic tool or contraception.</span>
        </label>
        {formState.errors.acceptTerms && <p role="alert" className="text-xs font-medium text-danger">{formState.errors.acceptTerms.message}</p>}
        {error && <Notice tone="caution">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>Create account</Button>
      </form>
    </AuthCard>
  );
}

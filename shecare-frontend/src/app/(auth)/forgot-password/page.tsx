'use client';

import Link from 'next/link';
import { useState } from 'react';
import { forgotPasswordSchema } from 'shecare-shared';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { useZodForm } from '@/lib/forms';
import { AuthCard } from '../auth-card';

export default function Page() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(forgotPasswordSchema, { defaultValues: { email: '' } });
  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await api.post('/auth/password/forgot', v);
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  });
  return (
    <AuthCard title="Reset your password" subtitle="We’ll email you a link that works once and expires in 30 minutes." footer={<Link href="/login" className="text-sage-700 underline underline-offset-4">Back to sign in</Link>}>
      {sent ? (
        <Notice title="Check your inbox">If an account exists for that email, a reset link is on its way.</Notice>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field label="Email" error={form.formState.errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}</Field>
          {error && <Notice tone="caution">{error}</Notice>}
          <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}

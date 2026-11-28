'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { password } from 'shecare-shared';
import { z } from 'zod';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { useZodForm } from '@/lib/forms';
import { AuthCard } from '../auth-card';

const schema = z.object({ password, confirm: z.string() }).refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });

function Reset() {
  const token = useSearchParams().get('token') ?? '';
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useZodForm(schema, { defaultValues: { password: '', confirm: '' } });
  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await api.post('/auth/password/reset', { token, password: v.password });
      router.replace('/login?reset=1');
    } catch (e) {
      setError(errorMessage(e));
    }
  });
  return (
    <AuthCard title="Choose a new password" subtitle="Resetting signs you out of every device.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="New password" hint="At least 10 characters." error={form.formState.errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('password')} />}</Field>
        <Field label="Confirm new password" error={form.formState.errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('confirm')} />}</Field>
        {!token && <Notice tone="caution">This link is missing its token. Request a new reset email.</Notice>}
        {error && <Notice tone="caution">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" disabled={!token} loading={form.formState.isSubmitting}>Reset password</Button>
      </form>
    </AuthCard>
  );
}

export default function Page() {
  return <Suspense><Reset /></Suspense>;
}

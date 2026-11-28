'use client';

import { useState } from 'react';
import { contactSchema } from 'shecare-shared';
import { Button, Card, Field, Input, Textarea } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/forms';

export function ContactForm() {
  const form = useZodForm(contactSchema, { defaultValues: { name: '', email: '', subject: '', message: '', website: '' } });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, formState } = form;
  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.post('/contact', values);
      setSent(true);
      form.reset();
    } catch (e) {
      if (!applyServerErrors(form, e)) setError(errorMessage(e));
    }
  });
  if (sent) return <Notice title="Thank you">We received your message and will reply by email.</Notice>;
  return (
    <Card className="max-w-2xl">
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Your name" error={formState.errors.name?.message}>{(p) => <Input {...p} autoComplete="name" {...register('name')} />}</Field>
          <Field label="Email" error={formState.errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...register('email')} />}</Field>
        </div>
        <Field label="Subject" error={formState.errors.subject?.message}>{(p) => <Input {...p} {...register('subject')} />}</Field>
        <Field label="Message" error={formState.errors.message?.message} hint="Please don’t include health details.">{(p) => <Textarea {...p} rows={6} {...register('message')} />}</Field>
        {/* Honeypot: hidden from people and assistive tech. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>
            Website <input tabIndex={-1} autoComplete="off" {...register('website')} />
          </label>
        </div>
        {error && <Notice tone="caution">{error}</Notice>}
        <Button type="submit" loading={formState.isSubmitting}>
          Send message
        </Button>
      </form>
    </Card>
  );
}

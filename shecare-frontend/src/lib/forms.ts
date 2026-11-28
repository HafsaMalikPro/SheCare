'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm, type DefaultValues, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form';
import type { z } from 'zod';
import { ApiError } from './api';
import { clearDraft, loadDraft, registerActiveDraft, saveDraft } from './drafts';

/** React Hook Form + the shared Zod schema (same validation as the API). Optional sessionStorage draft. */
export function useZodForm<S extends z.ZodType<FieldValues, FieldValues>>(schema: S, opts: { defaultValues?: DefaultValues<z.input<S>>; draftKey?: string } = {}) {
  const restored = opts.draftKey ? loadDraft<z.input<S>>(opts.draftKey) : null;
  const form = useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(schema as never) as never, defaultValues: (restored ?? opts.defaultValues) as DefaultValues<z.input<S>>, mode: 'onTouched' });
  const key = opts.draftKey;
  useEffect(() => {
    if (!key) return;
    const unregister = registerActiveDraft(key, () => form.getValues());
    const sub = form.watch((v) => saveDraft(key, v));
    return () => {
      unregister();
      sub.unsubscribe();
    };
  }, [key, form]);
  return Object.assign(form, { restoredDraft: Boolean(restored), clearDraft: () => key && clearDraft(key) });
}

/** Map API VALIDATION_FAILED details onto form fields; returns true if anything was mapped. */
export function applyServerErrors<T extends FieldValues>(form: UseFormReturn<T, unknown, unknown>, e: unknown): boolean {
  if (!(e instanceof ApiError) || !e.fieldErrors.length) return false;
  let mapped = false;
  for (const f of e.fieldErrors) {
    if (f.field && f.field !== '(body)') {
      form.setError(f.field as Path<T>, { message: f.issue });
      mapped = true;
    }
  }
  return mapped;
}

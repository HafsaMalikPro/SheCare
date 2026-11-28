'use client';

import * as SwitchPrimitive from '@radix-ui/react-switch';
import type { VariantProps } from 'class-variance-authority';
import { CalendarCheck2, Loader2, Sparkles } from 'lucide-react';
import { forwardRef, useId, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { buttonStyles } from './styles';

export { buttonStyles };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonStyles> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, disabled, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonStyles({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
    {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
));
Button.displayName = 'Button';

const fieldBase = 'w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-charcoal placeholder:text-muted/70 transition-colors focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-100 aria-[invalid=true]:border-danger disabled:bg-sand';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => <input ref={ref} className={cn(fieldBase, 'h-11', className)} {...props} />);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, rows = 3, ...props }, ref) => <textarea ref={ref} rows={rows} className={cn(fieldBase, 'py-2.5 leading-relaxed', className)} {...props} />);
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(fieldBase, 'h-11 appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%235b625e%27 stroke-width=%272%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat pe-9', className)} {...props}>
    {children}
  </select>
));
Select.displayName = 'Select';

/** Label + control + hint + error, wired with aria-describedby (WCAG 2.2 AA). */
export function Field({ label, hint, error, optional, children, className, id: idProp }: { label: ReactNode; hint?: ReactNode; error?: string; optional?: boolean; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode; className?: string; id?: string }) {
  const auto = useId();
  const id = idProp ?? auto;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-medium text-charcoal">
        <span>{label}</span>
        {optional && <span className="text-xs font-normal text-muted">Optional</span>}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-line/80 bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6', className)} {...props} />;
}

export function CardTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex items-center justify-between gap-3', className)}>
      <h2 className="text-lg font-semibold text-charcoal">{children}</h2>
      {action}
    </div>
  );
}

export function Badge({ className, tone = 'neutral', ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'sage' | 'blush' | 'lavender' | 'amber' | 'danger' }) {
  const tones = {
    neutral: 'bg-sand text-charcoal',
    sage: 'bg-sage-100 text-sage-900',
    blush: 'bg-blush-100 text-blush-600',
    lavender: 'bg-lavender-100 text-lavender-600',
    amber: 'bg-amber-300/50 text-amber-800',
    danger: 'bg-red-50 text-danger',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone], className)} {...props} />;
}

/** Confirmed vs estimated: icon + label + colour/pattern, never colour alone (§13.3). */
export function RecordStatusBadge({ status }: { status: 'confirmed' | 'estimated' }) {
  return status === 'confirmed' ? (
    <Badge tone="sage">
      <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden /> Confirmed by you
    </Badge>
  ) : (
    <Badge tone="lavender" className="estimate-hatch border border-dashed border-lavender-600/40">
      <Sparkles className="h-3.5 w-3.5" aria-hidden /> Estimated by SheCare
    </Badge>
  );
}

export function Chip({ selected, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn('inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors', selected ? 'border-sage-700 bg-sage-700 text-white' : 'border-line bg-white text-charcoal hover:border-sage-300 hover:bg-sage-50', className)}
      {...props}
    />
  );
}

export function Switch({ checked, onCheckedChange, disabled, label, id }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean; label: string; id?: string }) {
  return (
    <SwitchPrimitive.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-line transition-colors data-[state=checked]:bg-sage-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <SwitchPrimitive.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[22px]" />
    </SwitchPrimitive.Root>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-sand', className)} aria-hidden />;
}

/** 1–5 scale picker (severity, mood, quality) — large touch targets, keyboard accessible radio group. */
export function ScalePicker({ value, onChange, labels, name, max = 5, min = 1 }: { value: number | null | undefined; onChange: (v: number | null) => void; labels?: string[]; name: string; max?: number; min?: number }) {
  const values = Array.from({ length: max - min + 1 }, (_, i) => i + min);
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(value === v ? null : v)}
          className={cn('flex h-11 min-w-11 flex-col items-center justify-center rounded-xl border px-2 text-sm font-medium transition-colors', value === v ? 'border-sage-700 bg-sage-700 text-white' : 'border-line bg-white hover:bg-sage-50')}
        >
          {v}
          {labels?.[v - min] && <span className="sr-only">{labels[v - min]}</span>}
        </button>
      ))}
    </div>
  );
}

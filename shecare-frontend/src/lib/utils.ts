import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { addDays, type LocalDate } from 'shecare-shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a calendar date (YYYY-MM-DD) without timezone shifts: it is rendered as the same calendar day everywhere. */
export function formatLocalDate(d: LocalDate | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }, locale = 'en-GB') {
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
}

export function formatInstant(iso: string | null | undefined, timeZone?: string, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }, locale = 'en-GB') {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone }).format(new Date(iso));
}

export function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (Math.abs(diff) < 60) return 'just now';
  if (Math.abs(diff) < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (Math.abs(diff) < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  return rtf.format(-Math.round(diff / 86400), 'day');
}

export function todayLocal(tz: string): LocalDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function daysBefore(d: LocalDate, n: number) {
  return addDays(d, -n);
}

export function bytes(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function pretty(v: string | null | undefined) {
  return v ? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '';
}

export function minutesLabel(m: number | null | undefined) {
  if (m == null) return '—';
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`;
}

/** Safe in-app return path: only relative paths on this site. */
export function safeReturnTo(v: string | null | undefined, fallback = '/dashboard') {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return fallback;
  return v;
}

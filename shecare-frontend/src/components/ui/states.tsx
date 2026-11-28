'use client';

import { AlertTriangle, CloudOff, Inbox, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError, errorMessage } from '@/lib/api';
import { cn, relativeTime } from '@/lib/utils';
import { Button, Skeleton } from './primitives';

/** Every data view has loading, empty, error (with retry + requestId), stale and offline states (§13.1). */
export function LoadingState({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sage-50 text-sage-700">{icon ?? <Inbox className="h-6 w-6" aria-hidden />}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {body && <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const offline = error instanceof ApiError && error.code === 'NETWORK_ERROR';
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  return (
    <div role="alert" className={cn('rounded-2xl border border-red-200 bg-red-50/60 text-charcoal', compact ? 'p-4' : 'p-6')}>
      <div className="flex items-start gap-3">
        {offline ? <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="font-medium">{offline ? 'You’re offline' : 'We couldn’t load this'}</p>
          <p className="mt-0.5 text-sm text-muted">{errorMessage(error)}</p>
          {requestId && <p className="mt-1 font-mono text-[11px] text-muted">Reference: {requestId}</p>}
        </div>
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Retry
          </Button>
        )}
      </div>
    </div>
  );
}

/** Shown when cached data is displayed but a refresh failed (Stardust/Premom complaint, §5.3). */
export function StaleBanner({ updatedAt, onRefresh, refreshing }: { updatedAt: number; onRefresh: () => void; refreshing?: boolean }) {
  return (
    <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-300/20 px-4 py-2.5 text-sm text-amber-800">
      <span>Showing saved data from {relativeTime(new Date(updatedAt).toISOString())}. We couldn’t refresh just now.</span>
      <Button size="sm" variant="ghost" onClick={onRefresh} loading={refreshing}>
        Refresh
      </Button>
    </div>
  );
}

/** Wraps a TanStack query result with the standard states. */
export function QueryView<T>({ query, empty, children, loadingRows }: { query: { data: T | undefined; error: unknown; isPending: boolean; isError: boolean; refetch: () => unknown; dataUpdatedAt: number; isFetching: boolean }; empty?: (d: T) => ReactNode | null; children: (d: T) => ReactNode; loadingRows?: number }) {
  if (query.isPending) return <LoadingState rows={loadingRows} />;
  if (query.isError && query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const data = query.data as T;
  const emptyNode = empty?.(data);
  return (
    <div className="space-y-4">
      {query.isError && <StaleBanner updatedAt={query.dataUpdatedAt} onRefresh={() => query.refetch()} refreshing={query.isFetching} />}
      {emptyNode ?? children(data)}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1 text-xs font-semibold tracking-[0.14em] text-sage-700 uppercase">{eyebrow}</p>}
        <h1 className="text-[28px] leading-tight font-semibold text-charcoal sm:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'caution'; title?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-sm leading-relaxed', tone === 'caution' ? 'border-amber-300 bg-amber-300/15 text-amber-800' : 'border-sage-200 bg-sage-50 text-sage-900')}>
      {title && <p className="mb-0.5 font-semibold">{title}</p>}
      {children}
    </div>
  );
}

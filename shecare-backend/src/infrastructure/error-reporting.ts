import * as Sentry from '@sentry/node';
import type { Env } from '../config/configuration';

/**
 * Error reporting (NFR-OBS-01, §17 Sentry row): enabled only when SENTRY_DSN is set. Privacy rules:
 * - no default integrations (they would record request URLs, headers and breadcrumbs), no PII, no tracing;
 * - events carry the error type, a scrubbed one-line message, stack frames, and the requestId/route/queue tags;
 * - request, user, extra, contexts and breadcrumbs are stripped in beforeSend as a second line of defence.
 */
let enabled = false;

export function initErrorReporting(env: Pick<Env, 'SENTRY_DSN' | 'NODE_ENV'>, service: 'api' | 'worker'): boolean {
  if (!env.SENTRY_DSN || enabled) return enabled;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    release: process.env.SHECARE_RELEASE,
    serverName: service,
    sendDefaultPii: false,
    defaultIntegrations: false,
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration({ mode: 'warn' })],
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    beforeSend: scrubEvent,
  });
  Sentry.setTag('service', service);
  enabled = true;
  return true;
}

/** Removes anything that could carry health data or identifiers. Exported for tests. */
export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  delete event.request;
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  if (event.contexts) event.contexts = { runtime: event.contexts.runtime, os: event.contexts.os };
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubMessage(ex.value);
    for (const f of ex.stacktrace?.frames ?? []) delete f.vars;
  }
  if (event.message) event.message = scrubMessage(event.message);
  return event;
}

/** First line only; quoted values, emails, UUIDs and long numbers are redacted. */
export function scrubMessage(m: string): string {
  return (m.split('\n').find((l) => l.trim()) ?? '')
    .replace(/(["'`])(?:(?!\1).){0,500}\1/g, '[redacted]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
    .replace(/\d{4,}/g, '[n]')
    .slice(0, 300);
}

export function reportError(err: unknown, tags: Record<string, string | undefined>) {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    for (const [k, v] of Object.entries(tags)) if (v) scope.setTag(k, v);
    Sentry.captureException(err instanceof Error ? err : new Error(String(err)));
  });
}

export async function flushErrorReporting(timeoutMs = 2000) {
  if (enabled) await Sentry.flush(timeoutMs);
}

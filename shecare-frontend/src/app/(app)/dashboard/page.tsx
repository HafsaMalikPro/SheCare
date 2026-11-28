'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CalendarClock, FileText, ShieldCheck, Waypoints } from 'lucide-react';
import Link from 'next/link';
import { RECORD_TYPE_LABELS, type ArticleSummary, type CursorPage, type InsightDto, type TimelineItem } from 'shecare-shared';
import { Badge, Button, buttonStyles, Card, CardTitle } from '@/components/ui/primitives';
import { ErrorState, LoadingState, Notice } from '@/components/ui/states';
import { PredictionCard } from '@/features/cycle/prediction-card';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api';
import { formatLocalDate, todayLocal } from '@/lib/utils';

function RecentTimeline() {
  const q = useQuery({ queryKey: ['timeline', 'recent'], queryFn: () => api.page<TimelineItem>('/timeline', { query: { limit: 6 } }) });
  return (
    <Card>
      <CardTitle action={<Link href="/timeline" className="text-sm font-medium text-sage-700 underline underline-offset-4">Full timeline</Link>}>
        <span className="flex items-center gap-2"><Waypoints className="h-5 w-5 text-sage-700" aria-hidden /> Recent entries</span>
      </CardTitle>
      {q.isPending ? <LoadingState rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} compact /> : q.data.data.length === 0 ? (
        <p className="text-sm text-muted">Nothing yet. Use Quick log to add your first entry — it takes a few seconds.</p>
      ) : (
        <ul className="divide-y divide-line/70">
          {q.data.data.map((i) => (
            <li key={`${i.type}-${i.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="font-medium">{i.title}</span>{i.detail && <span className="text-muted"> · {i.detail}</span>}</span>
              <span className="shrink-0 text-right text-xs text-muted">{RECORD_TYPE_LABELS[i.type]}<br />{formatLocalDate(i.localDate, { day: 'numeric', month: 'short' })}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function UpcomingAppointments({ today }: { today: string }) {
  const q = useQuery({ queryKey: ['records', '/appointments', 'upcoming'], queryFn: () => api.page<{ id: string; title: string; localDate: string; time: string | null; status: string }>('/appointments', { query: { from: today, limit: 50 } }) });
  const upcoming = (q.data?.data ?? []).filter((a) => a.status === 'scheduled').sort((a, b) => (a.localDate < b.localDate ? -1 : 1)).slice(0, 3);
  return (
    <Card>
      <CardTitle action={<Link href="/appointments" className="text-sm font-medium text-sage-700 underline underline-offset-4">All</Link>}><span className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-sage-700" aria-hidden /> Upcoming appointments</span></CardTitle>
      {q.isPending ? <LoadingState rows={1} /> : q.isError ? <ErrorState error={q.error} compact /> : upcoming.length === 0 ? <p className="text-sm text-muted">No upcoming appointments.</p> : (
        <ul className="space-y-2">{upcoming.map((a) => <li key={a.id} className="rounded-xl bg-sand/60 p-3 text-sm"><p className="font-medium">{a.title}</p><p className="text-muted">{formatLocalDate(a.localDate, { weekday: 'short', day: 'numeric', month: 'short' })}{a.time ? ` · ${a.time}` : ''}</p></li>)}</ul>
      )}
    </Card>
  );
}

function InsightPreview() {
  const q = useQuery({ queryKey: ['insights'], queryFn: () => api.get<InsightDto[]>('/insights') });
  const first = q.data?.find((i) => i.sampleSize > 0) ?? q.data?.[0];
  return (
    <Card>
      <CardTitle action={<Link href="/insights" className="text-sm font-medium text-sage-700 underline underline-offset-4">Insights</Link>}>Patterns in your records</CardTitle>
      {q.isPending ? <LoadingState rows={1} /> : q.isError ? <ErrorState error={q.error} compact /> : first ? (
        <div><p className="font-medium">{first.title}</p><p className="mt-1 text-sm leading-relaxed text-muted">{first.body}</p><p className="mt-2 text-xs text-muted">Based on {first.sampleSize} entries. Not a diagnosis.</p></div>
      ) : <p className="text-sm text-muted">Insights appear once you have a few entries.</p>}
    </Card>
  );
}

function EducationSuggestions() {
  const q = useQuery({ queryKey: ['content', 'suggested'], queryFn: () => api.page<ArticleSummary>('/content', { query: { limit: 3 } }) });
  if (!q.data?.data.length) return null;
  return (
    <Card>
      <CardTitle action={<Link href="/education" className="text-sm font-medium text-sage-700 underline underline-offset-4">Library</Link>}><span className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-sage-700" aria-hidden /> Reviewed reading</span></CardTitle>
      <ul className="space-y-2">{q.data.data.map((a) => <li key={a.id}><Link href={`/education/${a.slug}`} className="block rounded-xl p-2 hover:bg-sand"><p className="font-medium">{a.title}</p><p className="line-clamp-1 text-sm text-muted">{a.summary}</p></Link></li>)}</ul>
    </Card>
  );
}

/** Dashboard (§11.2, §13.4): cards only for chosen modules; the timeline is the anchor; estimates labelled with explanation link. */
export default function DashboardPage() {
  const me = useMe();
  if (!me.data) return null;
  const user = me.data;
  const today = todayLocal(user.profile.timezone);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: user.profile.timezone }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted">{formatLocalDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-1 text-3xl font-semibold">{greeting}{user.profile.displayName ? `, ${user.profile.displayName}` : ''}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/reports" className={buttonStyles({ variant: 'outline', size: 'sm' })}><FileText className="h-4 w-4" /> Prepare a report</Link>
          <Link href="/privacy" className={buttonStyles({ variant: 'ghost', size: 'sm' })}><ShieldCheck className="h-4 w-4" /> Privacy</Link>
        </div>
      </div>
      {!user.onboardingCompleted && user.emailVerified && (
        <Notice title="Finish setting up">Choose your goals and modules so your dashboard shows what matters to you. <Link href="/onboarding" className="font-medium underline">Continue setup</Link></Notice>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {user.modules.cycle && <PredictionCard compact today={today} />}
          <RecentTimeline />
        </div>
        <div className="space-y-6">
          {user.modules.appointments && <UpcomingAppointments today={today} />}
          <InsightPreview />
          {user.modules.education && <EducationSuggestions />}
          <Card className="bg-sage-50">
            <p className="font-medium">Your modules</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(user.modules).filter(([, on]) => on).map(([m]) => <Badge key={m} tone="sage">{m}</Badge>)}</div>
            <Link href="/settings?tab=modules" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-sage-700">Change modules <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </Card>
        </div>
      </div>
      {!user.emailVerified && <Button variant="outline" disabled>Health records unlock after you confirm your email</Button>}
    </div>
  );
}

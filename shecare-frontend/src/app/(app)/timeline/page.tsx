'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RECORD_TYPE_LABELS, RECORD_TYPES, type RecordType, type TimelineItem } from 'shecare-shared';
import { Badge, Button, Chip, Input, RecordStatusBadge } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, PageHeader, StaleBanner } from '@/components/ui/states';
import { api } from '@/lib/api';
import { formatInstant, formatLocalDate } from '@/lib/utils';

const COMMON: RecordType[] = ['period', 'symptom', 'mood', 'sleep', 'medication_log', 'appointment', 'menopause_episode', 'pcos_journal', 'bbt'];

/** Continuous timeline (FR-TML-*): confirmed history only, filters, search, cursor infinite scroll, edit markers. */
export default function TimelinePage() {
  const [types, setTypes] = useState<RecordType[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [qText, setQText] = useState('');
  const [q, setQ] = useState('');
  const [showAllTypes, setShowAllTypes] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(qText.trim()), 300); return () => clearTimeout(t); }, [qText]);
  const query = useInfiniteQuery({
    queryKey: ['timeline', { types, from, to, q }],
    queryFn: ({ pageParam }) => api.page<TimelineItem>('/timeline', { query: { types, from: from || undefined, to: to || undefined, q: q || undefined, cursor: pageParam, limit: 30 } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta.nextCursor ?? undefined,
  });
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const grouped = useMemo(() => {
    const m = new Map<string, TimelineItem[]>();
    for (const i of items) m.set(i.localDate, [...(m.get(i.localDate) ?? []), i]);
    return [...m.entries()];
  }, [items]);
  const toggle = (t: RecordType) => setTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const typeList = showAllTypes ? RECORD_TYPES : COMMON;
  return (
    <>
      <PageHeader title="Timeline" description="Everything you’ve recorded, in one place. Estimates are never listed here — this is your history." />
      <div className="mb-6 space-y-4 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <label className="relative block">
            <span className="sr-only">Search notes</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input className="ps-10" placeholder="Search notes and names" value={qText} onChange={(e) => setQText(e.target.value)} />
          </label>
          <label className="text-sm"><span className="sr-only">From</span><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /></label>
          <label className="text-sm"><span className="sr-only">To</span><Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          {typeList.map((t) => <Chip key={t} selected={types.includes(t)} onClick={() => toggle(t)}>{RECORD_TYPE_LABELS[t]}</Chip>)}
          <Button variant="link" size="sm" onClick={() => setShowAllTypes(!showAllTypes)}>{showAllTypes ? 'Fewer types' : 'All types'}</Button>
          {(types.length > 0 || from || to || q) && <Button variant="ghost" size="sm" onClick={() => { setTypes([]); setFrom(''); setTo(''); setQText(''); }}>Clear filters</Button>}
        </div>
      </div>
      {query.isError && items.length > 0 && <div className="mb-4"><StaleBanner updatedAt={query.dataUpdatedAt} onRefresh={() => query.refetch()} refreshing={query.isFetching} /></div>}
      {query.isPending ? <LoadingState rows={5} /> : query.isError && !items.length ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : items.length === 0 ? (
        <EmptyState title={types.length || q || from || to ? 'Nothing matches these filters' : 'Your timeline is empty'} body={types.length || q ? 'Try removing a filter.' : 'Use Quick log to add your first entry. Everything you record appears here.'} />
      ) : (
        <ol className="relative space-y-8 border-s border-line ps-6">
          {grouped.map(([date, rows]) => (
            <li key={date}>
              <span className="absolute -start-[7px] mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-ivory bg-sage-700" aria-hidden />
              <h2 className="mb-3 font-sans text-sm font-semibold text-muted">{formatLocalDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
              <ul className="space-y-2">
                {rows.map((i) => (
                  <li key={`${i.type}-${i.id}`} className="rounded-2xl border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="sage">{RECORD_TYPE_LABELS[i.type]}</Badge>
                      <p className="font-medium">{i.title}</p>
                      {i.edited && <Badge>Edited</Badge>}
                      <span className="ms-auto hidden sm:inline"><RecordStatusBadge status="confirmed" /></span>
                    </div>
                    {(i.detail || i.occurredAt) && <p className="mt-1 text-sm text-muted">{[i.occurredAt ? formatInstant(i.occurredAt, undefined, { timeStyle: 'short' }) : null, i.detail].filter(Boolean).join(' · ')}</p>}
                    {i.notes && <p className="mt-1.5 text-sm">{i.notes}</p>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {query.hasNextPage && <div className="mt-6 text-center"><Button variant="outline" onClick={() => query.fetchNextPage()} loading={query.isFetchingNextPage}>Load earlier entries</Button></div>}
      {!query.hasNextPage && items.length > 0 && <p className="mt-6 text-center text-sm text-muted">That’s everything. Want it on paper? <Link href="/reports" className="underline">Create a report</Link>.</p>}
    </>
  );
}

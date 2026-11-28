'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ArticleSummary } from 'shecare-shared';
import { Button, Chip, Input } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/states';
import { api } from '@/lib/api';
import { formatLocalDate } from '@/lib/utils';

export default function EducationPage() {
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [onlySaved, setOnlySaved] = useState(false);
  const cats = useQuery({ queryKey: ['content-categories'], queryFn: () => api.get<{ id: string; slug: string; name: string }[]>('/content/categories'), staleTime: 3_600_000 });
  const list = useInfiniteQuery({ queryKey: ['content', category, q], queryFn: ({ pageParam }) => api.page<ArticleSummary>('/content', { query: { category: category || undefined, q: q || undefined, cursor: pageParam, limit: 20 } }), initialPageParam: undefined as string | undefined, getNextPageParam: (l) => l.meta.nextCursor ?? undefined, enabled: !onlySaved });
  const saved = useQuery({ queryKey: ['bookmarks'], queryFn: () => api.get<ArticleSummary[]>('/content/bookmarks'), enabled: onlySaved });
  const items = onlySaved ? (saved.data ?? []) : (list.data?.pages.flatMap((p) => p.data) ?? []);
  const loading = onlySaved ? saved.isPending : list.isPending;
  const error = onlySaved ? saved.error : list.error;
  return (
    <>
      <PageHeader title="Education" description="Clinically reviewed articles. Each one shows its sources, reviewer and review date." />
      <div className="mb-5 space-y-3">
        <Input placeholder="Search articles" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search articles" />
        <div className="flex flex-wrap gap-2">
          <Chip selected={onlySaved} onClick={() => setOnlySaved(!onlySaved)}><Bookmark className="h-3.5 w-3.5" aria-hidden /> Saved</Chip>
          <Chip selected={!category && !onlySaved} onClick={() => { setCategory(''); setOnlySaved(false); }}>All</Chip>
          {(cats.data ?? []).map((c) => <Chip key={c.id} selected={category === c.slug && !onlySaved} onClick={() => { setCategory(c.slug); setOnlySaved(false); }}>{c.name}</Chip>)}
        </div>
      </div>
      {loading ? <LoadingState /> : error ? <ErrorState error={error} /> : !items.length ? <EmptyState title={onlySaved ? 'No saved articles' : 'No reviewed articles here yet'} body="Articles appear only after clinical review." /> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((a) => (
            <Link key={a.id} href={`/education/${a.slug}`} className="rounded-2xl border border-line bg-white p-5 hover:shadow-[var(--shadow-soft)]">
              <p className="text-xs font-semibold tracking-wide text-sage-700 uppercase">{a.category.name}</p>
              <h2 className="mt-1 font-sans text-lg font-semibold">{a.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{a.summary}</p>
              <p className="mt-3 text-xs text-muted">Reviewed {formatLocalDate((a.reviewedAt ?? a.publishedAt).slice(0, 10))}{a.bookmarked ? ' · Saved' : ''}</p>
            </Link>
          ))}
        </div>
      )}
      {!onlySaved && list.hasNextPage && <div className="mt-6 text-center"><Button variant="outline" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage}>More articles</Button></div>}
    </>
  );
}

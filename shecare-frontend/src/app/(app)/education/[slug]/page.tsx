'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import type { ArticleDetail } from 'shecare-shared';
import { ArticleView } from '@/components/marketing/article-view';
import { Button } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { api } from '@/lib/api';

export default function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['article', slug], queryFn: () => api.get<ArticleDetail>(`/content/${slug}`) });
  const toggle = useMutation({
    mutationFn: () => (q.data!.bookmarked ? api.delete(`/content/bookmarks/${q.data!.id}`) : api.post('/content/bookmarks', { articleId: q.data!.id })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['article', slug] }); qc.invalidateQueries({ queryKey: ['bookmarks'] }); },
  });
  if (q.isPending) return <LoadingState rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/education" className="text-sm text-sage-700 underline underline-offset-4">← Education</Link>
      <div className="mt-4">
        <ArticleView article={q.data} actions={<Button size="sm" variant="ghost" onClick={() => toggle.mutate()} loading={toggle.isPending}>{q.data.bookmarked ? <><BookmarkCheck className="h-4 w-4" /> Saved</> : <><Bookmark className="h-4 w-4" /> Save</>}</Button>} />
      </div>
    </div>
  );
}

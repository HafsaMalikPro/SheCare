import 'server-only';
import type { ArticleDetail, ArticleSummary, CursorPage, PlanDto } from 'shecare-shared';

const BASE = `${(process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/+$/, '')}/api/v1`;

/** Server-side fetch of PUBLIC, non-personal data only (articles, plans). Revalidated (ISR); failures degrade to null. */
async function get<T>(path: string, revalidate = 300): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { next: { revalidate }, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function publicArticles(query = '') {
  return get<CursorPage<ArticleSummary>>(`/content${query}`);
}
export async function publicArticle(slug: string) {
  const r = await get<{ data: ArticleDetail }>(`/content/${encodeURIComponent(slug)}`);
  return r?.data ?? null;
}
export async function publicPlans() {
  const r = await get<{ data: PlanDto[] }>('/plans');
  return r?.data ?? null;
}

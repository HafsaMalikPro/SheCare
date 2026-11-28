import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Section } from '@/components/marketing/blocks';
import { publicArticles } from '@/lib/server-api';
import { formatLocalDate } from '@/lib/utils';

export const metadata: Metadata = { title: 'Resources', description: 'Clinically reviewed articles with sources, reviewer and review date.', alternates: { canonical: '/resources' } };
export const revalidate = 300;

export default async function Page() {
  const page = await publicArticles('?kind=article&limit=50');
  const articles = page?.data ?? [];
  return (
    <>
      <PageIntro eyebrow="Resources" title="Reviewed, sourced education" lead="Every article is reviewed by a qualified clinician and shows its sources, reviewer credentials, review date and version. Nothing unreviewed is ever published." />
      <Section>
        {page === null ? (
          <p className="rounded-2xl border border-amber-300 bg-amber-300/15 p-6 text-amber-800">The library is temporarily unavailable. Please try again shortly.</p>
        ) : articles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white/60 p-10 text-center">
            <h2 className="font-sans text-lg font-semibold">The first reviewed articles are on their way</h2>
            <p className="mx-auto mt-2 max-w-md text-muted">Articles appear here only after clinical review. Check back soon.</p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <Link key={a.id} href={`/resources/${a.slug}`} className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-lift)]">
                <p className="text-xs font-semibold tracking-[0.12em] text-sage-700 uppercase">{a.category.name}</p>
                <h2 className="mt-2 font-sans text-lg font-semibold">{a.title}</h2>
                <p className="mt-2 line-clamp-3 text-[15px] text-muted">{a.summary}</p>
                <p className="mt-4 text-xs text-muted">Reviewed {formatLocalDate((a.reviewedAt ?? a.publishedAt).slice(0, 10))} · v{a.version}</p>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

import { BadgeCheck, ExternalLink } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { ArticleDetail } from 'shecare-shared';
import { formatLocalDate } from '@/lib/utils';

/**
 * Reviewed article (FR-CONT-02): sources, reviewer credentials, review date and version always shown.
 * Markdown is rendered without raw HTML (react-markdown escapes HTML by default).
 */
export function ArticleView({ article, actions }: { article: ArticleDetail; actions?: React.ReactNode }) {
  return (
    <article>
      <p className="text-xs font-semibold tracking-[0.14em] text-sage-700 uppercase">{article.category.name}</p>
      <h1 className="mt-2 text-4xl leading-tight font-semibold">{article.title}</h1>
      <p className="mt-3 text-lg text-muted">{article.summary}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-sage-900">
        <span className="inline-flex items-center gap-1.5">
          <BadgeCheck className="h-4 w-4" aria-hidden />
          {article.reviewer ? `Reviewed by ${article.reviewer.name}, ${article.reviewer.credentials}` : 'Clinically reviewed'}
        </span>
        <span>Reviewed {formatLocalDate((article.reviewedAt ?? article.publishedAt).slice(0, 10))}</span>
        <span>Version {article.version}</span>
        {article.nextReviewDue && <span>Next review {formatLocalDate(article.nextReviewDue.slice(0, 10))}</span>}
        {actions}
      </div>
      <div className="prose-sc mt-8 text-[16px]">
        <ReactMarkdown>{article.body}</ReactMarkdown>
      </div>
      <section aria-labelledby="sources" className="mt-10 border-t border-line pt-6">
        <h2 id="sources" className="font-sans text-base font-semibold">Sources</h2>
        {article.sources.length ? (
          <ol className="mt-3 space-y-2 text-sm">
            {article.sources.map((s, i) => (
              <li key={s.id} className="flex gap-2">
                <span className="text-muted">{i + 1}.</span>
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sage-700 underline underline-offset-4">
                  {s.title} — {s.publisher}
                  {s.publishedOn ? ` (${s.publishedOn.slice(0, 4)})` : ''} <ExternalLink className="inline h-3.5 w-3.5" aria-hidden />
                </a>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-muted">No external sources listed.</p>
        )}
      </section>
      <p className="mt-8 text-xs leading-relaxed text-muted">This article is general education and not medical advice. Speak to a qualified clinician about your own situation.</p>
    </article>
  );
}

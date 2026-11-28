import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleView } from '@/components/marketing/article-view';
import { publicArticle } from '@/lib/server-api';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await publicArticle((await params).slug);
  return a ? { title: a.title, description: a.summary, alternates: { canonical: `/resources/${a.slug}` }, openGraph: { type: 'article', title: a.title, description: a.summary } } : { title: 'Article' };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const a = await publicArticle((await params).slug);
  if (!a) notFound();
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <ArticleView article={a} />
    </div>
  );
}

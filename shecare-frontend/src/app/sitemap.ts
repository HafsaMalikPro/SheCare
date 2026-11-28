import type { MetadataRoute } from 'next';
import { publicArticles } from '@/lib/server-api';

export const revalidate = 3600;
const PAGES = ['', '/about', '/how-it-works', '/features', '/life-stages', '/pcos', '/fertility', '/pregnancy', '/postpartum', '/menopause', '/privacy-security', '/medical-disclaimer', '/pricing', '/help', '/resources', '/contact'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const articles = (await publicArticles('?limit=50'))?.data ?? [];
  return [
    ...PAGES.map((p) => ({ url: `${site}${p}`, changeFrequency: 'monthly' as const, priority: p === '' ? 1 : 0.7 })),
    ...articles.map((a) => ({ url: `${site}/resources/${a.slug}`, lastModified: a.publishedAt, priority: 0.6 })),
  ];
}

import type { MetadataRoute } from 'next';
import { PRIVATE_PREFIXES } from '@/proxy';

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return { rules: [{ userAgent: '*', allow: '/', disallow: [...PRIVATE_PREFIXES, '/api/', '/verify-email', '/reset-password', '/session-expired'] }], sitemap: `${site}/sitemap.xml` };
}

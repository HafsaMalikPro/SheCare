import type { NextConfig } from 'next';
import { homedir } from 'os';

/**
 * Same-origin API in development: /api/v1/* is rewritten to the NestJS API, so the session cookie stays
 * first-party. In production the browser calls NEXT_PUBLIC_API_URL (api.<domain>) with credentialed CORS
 * and the cookie scoped to the shared parent domain (decision G-03, docs/decisions/0003-cookie-domain.md).
 */
const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
const STORAGE = process.env.NEXT_PUBLIC_STORAGE_ORIGIN ?? '';
const dev = process.env.NODE_ENV !== 'production';

/**
 * Build-time guard: NEXT_PUBLIC_* values are shipped to every browser, so nothing secret may use that prefix, and a
 * production API origin must be HTTPS. (Server-only values such as API_INTERNAL_URL never reach the client bundle.)
 */
for (const [k, v] of Object.entries(process.env)) {
  if (k.startsWith('NEXT_PUBLIC_') && /SECRET|PASSWORD|TOKEN|PRIVATE|_KEY\b|APIKEY|DSN/i.test(k)) throw new Error(`${k} looks like a secret; never expose secrets through NEXT_PUBLIC_ variables`);
  if (k === 'NEXT_PUBLIC_API_URL' && v && !dev && !/^https:\/\//.test(v) && !/^http:\/\/localhost/.test(v)) throw new Error('NEXT_PUBLIC_API_URL must be https:// in production builds');
}
// pnpm's virtual store lives outside the iCloud-synced project; allow resolving it.
const ROOT = process.env.MONOREPO_ROOT ?? homedir();

/** Strict CSP. No third-party scripts anywhere (NN-1, NFR-PRIV-02). */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${API_ORIGIN} ${STORAGE} ${dev ? 'http://localhost:4000 ws://localhost:3000' : ''}`.replace(/\s+/g, ' ').trim(),
  `frame-src 'none'`,
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self'`,
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  // Separate build output for E2E (its API URL is baked into the rewrites at build time).
  distDir: process.env.NEXT_DIST_DIR ?? '.next.nosync',
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['shecare-shared'],
  turbopack: { root: ROOT },
  outputFileTracingRoot: ROOT,
  /** Spec route names (§13.2) that live as sections of a combined page. */
  async redirects() {
    return [
      { source: '/cycle/periods', destination: '/cycle?tab=periods', permanent: false },
      { source: '/nutrition', destination: '/wellness?tab=nutrition', permanent: false },
      { source: '/exercise', destination: '/wellness?tab=exercise', permanent: false },
    ];
  },
  async rewrites() {
    if (API_ORIGIN) return [];
    return [{ source: '/api/v1/:path*', destination: `${API_INTERNAL_URL}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: CSP },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
          ...(dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
        ],
      },
    ];
  },
};

export default nextConfig;

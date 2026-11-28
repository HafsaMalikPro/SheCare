import { NextResponse, type NextRequest } from 'next/server';

/**
 * Route protection is a UX convenience only; the API authorises every request (§13.2).
 * `sc_auth` is a non-secret indicator cookie set alongside the HttpOnly session cookie.
 * Private routes are never indexed or cached (FR-WEB-03).
 */
export const PRIVATE_PREFIXES = [
  '/dashboard', '/timeline', '/cycle', '/symptoms', '/mood', '/sleep', '/metrics', '/my',
  '/wellness', '/nutrition', '/exercise', '/medications', '/appointments', '/insights', '/reports', '/documents', '/education', '/assistant', '/settings', '/privacy', '/onboarding', '/admin', '/notifications',
];
const GUEST_ONLY = ['/login', '/register'];

export function isPrivate(pathname: string) {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const signedIn = req.cookies.get('sc_auth')?.value === '1';
  if (isPrivate(pathname)) {
    if (!signedIn) {
      const url = req.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?returnTo=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'private, no-store, max-age=0');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }
  // A `returnTo` means the app sent the user here after a 401 (session recovery): always show the form, even if a
  // stale indicator cookie survived, so recovery can never loop back to the dashboard.
  if (GUEST_ONLY.includes(pathname) && signedIn && !req.nextUrl.searchParams.has('switch') && !req.nextUrl.searchParams.has('returnTo')) {
    const url = req.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next|icon.svg|favicon.ico|robots.txt|sitemap.xml).*)'] };

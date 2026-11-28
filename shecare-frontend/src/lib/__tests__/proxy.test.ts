import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { isPrivate, proxy } from '../../proxy';

const req = (path: string, signedIn = false) => {
  const r = new NextRequest(new URL(path, 'http://localhost:3000'));
  if (signedIn) r.cookies.set('sc_auth', '1');
  return r;
};

describe('route protection (§13.2, FR-WEB-03)', () => {
  it('classifies private and public routes; public stage pages stay public', () => {
    for (const p of ['/dashboard', '/my/pcos', '/my/pregnancy/abc', '/admin/users', '/settings', '/nutrition']) expect(isPrivate(p), p).toBe(true);
    for (const p of ['/', '/pcos', '/pregnancy', '/menopause', '/pricing', '/resources/x', '/login', '/my-account']) expect(isPrivate(p), p).toBe(false);
  });
  it('redirects signed-out visitors to login with a return path', () => {
    const res = proxy(req('/timeline?types=mood'));
    expect(res.headers.get('location')).toBe('http://localhost:3000/login?returnTo=%2Ftimeline%3Ftypes%3Dmood');
  });
  it('marks private responses no-store and noindex', () => {
    const res = proxy(req('/dashboard', true));
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
  });
  it('sends signed-in users from /login to the dashboard, except during session recovery', () => {
    expect(proxy(req('/login', true)).headers.get('location')).toBe('http://localhost:3000/dashboard');
    expect(proxy(req('/login?returnTo=%2Fsymptoms', true)).headers.get('location')).toBeNull();
  });
});

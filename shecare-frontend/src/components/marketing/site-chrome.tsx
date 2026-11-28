'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { readCookie } from '@/lib/api';
import { cn } from '@/lib/utils';
import { buttonStyles } from '../ui/primitives';

const NAV = [
  { href: '/features', label: 'Features' },
  { href: '/life-stages', label: 'Life stages' },
  { href: '/privacy-security', label: 'Privacy' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/resources', label: 'Resources' },
];

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('inline-flex items-center gap-2 font-display text-xl font-semibold text-sage-800', className)} aria-label="SheCare home">
      <svg viewBox="0 0 64 64" className="h-8 w-8 rounded-[10px] bg-gradient-to-br from-[#6a3fc0] to-[#b23f86]" aria-hidden>
        <path d="M32 48c-9-6-15-12.5-15-20a9 9 0 0 1 15-6.7A9 9 0 0 1 47 28c0 7.5-6 14-15 20z" fill="#FCE8F2" />
        <path d="M32 21.3V48" stroke="#ECE1FC" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      SheCare
    </Link>
  );
}

const noopSubscribe = () => () => {};

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const signedIn = useSyncExternalStore(noopSubscribe, () => readCookie('sc_auth') === '1', () => false);
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    setOpen(false);
  }
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-ivory/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={cn('rounded-full px-3.5 py-2 text-[15px] text-muted hover:bg-sand hover:text-charcoal', pathname === n.href && 'text-charcoal')}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {signedIn ? (
            <Link href="/dashboard" className={buttonStyles({ size: 'sm' })}>
              Open my dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
                Sign in
              </Link>
              <Link href="/register" className={cn(buttonStyles({ size: 'sm' }), 'bg-gradient-to-r from-[#6a3fc0] to-[#b23f86] text-white shadow-[0_10px_24px_-12px_rgba(106,63,192,0.8)] hover:brightness-110')}>
                Create free account
              </Link>
            </>
          )}
        </div>
        <button className="rounded-full p-2 md:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-line bg-ivory px-4 pb-5 md:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="block border-b border-line/60 py-3.5 text-base">
              {n.label}
            </Link>
          ))}
          <div className="mt-4 grid gap-2">
            <Link href={signedIn ? '/dashboard' : '/register'} className={cn(buttonStyles({ size: 'lg' }), 'bg-gradient-to-r from-[#6a3fc0] to-[#b23f86] text-white shadow-[0_10px_24px_-12px_rgba(106,63,192,0.8)] hover:brightness-110')}>
              {signedIn ? 'Open my dashboard' : 'Create free account'}
            </Link>
            {!signedIn && (
              <Link href="/login" className={buttonStyles({ variant: 'outline', size: 'lg' })}>
                Sign in
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

const FOOTER = [
  { title: 'Product', links: [['/how-it-works', 'How SheCare works'], ['/features', 'Features'], ['/pricing', 'Pricing'], ['/life-stages', 'Life stages']] },
  { title: 'Life stages', links: [['/pcos', 'PCOS & irregular cycles'], ['/fertility', 'Fertility'], ['/pregnancy', 'Pregnancy'], ['/postpartum', 'Postpartum'], ['/menopause', 'Perimenopause & menopause']] },
  { title: 'Trust', links: [['/privacy-security', 'Privacy & security'], ['/medical-disclaimer', 'Medical disclaimer'], ['/about', 'About']] },
  { title: 'Help', links: [['/help', 'Help centre'], ['/resources', 'Resources'], ['/contact', 'Contact']] },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-sand/60">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">One App. Every Stage of Her Life. Your records stay connected, your data stays under your control, and estimates are explained — not presented as certainty.</p>
        </div>
        {FOOTER.map((col) => (
          <div key={col.title}>
            <h2 className="mb-3 font-sans text-sm font-semibold">{col.title}</h2>
            <ul className="space-y-2">
              {col.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-muted hover:text-charcoal">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs leading-relaxed text-muted sm:px-6">
          SheCare is for information and personal record-keeping. It does not diagnose, treat or prevent any condition, is not a contraceptive method and is not a substitute for professional care. In an emergency contact your local emergency number. © {new Date().getFullYear()} SheCare (working name).
        </p>
      </div>
    </footer>
  );
}

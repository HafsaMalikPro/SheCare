'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Permission } from 'shecare-shared';
import { Logo } from '@/components/marketing/site-chrome';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { cn } from '@/lib/utils';

const NAV: { href: string; label: string; perm: Permission }[] = [
  { href: '/admin', label: 'System health', perm: 'system.health' },
  { href: '/admin/users', label: 'Users', perm: 'users.metadata' },
  { href: '/admin/support', label: 'Support', perm: 'support.manage' },
  { href: '/admin/content', label: 'Content & review', perm: 'content.draft' },
  { href: '/admin/privacy-requests', label: 'Privacy requests', perm: 'privacy.requests' },
  { href: '/admin/audit', label: 'Audit log', perm: 'audit.read' },
  { href: '/admin/flags', label: 'Feature flags', perm: 'flags.manage' },
  { href: '/admin/subscriptions', label: 'Subscriptions', perm: 'subscriptions.manage' },
  { href: '/admin/ai', label: 'AI readiness', perm: 'ai.prompts' },
];

/** Admin portal shell. Navigation is filtered by permission (UX); the API enforces RBAC on every call. */
export function AdminShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  if (me.isPending) return <div className="p-8"><LoadingState /></div>;
  if (me.isError) return <div className="p-8"><ErrorState error={me.error} /></div>;
  const perms = new Set(me.data.permissions);
  if (!perms.size) return <div className="mx-auto max-w-lg p-10"><EmptyState title="No admin access" body="Your account doesn’t have an admin role." action={<Link href="/dashboard" className="underline">Back to my record</Link>} /></div>;
  const items = NAV.filter((n) => perms.has(n.perm));
  return (
    <div className="min-h-dvh bg-sand/40">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          <div className="flex items-center gap-3"><Logo /><span className="rounded-full bg-charcoal px-2.5 py-0.5 text-xs font-medium text-white">Admin</span></div>
          <Link href="/dashboard" className="text-sm text-muted underline">Leave admin</Link>
        </div>
        <nav aria-label="Admin" className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {items.map((n) => <Link key={n.href} href={n.href} aria-current={pathname === n.href ? 'page' : undefined} className={cn('rounded-full px-3 py-1.5 text-sm whitespace-nowrap', pathname === n.href || (n.href !== '/admin' && pathname.startsWith(n.href)) ? 'bg-sage-700 text-white' : 'text-muted hover:bg-sand')}>{n.label}</Link>)}
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}

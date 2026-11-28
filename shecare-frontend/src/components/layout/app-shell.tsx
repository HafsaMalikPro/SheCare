'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity, Baby, Bell, BookOpen, CalendarDays, ClipboardList, Droplets, FileText, Flower2, FolderLock, Gauge, HeartHandshake, LayoutDashboard, LineChart, LogOut, Menu,
  MessageCircleQuestion, Moon, Pill, Plus, Settings, Shield, ShieldCheck, Smile, Sprout, Stethoscope, Sun, Waypoints, X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { MeResponse, ModuleKey, NotificationDto } from 'shecare-shared';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage, markSigningOut } from '@/lib/api';
import { clearAllDrafts } from '@/lib/drafts';
import { cn } from '@/lib/utils';
import { Logo } from '../marketing/site-chrome';
import { Button, buttonStyles } from '../ui/primitives';
import { ErrorState, LoadingState } from '../ui/states';
import { QuickLogSheet } from './quick-log';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  module?: ModuleKey;
}

const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Your record',
    items: [
      { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { href: '/timeline', label: 'Timeline', icon: Waypoints },
      { href: '/cycle', label: 'Cycle', icon: CalendarDays, module: 'cycle' },
      { href: '/symptoms', label: 'Symptoms', icon: ClipboardList, module: 'symptoms' },
      { href: '/mood', label: 'Mood', icon: Smile, module: 'mood' },
      { href: '/sleep', label: 'Sleep', icon: Moon, module: 'sleep' },
      { href: '/metrics', label: 'Measurements', icon: Gauge, module: 'metrics' },
    ],
  },
  {
    title: 'Life stages',
    items: [
      { href: '/my/pcos', label: 'PCOS & irregular cycles', icon: Flower2, module: 'pcos' },
      { href: '/my/fertility', label: 'Fertility', icon: Sprout, module: 'fertility' },
      { href: '/my/pregnancy', label: 'Pregnancy', icon: Baby, module: 'pregnancy' },
      { href: '/my/postpartum', label: 'Postpartum', icon: HeartHandshake, module: 'postpartum' },
      { href: '/my/menopause', label: 'Menopause', icon: Sun, module: 'menopause' },
    ],
  },
  {
    title: 'Care',
    items: [
      { href: '/medications', label: 'Medications', icon: Pill, module: 'medications' },
      { href: '/appointments', label: 'Appointments', icon: Stethoscope, module: 'appointments' },
      { href: '/documents', label: 'Documents', icon: FolderLock, module: 'documents' },
      { href: '/wellness', label: 'Hydration & activity', icon: Droplets, module: 'wellness' },
    ],
  },
  {
    title: 'Understand',
    items: [
      { href: '/insights', label: 'Insights', icon: LineChart },
      { href: '/reports', label: 'Reports & export', icon: FileText },
      { href: '/education', label: 'Education', icon: BookOpen, module: 'education' },
      { href: '/assistant', label: 'Assistant', icon: MessageCircleQuestion, module: 'assistant' },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/privacy', label: 'Privacy Center', icon: ShieldCheck },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function visible(me: MeResponse | undefined) {
  return GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.module || me?.modules[i.module]) })).filter((g) => g.items.length);
}

function NavLinks({ me, onNavigate }: { me: MeResponse | undefined; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Portal" className="space-y-6">
      {visible(me).map((g) => (
        <div key={g.title}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map((i) => {
              const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
              return (
                <li key={i.href}>
                  <Link href={i.href} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition-colors', active ? 'bg-sage-100 font-medium text-sage-900' : 'text-charcoal/85 hover:bg-sand')}>
                    <i.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {me && me.roles.length > 0 && (
        <Link href="/admin" onClick={onNavigate} className="flex items-center gap-3 rounded-xl border border-dashed border-line px-3 py-2 text-[15px] text-muted hover:bg-sand">
          <Shield className="h-[18px] w-[18px]" aria-hidden /> Admin portal
        </Link>
      )}
    </nav>
  );
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => {
      markSigningOut();
      return api.post('/auth/logout', undefined, { quiet401: true });
    },
    onSettled: () => {
      // Journey 9: no cached private data survives logout. A hard replace (not client routing) also discards the
      // router cache and every in-memory copy, and keeps the private page out of the back stack.
      qc.clear();
      clearAllDrafts();
      window.location.replace('/login');
    },
  });
}

function NotificationsBell() {
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ items: NotificationDto[]; unread: number }>('/notifications'), refetchInterval: 120_000 });
  const unread = q.data?.unread ?? 0;
  return (
    <Link href="/notifications" className={cn(buttonStyles({ variant: 'ghost', size: 'icon' }), 'relative')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <Bell className="h-5 w-5" />
      {unread > 0 && <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-blush-600" aria-hidden />}
    </Link>
  );
}

function VerifyBanner() {
  const resend = useMutation({ mutationFn: () => api.post<{ message: string }>('/auth/verify-email/resend'), onSuccess: (r) => toast.success(r.message), onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div role="status" className="flex flex-col gap-2 border-b border-amber-300 bg-amber-300/20 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between sm:px-8">
      <span>Please confirm your email address to start adding health records. Check your inbox for the link.</span>
      <Button size="sm" variant="outline" onClick={() => resend.mutate()} loading={resend.isPending}>Resend email</Button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const logout = useLogout();
  const [menu, setMenu] = useState(false);
  const [quickLog, setQuickLog] = useState(false);
  const pathname = usePathname();
  // Close the mobile menu on navigation (adjust-state-during-render rather than an effect cascade).
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenu(false);
  }

  if (me.isPending) return <div className="mx-auto max-w-3xl p-8"><LoadingState rows={4} label="Loading your record" /></div>;
  if (me.isError) return <div className="mx-auto max-w-xl p-8"><ErrorState error={me.error} onRetry={() => me.refetch()} /></div>;
  const user = me.data;

  return (
    <div className="min-h-dvh bg-ivory lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-line/80 bg-white/70 px-4 py-5 lg:flex">
        <Logo className="px-2" />
        <div className="mt-7 flex-1 overflow-y-auto pe-1">
          <NavLinks me={user} />
        </div>
        <div className="mt-4 border-t border-line pt-4">
          <p className="truncate px-3 text-sm font-medium">{user.profile.displayName ?? user.email}</p>
          <button onClick={() => logout.mutate()} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[15px] text-muted hover:bg-sand">
            <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line/70 bg-ivory/85 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <Logo />
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-1">
            <Button size="sm" onClick={() => setQuickLog(true)} className="hidden sm:inline-flex" disabled={!user.emailVerified}>
              <Plus className="h-4 w-4" aria-hidden /> Quick log
            </Button>
            <NotificationsBell />
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}>
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </header>
        {!user.emailVerified && <VerifyBanner />}
        {user.pendingDeletion && (
          <div role="status" className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-danger sm:px-8">
            Your account is scheduled for deletion on {new Date(user.pendingDeletion.scheduledPurgeAt!).toLocaleDateString()}. <Link href="/privacy" className="font-medium underline">Cancel in Privacy Center</Link>.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-8 sm:pt-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile bottom bar: designed for thumbs, not a shrunk sidebar (§11.2). */}
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {[
          { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
          { href: '/timeline', label: 'Timeline', icon: Waypoints },
          null,
          { href: user.modules.cycle ? '/cycle' : '/insights', label: user.modules.cycle ? 'Cycle' : 'Insights', icon: user.modules.cycle ? CalendarDays : Activity },
          { href: '/privacy', label: 'Privacy', icon: ShieldCheck },
        ].map((i, idx) =>
          i ? (
            <Link key={i.href} href={i.href} aria-current={pathname.startsWith(i.href) ? 'page' : undefined} className={cn('flex flex-col items-center gap-0.5 py-2.5 text-[11px]', pathname.startsWith(i.href) ? 'text-sage-800' : 'text-muted')}>
              <i.icon className="h-5 w-5" aria-hidden />
              {i.label}
            </Link>
          ) : (
            <div key={idx} className="flex items-center justify-center">
              <button onClick={() => setQuickLog(true)} disabled={!user.emailVerified} aria-label="Quick log" className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-sage-700 text-white shadow-[var(--shadow-lift)] disabled:opacity-50">
                <Plus className="h-6 w-6" />
              </button>
            </div>
          ),
        )}
      </nav>

      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-charcoal/30" aria-label="Close menu" onClick={() => setMenu(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[86%] max-w-sm flex-col bg-ivory p-5 shadow-[var(--shadow-lift)]">
            <div className="mb-6 flex items-center justify-between">
              <Logo />
              <Button variant="ghost" size="icon" aria-label="Close menu" onClick={() => setMenu(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <NavLinks me={user} onNavigate={() => setMenu(false)} />
            </div>
            <Button variant="outline" className="mt-4" onClick={() => logout.mutate()}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      )}
      <QuickLogSheet open={quickLog} onOpenChange={setQuickLog} me={user} />
    </div>
  );
}

/** Module routes that are switched off render a friendly "enable" state instead of a 404 (§13.2). */
export function ModuleGate({ module, label, children }: { module: ModuleKey; label: string; children: ReactNode }) {
  const me = useMe();
  const qc = useQueryClient();
  const enable = useMutation({
    mutationFn: () => api.put('/me/modules', { modules: [{ module, enabled: true }] }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!me.data) return null;
  if (me.data.modules[module]) return <>{children}</>;
  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-line bg-white p-8 text-center shadow-[var(--shadow-soft)]">
      <h1 className="text-2xl font-semibold">{label} is switched off</h1>
      <p className="mt-2 text-muted">Turn it on to add records here. You can switch it off again any time — your records are never removed.</p>
      <Button className="mt-6" onClick={() => enable.mutate()} loading={enable.isPending}>Turn on {label.toLowerCase()}</Button>
    </div>
  );
}

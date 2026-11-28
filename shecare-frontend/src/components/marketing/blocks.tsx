import { Check } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { buttonStyles } from '../ui/styles';

export function Section({ children, className, tone }: { children: ReactNode; className?: string; tone?: 'sand' | 'sage' }) {
  return (
    <section className={cn(tone === 'sand' && 'bg-sand/60', tone === 'sage' && 'bg-sage-800 text-white', 'py-16 sm:py-24', className)}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}

export function Hero({ eyebrow, title, lead, primary, secondary, aside }: { eyebrow?: string; title: ReactNode; lead: ReactNode; primary?: { href: string; label: string }; secondary?: { href: string; label: string }; aside?: ReactNode }) {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -right-32 h-[520px] w-[520px] rounded-full bg-blush-100 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute top-40 -left-40 h-[420px] w-[420px] rounded-full bg-sage-100/70 blur-3xl" aria-hidden />
      <div className={cn('relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24', aside && 'lg:grid-cols-[1.1fr_0.9fr]')}>
        <div>
          {eyebrow && <p className="mb-4 text-xs font-semibold tracking-[0.18em] text-sage-700 uppercase">{eyebrow}</p>}
          <h1 className="text-[40px] leading-[1.05] font-semibold text-charcoal sm:text-[56px]">{title}</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{lead}</p>
          {(primary || secondary) && (
            <div className="mt-8 flex flex-wrap gap-3">
              {primary && (
                <Link href={primary.href} className={buttonStyles({ size: 'lg' })}>
                  {primary.label}
                </Link>
              )}
              {secondary && (
                <Link href={secondary.href} className={buttonStyles({ size: 'lg', variant: 'outline' })}>
                  {secondary.label}
                </Link>
              )}
            </div>
          )}
        </div>
        {aside}
      </div>
    </section>
  );
}

export function SectionHeading({ eyebrow, title, lead, center }: { eyebrow?: string; title: ReactNode; lead?: ReactNode; center?: boolean }) {
  return (
    <div className={cn('mb-10 max-w-2xl', center && 'mx-auto text-center')}>
      {eyebrow && <p className="mb-2 text-xs font-semibold tracking-[0.16em] text-sage-700 uppercase">{eyebrow}</p>}
      <h2 className="text-3xl leading-tight font-semibold sm:text-4xl">{title}</h2>
      {lead && <p className="mt-3 text-[17px] leading-relaxed text-muted">{lead}</p>}
    </div>
  );
}

export function FeatureGrid({ items, cols = 3 }: { items: { icon?: ReactNode; title: string; body: ReactNode }[]; cols?: 2 | 3 }) {
  return (
    <div className={cn('grid gap-5', cols === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2')}>
      {items.map((f) => (
        <div key={f.title} className="rounded-2xl border border-line/80 bg-white p-6 shadow-[var(--shadow-soft)]">
          {f.icon && <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-sage-50 text-sage-700">{f.icon}</div>}
          <h3 className="font-sans text-lg font-semibold">{f.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">{f.body}</p>
        </div>
      ))}
    </div>
  );
}

export function CheckList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-3">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-sage-700" aria-hidden />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export function CTA({ title, body }: { title: string; body: string }) {
  return (
    <Section>
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#241147] via-[#43207a] to-[#7a2a66] px-6 py-14 text-center text-white sm:px-16">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-[#c0407f]/35 blur-3xl" aria-hidden />
        <h2 className="relative text-3xl font-semibold sm:text-4xl">{title}</h2>
        <p className="relative mx-auto mt-3 max-w-xl text-white/80">{body}</p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/register" className={buttonStyles({ size: 'lg', variant: 'secondary' })}>
            Create your free account
          </Link>
          <Link href="/privacy-security" className={cn(buttonStyles({ size: 'lg', variant: 'ghost' }), 'text-white hover:bg-white/10')}>
            How we protect your data
          </Link>
        </div>
      </div>
    </Section>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return <div className="prose-sc max-w-3xl text-[16px] text-charcoal">{children}</div>;
}

export function PageIntro({ eyebrow, title, lead }: { eyebrow?: string; title: string; lead: ReactNode }) {
  return (
    <section className="border-b border-line/70 bg-gradient-to-b from-sage-50 to-ivory">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        {eyebrow && <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-sage-700 uppercase">{eyebrow}</p>}
        <h1 className="max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{lead}</p>
      </div>
    </section>
  );
}

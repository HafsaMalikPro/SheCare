import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Section } from '@/components/marketing/blocks';
import { STAGES } from '../stage-pages';

export const metadata: Metadata = { title: 'Life stages', description: 'SheCare supports cycles, PCOS, fertility, pregnancy, postpartum and menopause.', alternates: { canonical: '/life-stages' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="Life stages" title="Your history moves with you" lead="Pick the stages that fit you today and change them whenever you like. Changing a life stage only changes your dashboard — your records are never removed, and a menstrual cycle is never required." />
      <Section>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Object.values(STAGES).map((s) => (
            <Link key={s.slug} href={`/${s.slug}`} className="group rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]">
              <p className="text-xs font-semibold tracking-[0.14em] text-sage-700 uppercase">{s.eyebrow}</p>
              <h2 className="mt-2 font-sans text-lg font-semibold">{s.title}</h2>
              <p className="mt-2 line-clamp-3 text-[15px] text-muted">{s.lead}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-sage-700">
                Learn more <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}

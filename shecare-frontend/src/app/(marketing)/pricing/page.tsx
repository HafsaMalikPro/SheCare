import { Check, Minus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Section } from '@/components/marketing/blocks';
import { buttonStyles } from '@/components/ui/styles';
import { publicPlans } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Pricing', description: 'What is free forever and what premium adds.', alternates: { canonical: '/pricing' } };
export const revalidate = 300;

/** Stable published comparison (FR-WEB-04, §20.1). */
const ROWS: [string, boolean, boolean][] = [
  ['Period and cycle calendar, confirmed period logging', true, true],
  ['Symptom, mood and sleep logging (incl. custom symptoms)', true, true],
  ['Your complete health history and timeline', true, true],
  ['Corrections, backdating and correction history', true, true],
  ['Basic PDF/CSV reports and full data export', true, true],
  ['Privacy controls and account deletion', true, true],
  ['Reviewed education and safety information', true, true],
  ['Life-stage workspaces (PCOS, fertility, pregnancy, postpartum, menopause)', true, true],
  ['Detailed doctor-ready report template', false, true],
  ['Advanced trend analytics and longer-range comparisons', false, true],
  ['Advanced symptom templates', false, true],
];

export default async function Page() {
  const plans = (await publicPlans()) ?? [];
  // Every paid billing option, shortest interval first (e.g. "£0.99 / week · £2.99 / month").
  const order = { week: 0, month: 1, year: 2 } as const;
  const paid = plans.filter((p) => p.priceCents > 0).sort((a, b) => order[a.interval] - order[b.interval] || a.priceCents - b.priceCents);
  const options = paid.map((p) => ({ code: p.code, name: p.name, price: `${new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency }).format(p.priceCents / 100)} / ${p.interval}` }));
  return (
    <>
      <PageIntro eyebrow="Pricing" title="Your records are free. Always." lead="We will never charge you to see, correct or export your own history, or to read essential safety information. Cancelling or letting a subscription end never hides or deletes anything." />
      <Section>
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-[var(--shadow-soft)]">
          <table className="w-full text-left text-[15px]">
            <caption className="sr-only">Free and premium features</caption>
            <thead className="bg-sand/70">
              <tr>
                <th scope="col" className="p-5 font-medium">Feature</th>
                <th scope="col" className="w-32 p-5 text-center font-semibold">Free</th>
                <th scope="col" className="w-56 p-5 text-center font-semibold">
                  Premium
                  {options.length ? (
                    <ul className="mt-1 space-y-0.5 text-xs font-normal text-muted">
                      {options.map((o) => <li key={o.code}>{o.name}: {o.price}</li>)}
                    </ul>
                  ) : (
                    <span className="block text-xs font-normal text-muted">Coming later</span>
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([label, free, prem]) => (
                <tr key={label} className="border-t border-line/70">
                  <th scope="row" className="p-5 font-normal">{label}</th>
                  {[free, prem].map((v, i) => (
                    <td key={i} className="p-5 text-center">
                      {v ? <Check className="mx-auto h-5 w-5 text-sage-700" aria-label="Included" /> : <Minus className="mx-auto h-5 w-5 text-muted" aria-label="Not included" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted">Premium is optional. Prices, renewal period and how to cancel are shown before you pay; there are no automatic trials. Material plan changes are announced in advance and never take away features you already have for your own records.</p>
        <div className="mt-8">
          <Link href="/register" className={buttonStyles({ size: 'lg' })}>
            Start free
          </Link>
        </div>
      </Section>
    </>
  );
}

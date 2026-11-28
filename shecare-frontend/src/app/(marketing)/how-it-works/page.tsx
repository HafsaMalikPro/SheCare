import type { Metadata } from 'next';
import { CTA, PageIntro, Section } from '@/components/marketing/blocks';

export const metadata: Metadata = { title: 'How SheCare works', description: 'From first log to a doctor-ready report.', alternates: { canonical: '/how-it-works' } };

const STEPS = [
  ['Create your account', 'Email and password, plus confirmation that you are 18 or over. We send one email to confirm your address.'],
  ['Choose what matters to you', 'Pick your goals and the modules you want. Every sensitive question is optional and you can change your answers any time.'],
  ['Log in seconds', 'Add a period, tap your common symptoms, note mood and sleep. Backdate or correct anything — every change is kept in your correction history.'],
  ['See your timeline and calendar', 'Confirmed records and estimates look different and are labelled. Each estimate links to an explanation of how it was calculated.'],
  ['Prepare for appointments', 'Pick a date range and categories, preview the report, then download a PDF or CSV that contains only what you selected.'],
  ['Stay in control', 'Change consent, sign out other devices, export everything or delete your account from the Privacy Center.'],
];

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="How it works" title="From first log to a doctor-ready report" lead="SheCare is designed around a simple loop: record what happened, see it in context, and take it with you." />
      <Section>
        <ol className="grid gap-5 md:grid-cols-2">
          {STEPS.map(([t, b], i) => (
            <li key={t} className="flex gap-4 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-soft)]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-700 font-semibold text-white">{i + 1}</span>
              <div>
                <h2 className="font-sans text-lg font-semibold">{t}</h2>
                <p className="mt-1 text-[15px] leading-relaxed text-muted">{b}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>
      <CTA title="Ready when you are" body="It takes about two minutes to set up, and you can skip anything you’d rather not answer." />
    </>
  );
}

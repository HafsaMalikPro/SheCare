import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Prose, Section } from '@/components/marketing/blocks';
import { publicArticles } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Help centre', alternates: { canonical: '/help' } };
export const revalidate = 300;

const FAQ: [string, string][] = [
  ['Do I need a menstrual cycle to use SheCare?', 'No. You can track symptoms, mood, sleep, menopause, pregnancy or postpartum records without ever logging a period.'],
  ['Why does SheCare say “not enough data”?', 'Estimates need at least three complete cycles from your records. If your cycles vary a lot, SheCare shows your observed range instead of a misleading date.'],
  ['Can I correct or backdate an entry?', 'Yes. Open the entry to edit or delete it, or add a past date. Each change appears in the entry’s correction history.'],
  ['How do I export or delete my data?', 'Go to Privacy Center. Exports are prepared in the background and you can download them for 7 days. Deletion has a short grace period during which you can cancel.'],
  ['I signed out in the middle of a form — did I lose it?', 'If your session expires while you are typing, SheCare keeps the draft in this browser tab and restores it after you sign in again.'],
  ['How do I stop reminders?', 'Settings → Notifications lets you switch categories off, set quiet hours, a daily cap or pause everything.'],
];

export default async function Page() {
  const help = (await publicArticles('?kind=help&limit=50'))?.data ?? [];
  return (
    <>
      <PageIntro eyebrow="Help centre" title="How can we help?" lead="Answers to common questions. Signed-in members can also raise a support request from Settings." />
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group rounded-2xl border border-line bg-white p-5 open:shadow-[var(--shadow-soft)]">
                <summary className="cursor-pointer list-none font-medium">{q}</summary>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
          <div>
            <h2 className="mb-3 font-sans text-lg font-semibold">Guides</h2>
            {help.length ? (
              <ul className="space-y-2">
                {help.map((h) => (
                  <li key={h.id}>
                    <Link href={`/resources/${h.slug}`} className="text-sage-700 underline underline-offset-4">
                      {h.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Prose>
                <p className="text-muted">Step-by-step guides will appear here. Can’t find an answer? <Link href="/contact">Contact us</Link>.</p>
              </Prose>
            )}
          </div>
        </div>
      </Section>
    </>
  );
}

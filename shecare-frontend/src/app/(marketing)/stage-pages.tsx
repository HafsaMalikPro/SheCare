import Link from 'next/link';
import { CheckList, CTA, PageIntro, Section, SectionHeading } from '@/components/marketing/blocks';
import { buttonStyles } from '@/components/ui/styles';

export interface StageContent {
  slug: string;
  eyebrow: string;
  title: string;
  lead: string;
  track: string[];
  how: string[];
  limits: string;
}

export const STAGES: Record<string, StageContent> = {
  pcos: {
    slug: 'pcos',
    eyebrow: 'PCOS & irregular cycles',
    title: 'A flexible record for cycles that don’t follow a pattern',
    lead: 'Keep a clear history of variable cycles, clusters of symptoms and lifestyle notes, and bring an organised summary to your clinician. SheCare never assumes a 28-day cycle and never diagnoses PCOS.',
    track: ['Cycle variability across months — confirmed periods only', 'Symptom clusters with severity and notes (skin, hair, energy, mood…)', 'A PCOS journal for lifestyle, nutrition, activity and treatment notes', 'Optional BBT, LH tests and cervical mucus observations', 'Conditions you report yourself, clearly labelled as self-reported', 'Blood pressure, heart rate and weight if you choose'],
    how: ['When cycles vary a lot, SheCare shows your observed range instead of a misleading single date.', 'Reports include the date range, every selected entry and caveats, ready for an appointment.'],
    limits: 'SheCare cannot tell you whether you have PCOS. Only a qualified clinician can make that assessment.',
  },
  fertility: {
    slug: 'fertility',
    eyebrow: 'Trying to conceive',
    title: 'One fertility timeline, with honest uncertainty',
    lead: 'Combine period history with optional basal body temperature, LH tests, cervical mucus observations and appointment notes — each timestamped, editable and shown with its limitations.',
    track: ['Basal body temperature with units and “disturbed” flags', 'LH test results (negative, faint, positive, peak)', 'Cervical mucus observations', 'Intercourse, test and appointment notes — only if you choose to record them', 'Appointments and questions for your clinician'],
    how: ['Signals are shown with what they can and cannot tell you.', 'Your fertility history is always free to access and export.'],
    limits: 'SheCare is not contraception and not a regulated fertility method. It never guarantees conception or predicts the outcome of trying.',
  },
  pregnancy: {
    slug: 'pregnancy',
    eyebrow: 'Pregnancy',
    title: 'Each pregnancy kept as its own episode',
    lead: 'Record dates, events, scans and appointments for each pregnancy separately. Ending an episode keeps every record, and SheCare never infers pregnancy or its outcome.',
    track: ['Separate pregnancy episodes — as many as you need', 'Milestones, scans, tests and notes', 'Pregnancy appointments with provider and purpose', 'A birth record, entered only by you, with encrypted notes', 'Symptoms, sleep and mood alongside'],
    how: ['Any due date is labelled as an estimate.', 'Copy is careful and non-judgmental; nothing is assumed about your relationships or goals.'],
    limits: 'Pregnancy education is clinically reviewed before it is published. SheCare does not give medical advice about your pregnancy.',
  },
  postpartum: {
    slug: 'postpartum',
    eyebrow: 'Postpartum',
    title: 'Recovery records centred on you',
    lead: 'A recovery journal for how you are doing — physical recovery, pain, bleeding, mood and sleep — plus feeding and pumping logs and appointment notes.',
    track: ['Daily recovery check-ins', 'Mood and sleep, the way you want to record them', 'Feeding and pumping logs', 'Optional link to a pregnancy episode', 'Appointments and questions'],
    how: ['Logging is never required daily — skipping days is completely fine.', 'Reports help you brief midwives, GPs and specialists.'],
    limits: 'If you are struggling with your mood or your recovery, please reach out to a clinician or a local support line.',
  },
  menopause: {
    slug: 'menopause',
    eyebrow: 'Perimenopause & menopause',
    title: 'See patterns in symptoms that change day to day',
    lead: 'Log several symptom episodes a day, note possible triggers and keep a treatment timeline — then print a date-range trend report for your clinician. A menstrual cycle is not required.',
    track: ['Multiple episodes per day with time and severity (hot flushes, night sweats, brain fog…)', 'Possible triggers such as caffeine, alcohol, stress or heat', 'Treatment timeline: hormone therapy, non-hormonal options, supplements, lifestyle', 'Sleep and mood', 'Your stage as you describe it: perimenopause, menopause, post-menopause or unsure'],
    how: ['Trend summaries show sample size and date range.', 'Reports are reproducible for the same range and data.'],
    limits: 'SheCare records what you notice; it does not diagnose menopause or recommend treatment changes.',
  },
};

export function StagePage({ content }: { content: StageContent }) {
  return (
    <>
      <PageIntro eyebrow={content.eyebrow} title={content.title} lead={content.lead} />
      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading title="What you can keep" />
            <CheckList items={content.track} />
          </div>
          <div className="space-y-6">
            <SectionHeading title="How it helps" />
            <CheckList items={content.how} />
            <div className="rounded-2xl border border-amber-300 bg-amber-300/15 p-5 text-[15px] leading-relaxed text-amber-800">
              <p className="font-semibold">Good to know</p>
              <p className="mt-1">{content.limits}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className={buttonStyles()}>
                Create free account
              </Link>
              <Link href="/resources" className={buttonStyles({ variant: 'outline' })}>
                Reviewed resources
              </Link>
            </div>
          </div>
        </div>
      </Section>
      <CTA title="Your records, every stage" body="Switch modules on and off at any time. Changing your life stage never removes your history." />
    </>
  );
}

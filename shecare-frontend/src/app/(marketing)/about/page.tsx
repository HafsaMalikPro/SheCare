import type { Metadata } from 'next';
import { PageIntro, Prose, Section } from '@/components/marketing/blocks';

export const metadata: Metadata = { title: 'About', description: 'Why SheCare exists and the principles behind it.', alternates: { canonical: '/about' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="About SheCare" title="A health record for people whose journeys don’t fit one calendar" lead="Women’s health records end up scattered across period apps, notes, spreadsheets and clinic letters. SheCare brings them into one private, continuous history that stays useful as your life stage changes." />
      <Section>
        <Prose>
          <h2>What we believe</h2>
          <ul>
            <li><strong>Record first; estimate separately.</strong> A prediction never becomes a confirmed record.</li>
            <li><strong>You are in control.</strong> Consent, export, correction and deletion are easy to find.</li>
            <li><strong>Essentials stay free.</strong> Your own history and essential safety information are never paywalled.</li>
            <li><strong>Low-friction tracking.</strong> Common entries take seconds; detail is optional.</li>
            <li><strong>Evidence-led education.</strong> Articles show their sources, reviewer, review date and version.</li>
            <li><strong>Non-judgmental language.</strong> No shame, streaks, fertility pressure or assumptions about relationships.</li>
            <li><strong>Accessibility and localisation are foundations</strong>, not afterthoughts.</li>
          </ul>
          <h2>What SheCare is not</h2>
          <p>SheCare is not a medical device, not a diagnostic tool and not contraception. It helps you keep and understand your own records so conversations with clinicians are easier.</p>
          <p>“SheCare” is a working name while trademark checks are completed.</p>
        </Prose>
      </Section>
    </>
  );
}

import type { Metadata } from 'next';
import { CheckList, PageIntro, Prose, Section, SectionHeading } from '@/components/marketing/blocks';

export const metadata: Metadata = { title: 'Privacy & security', description: 'How SheCare protects your health records.', alternates: { canonical: '/privacy-security' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="Privacy & security" title="Your records stay under your control" lead="Reproductive-health data is sensitive. These are the controls built into SheCare, and the choices you can change at any time." />
      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading title="What we never do" />
            <CheckList
              items={[
                'Sell, rent or share your health records for advertising.',
                'Load advertising or third-party tracking scripts in the signed-in app.',
                'Save an estimate as one of your confirmed records.',
                'Infer pregnancy, a condition or a life stage from your entries.',
                'Put health details in email subject lines or previews.',
                'Give support staff default access to your health records.',
              ]}
            />
          </div>
          <div>
            <SectionHeading title="What you control" />
            <CheckList
              items={[
                'Purpose-by-purpose consent (analytics, research, education assistant, marketing email), with a full history of your choices.',
                'A list of signed-in devices — sign out one or all.',
                'Full export of your data (machine-readable and human-readable), with status you can follow.',
                'Account deletion with a short grace period to change your mind, then permanent removal.',
                'A log of any staff access within an audited privacy request.',
              ]}
            />
          </div>
        </div>
      </Section>
      <Section tone="sand">
        <Prose>
          <h2>How it is protected</h2>
          <ul>
            <li>Encrypted connections everywhere and encryption at rest; selected high-risk fields such as self-reported conditions, birth records and assistant conversations are additionally encrypted by the application.</li>
            <li>Passwords are hashed with Argon2id. Sessions are server-side, can be revoked instantly and expire after inactivity.</li>
            <li>Every request is checked for ownership. Another person’s record is simply “not found”.</li>
            <li>Files live in private storage and are only reachable through short-lived signed links after an ownership check.</li>
            <li>Edits and deletions are written to an append-only audit trail that records which fields changed — never their values.</li>
          </ul>
          <h2>Compliance</h2>
          <p>We are completing jurisdiction-specific legal review (including GDPR / UK GDPR for special-category data) before collecting real health data in each market. SheCare does not claim HIPAA compliance.</p>
        </Prose>
      </Section>
    </>
  );
}

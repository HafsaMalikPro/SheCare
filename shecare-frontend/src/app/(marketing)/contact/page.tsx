import type { Metadata } from 'next';
import { PageIntro, Section } from '@/components/marketing/blocks';
import { ContactForm } from './contact-form';

export const metadata: Metadata = { title: 'Contact', alternates: { canonical: '/contact' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="Contact" title="Get in touch" lead="Questions about SheCare, privacy or partnerships. Please don’t include health details — and for anything urgent, contact a healthcare service." />
      <Section>
        <ContactForm />
      </Section>
    </>
  );
}

import type { Metadata } from 'next';
import { PageIntro, Prose, Section } from '@/components/marketing/blocks';

export const metadata: Metadata = { title: 'Medical disclaimer', alternates: { canonical: '/medical-disclaimer' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="Medical disclaimer" title="Information and record-keeping — not medical advice" lead="Please read this before relying on anything you see in SheCare." />
      <Section>
        <Prose>
          <p>SheCare helps you record, organise and export your own health information and read clinically reviewed educational content. It does <strong>not</strong> diagnose, treat, cure or prevent any condition, and it is not a substitute for advice from a qualified healthcare professional.</p>
          <h2>Estimates</h2>
          <p>Estimated periods are calculated only from what you record. They are ranges with stated uncertainty and can be wrong. <strong>SheCare is not a contraceptive method and must not be used to plan or avoid pregnancy.</strong></p>
          <h2>Conditions and life stages</h2>
          <p>SheCare never decides whether you have PCOS, infertility, a pregnancy, a pregnancy loss, menopause or any other condition. Anything in your profile is what you chose to report.</p>
          <h2>Medications</h2>
          <p>Medication records are for organisation only. SheCare never recommends starting, stopping or changing a medication or dose.</p>
          <h2>Emergencies</h2>
          <p>If you think you may need urgent care — for example severe pain, very heavy bleeding, fainting, chest pain, difficulty breathing, or thoughts of harming yourself — contact your local emergency number or an urgent-care service immediately.</p>
        </Prose>
      </Section>
    </>
  );
}

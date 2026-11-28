import type { Metadata } from 'next';
import { CTA } from '@/components/marketing/blocks';
import { FeatureHighlights, LandingHero, LifeStages, PrivacySplit, ProductShowcase } from '@/components/marketing/landing';

export const metadata: Metadata = { title: { absolute: 'SheCare — One App. Every Stage of Her Life.' }, alternates: { canonical: '/' } };

export default function HomePage() {
  return (
    <>
      <LandingHero />
      <LifeStages />
      <FeatureHighlights />
      <ProductShowcase />
      <PrivacySplit />
      <CTA title="Start your record today" body="Free to start and free to keep your history. Every sensitive question in setup is optional." />
    </>
  );
}

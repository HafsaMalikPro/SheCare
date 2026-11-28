import type { Metadata } from 'next';
import { STAGES, StagePage } from '../stage-pages';

const content = STAGES['pregnancy'];
export const metadata: Metadata = { title: content.eyebrow, description: content.lead, alternates: { canonical: '/pregnancy' }, openGraph: { title: content.title, description: content.lead } };

export default function Page() {
  return <StagePage content={content} />;
}

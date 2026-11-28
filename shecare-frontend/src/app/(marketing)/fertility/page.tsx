import type { Metadata } from 'next';
import { STAGES, StagePage } from '../stage-pages';

const content = STAGES['fertility'];
export const metadata: Metadata = { title: content.eyebrow, description: content.lead, alternates: { canonical: '/fertility' }, openGraph: { title: content.title, description: content.lead } };

export default function Page() {
  return <StagePage content={content} />;
}

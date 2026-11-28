import { Bell, BookOpenCheck, CalendarRange, ClipboardList, FileDown, FolderLock, Import, Pill, ShieldCheck, Sparkles, Stethoscope, Waypoints } from 'lucide-react';
import type { Metadata } from 'next';
import { CTA, FeatureGrid, PageIntro, Section } from '@/components/marketing/blocks';

export const metadata: Metadata = { title: 'Features', description: 'Everything SheCare can do, and what stays free.', alternates: { canonical: '/features' } };

export default function Page() {
  return (
    <>
      <PageIntro eyebrow="Features" title="Everything in one private record" lead="Core tracking, your history, export and privacy controls are free. Optional premium conveniences never limit access to your own data." />
      <Section>
        <FeatureGrid
          items={[
            { icon: <Waypoints className="h-5 w-5" />, title: 'Continuous health timeline', body: 'Every record type in one chronological view with filters, search and visible edit history.' },
            { icon: <CalendarRange className="h-5 w-5" />, title: 'Cycle calendar', body: 'Confirmed periods, flow and spotting — and clearly separate estimated windows. The month view is always free.' },
            { icon: <Sparkles className="h-5 w-5" />, title: 'Transparent estimates', body: 'Range, confidence, method version, last calculated time and a “not enough data” state when it isn’t reliable.' },
            { icon: <ClipboardList className="h-5 w-5" />, title: 'Smart quick logging', body: 'Favourites, custom symptoms, templates, several entries per day, backdating and optional notes.' },
            { icon: <FileDown className="h-5 w-5" />, title: 'Doctor-ready reports', body: 'PDF or CSV by date range and category, with a preview and caveats section.' },
            { icon: <Stethoscope className="h-5 w-5" />, title: 'Life-stage workspaces', body: 'PCOS, fertility signals, pregnancy episodes, postpartum recovery and perimenopause.' },
            { icon: <Pill className="h-5 w-5" />, title: 'Medications & appointments', body: 'Schedules, taken/skipped logs, clinicians and the questions you want to ask.' },
            { icon: <FolderLock className="h-5 w-5" />, title: 'Private documents', body: 'Upload letters and results to private storage. Files are checked before they are available.' },
            { icon: <Import className="h-5 w-5" />, title: 'Bring your history', body: 'Import periods and symptoms from a CSV with a preview, column mapping and duplicate detection.' },
            { icon: <ShieldCheck className="h-5 w-5" />, title: 'Privacy Control Center', body: 'Consent ledger, sessions, data map, subprocessors, export and deletion with status.' },
            { icon: <Bell className="h-5 w-5" />, title: 'Reminders you control', body: 'Email or in-app, per category, with quiet hours and a daily cap. Off until you turn them on.' },
            { icon: <BookOpenCheck className="h-5 w-5" />, title: 'Reviewed education', body: 'Articles with sources, reviewer credentials, review date and version.' },
          ]}
        />
      </Section>
      <CTA title="Try it free" body="No credit card. No upgrade prompts while you log." />
    </>
  );
}

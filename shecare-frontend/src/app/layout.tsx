import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import './globals.css';

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'SheCare — One App. Every Stage of Her Life.', template: '%s · SheCare' },
  description: 'A private, connected women’s health record: cycles, symptoms, PCOS, fertility, pregnancy, postpartum and menopause — with estimates that explain their uncertainty and reports you can take to appointments.',
  applicationName: 'SheCare',
  openGraph: { type: 'website', siteName: 'SheCare', title: 'SheCare — One App. Every Stage of Her Life.', description: 'Private, connected women’s health records across every life stage.' },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#6A3FC0', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <a href="#main" className="sr-only z-[100] rounded-full bg-sage-700 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

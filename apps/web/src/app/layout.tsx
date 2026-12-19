import '@fontsource-variable/plus-jakarta-sans';
import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Toaster } from '@/components/ui/toaster';

export const metadata: Metadata = {
  title: { default: 'Masi Abhi Admin', template: '%s · Masi Abhi Admin' },
  description: 'Masi Abhi — verification, placements, dispatch, payments and safety.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}

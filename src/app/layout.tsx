import type { Metadata } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

// One family. Display type uses Archivo's width axis at its widest (125); body stays at 100.
const sans = Archivo({ variable: '--font-sans', subsets: ['latin'], axes: ['wdth'] });

export const metadata: Metadata = {
  title: 'Glowleaf creator outreach',
  description: 'Upload a creator roster; every creator gets an offer and the manager gets one summary.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from 'next';
import { Schibsted_Grotesk } from 'next/font/google';
import './globals.css';

const sans = Schibsted_Grotesk({ variable: '--font-sans', subsets: ['latin'] });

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

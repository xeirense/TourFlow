import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

// latin-ext carries the Azerbaijani letters (ə, ğ, ı, ş …)
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap',
});

// Offer codes, timestamps and PIN digits
const mono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'TourFlow', template: '%s — TourFlow' },
  description: 'Turizm agentlikləri üçün sürətli, peşəkar tur təklifi yaratma sistemi',
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="az" className={`${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

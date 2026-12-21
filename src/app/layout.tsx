import type { Metadata } from 'next';
import { DM_Sans, Outfit } from 'next/font/google';
import { AppProviders } from '@/context/AppProviders';
import { appConfig } from '@/config/env';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-outfit',
  display: 'swap',
});

const siteTitle = `${appConfig.appName} — Eyewear & Prescription Glasses`;
const siteDescription =
  'Shop prescription eyeglasses, sunglasses, and blue light frames with custom optical lenses.';

export const metadata: Metadata = {
  metadataBase: new URL(appConfig.appUrl),
  title: siteTitle,
  description: siteDescription,
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    type: 'website',
    siteName: appConfig.appName,
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${dmSans.variable} ${outfit.variable}`}
    >
      <body className="min-h-screen bg-white text-gray-900 antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}

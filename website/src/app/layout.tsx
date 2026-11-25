import type { Metadata } from 'next';
import { Urbanist, Doto } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';

const urbanist = Urbanist({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-urbanist',
  weight: ['400', '500', '600', '700', '800'],
});

const doto = Doto({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-doto',
  weight: ['400', '600', '800'],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://cadence-circadian.app';

export const metadata: Metadata = {
  title: {
    default: 'Cadence — Circadian Scheduling for High Output Without Burnout',
    template: '%s | Cadence',
  },
  description:
    'Cadence aligns your daily tasks with your biological energy curve. Deep focus during morning peaks, admin in the afternoon dip. Built Android-first, works without any wearable.',
  keywords: [
    'circadian rhythm scheduler',
    'biological energy planner',
    'chronotype planner',
    'time blocking app android',
    'deep work focus optimizer',
    'productivity without burnout',
  ],
  authors: [{ name: 'Cadence Team' }],
  metadataBase: new URL(siteUrl),
  openGraph: {
    title: 'Cadence — Schedule Your Day Around Biological Energy',
    description:
      'Stop fighting the 2 PM crash. Cadence predicts your daily peaks and dips, placing deep work where your brain is sharpest. Works 100% without a wearable.',
    url: siteUrl,
    siteName: 'Cadence',
    type: 'website',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Cadence — Circadian Scheduling for Android',
    description:
      'Plan around your natural energy curve. Deep work in peak hours, admin in the slump. Works without a wearable.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Cadence',
  applicationCategory: 'ProductivityApplication',
  operatingSystem: 'Android',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
    description: 'Free during Beta',
  },
  description:
    'A mobile-first scheduling assistant that calculates your circadian rhythm and allocates tasks according to personal biological focus peaks and recovery windows.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${urbanist.variable} ${doto.variable}`} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-screen flex flex-col font-sans selection:bg-cadence-deep/30 selection:text-cadence-deep">
        <ThemeProvider>
          <Header />
          <main className="flex-1" id="main-content">
            {children}
          </main>
          <Footer />
        </ThemeProvider>
      </body>
    </html>
  );
}


import type { Metadata } from 'next';
import { Inter, Source_Serif_4 } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const serif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-serif',
  display: 'swap',
});

const TITLE = 'Devin Le | Real Estate Underwriting and Development Finance';
const DESCRIPTION =
  'Devin Le underwrites real estate development and builds models you can test: a live capital stack of an Austin multifamily development, a JV equity waterfall, and a record of deals from Bercy Chen Studio and Project Destined. Economics at UT Austin.';

export const metadata: Metadata = {
  metadataBase: new URL('https://www.devinleatx.com'),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    'Devin Le',
    'Real estate private equity',
    'Real estate development',
    'Underwriting',
    'Capital stack',
    'Equity waterfall',
    'UT Austin',
  ],
  authors: [{ name: 'Devin Le' }],
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: 'profile',
    locale: 'en_US',
    siteName: 'Devin Le',
    images: [
      {
        url: '/og-card.png',
        width: 1200,
        height: 630,
        alt: 'Devin Le: real estate underwriting and development finance',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/og-card.png'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: 'Devin Le',
    affiliation: {
      '@type': 'CollegeOrUniversity',
      name: 'The University of Texas at Austin',
    },
    email: 'leanhtuan140803@gmail.com',
    telephone: '(737) 216-3281',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Austin',
      addressRegion: 'TX',
      addressCountry: 'US',
    },
    url: 'https://www.devinleatx.com',
    sameAs: ['https://linkedin.com/in/devinle14/'],
    knowsAbout: [
      'Real estate development',
      'Real estate private equity',
      'Underwriting',
      'Capital stack structuring',
      'Equity waterfalls',
      'Financial modeling',
    ],
  };

  return (
    <html lang="en" className={`${inter.variable} ${serif.variable}`}>
      <head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </head>
      <body className="font-sans antialiased">
        {children}
      </body>
    </html>
  );
}

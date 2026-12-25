import type { Metadata } from 'next';
import { Source_Serif_4 } from 'next/font/google';
import PEApp from '@/components/waterfall-pe/PEApp';

const serif = Source_Serif_4({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-serif', display: 'swap' });

export const metadata: Metadata = {
  title: 'The Skyline: an equity distribution waterfall | Devin Le',
  description: 'Equity distribution waterfall for a sample deal: LP and GP cash by tier, with a sale price you can drag to see where each hurdle clears.',
};

export default function WaterfallInstitutionalPage() {
  return (
    <div className={serif.variable}>
      <PEApp />
    </div>
  );
}

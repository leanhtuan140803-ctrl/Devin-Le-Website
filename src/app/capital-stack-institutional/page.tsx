import type { Metadata } from 'next';
import { Source_Serif_4 } from 'next/font/google';
// The Cross Section capital stack page.
import CrossApp from '@/components/capital-stack-cross/CrossApp';

const serif = Source_Serif_4({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-serif', display: 'swap' });

export const metadata: Metadata = {
  title: 'Capital Stack Comparison | Devin Le',
  description: 'Institutional capital stack comparison: debt and equity layers, cost of capital, lender covenant and sensitivity across structures.',
};

export default function CapitalStackInstitutionalPage() {
  return (
    <div className={serif.variable}>
      <CrossApp />
    </div>
  );
}

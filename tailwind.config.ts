import type { Config } from 'tailwindcss';

// House palette, shared with the exhibits: navy ink on white paper, light blue for investor equity, gold as the only
// accent. The exhibits set their own tokens as CSS variables; these are for anything set with utility classes.
const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        ink: '#0F1B2D',
        navy: '#051E42',
        steel: '#324E76',
        sky: '#5391CC',
        'sky-ink': '#2A669F',
        gold: '#B08A3E',
        'gold-ink': '#85672B',
        rule: '#DDE3EA',
        'rule-2': '#C3CDD8',
        muted: '#5D6B7C',
      },
      fontFamily: {
        serif: ['var(--font-serif)', 'Source Serif 4', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;

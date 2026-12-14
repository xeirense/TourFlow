import type { Config } from 'tailwindcss';

// TourFlow design system (see docs/design-system.md)
//  ink     → #0B0F17 navy-black: sidebar, dark headers, primary buttons
//  canvas  → #EEF1F5 cool grey-blue page background; cards are white on it
//  brand   → #0051D5 cobalt accent: active states, links, key calls to action
//  success / warning / info → offer & team statuses only, never decoration
//  red     → only for destructive actions and errors
const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        ink: {
          DEFAULT: '#0B0F17',
          soft:    '#181C24',
          line:    '#232836',
        },
        canvas: '#EEF1F5',
        brand: {
          50:  '#EEF2FF',
          100: '#DBE1FF',
          200: '#B4C5FF',
          300: '#86A2F7',
          400: '#4F78EA',
          500: '#1F5FE0',
          600: '#0051D5',
          700: '#0043B0',
          800: '#00368D',
          900: '#002A78',
          950: '#00174B',
        },
        success: { DEFAULT: '#0F766E', soft: '#CCFBF1', ink: '#115E59' },
        warning: { DEFAULT: '#B45309', soft: '#FEF3C7', ink: '#92400E' },
        info:    { DEFAULT: '#0369A1', soft: '#E0F2FE', ink: '#075985' },
      },
      borderRadius: {
        card: '16px',
      },
      boxShadow: {
        card: '0 2px 8px rgba(11, 15, 23, 0.04)',
        lift: '0 8px 24px rgba(11, 15, 23, 0.08)',
      },
      transitionDuration: {
        state: '120ms',
      },
    },
  },
  plugins: [],
};

export default config;

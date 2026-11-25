import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/content/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // App Theme tokens
        moonlight: {
          bg: '#111510',
          surface: '#182017',
          surfaceMuted: '#222C20',
          border: 'rgba(255, 255, 255, 0.08)',
          borderSubtle: 'rgba(255, 255, 255, 0.04)',
          text: '#FAF8F5',
          muted: '#9EAA98',
        },
        daylight: {
          bg: '#FAF8F5',
          surface: '#FFFFFF',
          surfaceMuted: '#EFECE6',
          border: 'rgba(0, 0, 0, 0.08)',
          borderSubtle: 'rgba(0, 0, 0, 0.04)',
          text: '#161C14',
          muted: '#5C6657',
        },
        // Cadence Activity Accents
        cadence: {
          deep: '#38E1B0',     // Emerald Cyan
          creative: '#EBB195', // Warm Terracotta
          learning: '#F2CC68', // Sunflower Amber
          exercise: '#F87171', // Coral Red
          recovery: '#A4D991', // Mint Leaf
          meals: '#E2B857',    // Golden Ochre
          admin: '#C9BCEB',    // Soft Lavender
          personal: '#D885A3', // Dusty Rose
        },
      },
      fontFamily: {
        sans: ['var(--font-urbanist)', 'system-ui', 'sans-serif'],
        doto: ['var(--font-doto)', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.6s ease-out forwards',
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;


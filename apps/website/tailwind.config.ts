import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        slate: {50:'#faf9f6',100:'#f4f1ea',200:'#e6e3dc',300:'#cfcbc2',400:'#a5a196',500:'#827e75',600:'#635f57',700:'#45423d',800:'#272629',900:'#171719',950:'#0b0b0c'},
        navy: {
          DEFAULT: '#09090A',
          50: '#1A2347',
          100: '#151D3D',
          200: '#111112',
          300: '#0E142E',
          400: '#09090A',
          500: '#080C1D',
        },
        cyan: {
          DEFAULT: '#C8B184',
          400: '#33ECFF',
          500: '#C8B184',
          600: '#00B8D4',
          700: '#816934',
        },
        violet: {
          DEFAULT: '#B69B66',
          400: '#C8B184',
          500: '#B69B66',
          600: '#816934',
        },
        silver: {
          DEFAULT: '#F4F1EA',
          muted: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Space Grotesk', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 30px -5px rgba(200, 177, 132, 0.25)',
        'glow-violet': '0 0 30px -5px rgba(182, 155, 102, 0.3)',
        card: '0 8px 32px rgba(5, 8, 22, 0.45)',
      },
      animation: {
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 24s linear infinite',
        float: 'float 6s ease-in-out infinite',
        wave: 'wave 1.4s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        wave: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
    },
  },
  plugins: [],
};

export default config;

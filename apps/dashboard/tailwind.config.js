/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    '../../packages/design-system/src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        slate: {50:'#faf9f6',100:'#f4f1ea',200:'#e6e3dc',300:'#cfcbc2',400:'#a5a196',500:'#827e75',600:'#635f57',700:'#45423d',800:'#272629',900:'#171719',950:'#0b0b0c'},
        brand: {
          navy: '#09090A',
          space: '#111112',
          card: '#19191B',
          elevated: '#232325',
          cyan: '#C8B184',
          violet: '#B69B66',
          silver: '#F4F1EA',
        },
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', '"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
      keyframes: {
        wave: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
        glow: {
          '0%, 100%': { boxShadow: '0 0 14px rgba(200, 177, 132, 0.25)' },
          '50%': { boxShadow: '0 0 28px rgba(200, 177, 132, 0.55)' },
        },
      },
      animation: {
        wave: 'wave 1.2s ease-in-out infinite',
        glow: 'glow 2.4s ease-in-out infinite',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};

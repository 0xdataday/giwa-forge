/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#05070D',
          900: '#0A0E18',
          800: '#10162A',
          700: '#182038',
          600: '#232D4B',
        },
        ember: {
          300: '#FFB47A',
          400: '#FF9A4D',
          500: '#FF8A3D',
          600: '#E8701F',
        },
        mist: {
          100: '#E8ECF8',
          300: '#B2BBD6',
          500: '#7C87A8',
          700: '#4B5575',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        sans: ['"DM Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
}

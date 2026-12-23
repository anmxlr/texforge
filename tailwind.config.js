/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eefcf4',
          100: '#d6f7e3',
          200: '#b0eecc',
          300: '#7cdcae',
          400: '#47c48a',
          500: '#22a86e',
          600: '#148757',
          700: '#116b47',
          800: '#10553a',
          900: '#0e4630',
        },
      },
    },
  },
  plugins: [],
};

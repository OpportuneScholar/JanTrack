/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eefbf7',
          100: '#d5f5ec',
          200: '#aeead9',
          300: '#79d8c1',
          400: '#43bda4',
          500: '#22a08a',
          600: '#14806f',
          700: '#0f665b',
          800: '#10514a',
          900: '#0f433e',
          950: '#062621',
        },
        navy: {
          50: '#f4f6fa',
          100: '#e6eaf2',
          200: '#cbd4e3',
          300: '#a3b1c9',
          400: '#7387a8',
          500: '#52698d',
          600: '#405374',
          700: '#35445f',
          800: '#2f3b51',
          900: '#0f172a',
          950: '#0a1020',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.06)',
        lift: '0 10px 30px -12px rgba(15, 23, 42, 0.25)',
      },
    },
  },
  plugins: [],
};

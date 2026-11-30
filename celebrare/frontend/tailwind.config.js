/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#070E24',
          900: '#0B1533',
          800: '#15224A',
          700: '#243568',
        },
        brand: {
          50: '#F3F2FF',
          100: '#E5E3FF',
          200: '#CEC9FE',
          500: '#6355F5',
          600: '#5040E6',
          700: '#4132C4',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        soft: '0 10px 35px -12px rgba(11, 21, 51, 0.08)',
        card: '0 1px 3px rgba(11, 21, 51, 0.05), 0 8px 24px -6px rgba(11, 21, 51, 0.06)',
        float: '0 20px 50px -12px rgba(11, 21, 51, 0.18)',
      },
      keyframes: {
        fadeSlideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-slide-up': 'fadeSlideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      animation: {
        'pulse-ring': 'pulseRing 1.8s cubic-bezier(0.24, 0, 0.38, 1) infinite',
        'patch-flash': 'patchFlash 1.4s ease-out',
      },
      keyframes: {
        pulseRing: {
          '0%': { transform: 'scale(0.95)', opacity: '0.8' },
          '70%': { transform: 'scale(1.18)', opacity: '0' },
          '100%': { transform: 'scale(1.18)', opacity: '0' },
        },
        patchFlash: {
          '0%': { backgroundColor: 'rgba(245, 158, 11, 0.45)', borderColor: 'rgb(245, 158, 11)' },
          '100%': { backgroundColor: 'transparent', borderColor: 'rgba(51, 65, 85, 0.8)' },
        },
      },
    },
  },
  plugins: [],
};

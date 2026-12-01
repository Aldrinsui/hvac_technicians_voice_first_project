/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        paper: {
          DEFAULT: '#F4F1EA',
          card: '#FCFBF8',
          well: '#EAE6DC',
          border: '#D5CFC2',
        },
        ink: {
          DEFAULT: '#1D232A',
          muted: '#57606A',
          subtle: '#76808B',
        },
        copper: {
          DEFAULT: '#B85627',
          soft: '#F5E9E2',
        },
        sage: {
          DEFAULT: '#2D6A4F',
          soft: '#E6F0EB',
        },
        steel: {
          DEFAULT: '#2B5B84',
          soft: '#E7EFF6',
        },
        ochre: {
          DEFAULT: '#9A6B16',
          soft: '#F6EFE0',
        },
        rust: {
          DEFAULT: '#A63A3A',
          soft: '#F6E7E7',
        },
      },
      animation: {
        'pulse-ring': 'pulseRing 1.9s cubic-bezier(0.24, 0, 0.38, 1) infinite',
        'patch-flash': 'patchFlash 1.4s ease-out',
      },
      keyframes: {
        pulseRing: {
          '0%': { transform: 'scale(0.96)', opacity: '0.65' },
          '75%': { transform: 'scale(1.24)', opacity: '0' },
          '100%': { transform: 'scale(1.24)', opacity: '0' },
        },
        patchFlash: {
          '0%': { backgroundColor: 'rgba(184, 86, 39, 0.22)', borderColor: 'rgb(184, 86, 39)' },
          '100%': { backgroundColor: '#FCFBF8', borderColor: '#D5CFC2' },
        },
      },
    },
  },
  plugins: [],
};

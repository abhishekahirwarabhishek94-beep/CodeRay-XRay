/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0B0F19',
        panel: '#0F1624',
        surface: '#111827',
        border: '#1E293B',
        stack: '#38BDF8',
        heap: '#10B981',
        amberGlow: '#F59E0B',
        fault: '#EF4444',
      },
      fontFamily: {
        mono: [
          'JetBrains Mono',
          'Fira Code',
          'Cascadia Code',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace',
        ],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      keyframes: {
        leakPulse: {
          '0%, 100%': {
            boxShadow: '0 0 0 0 rgba(239, 68, 68, 0.45)',
            borderColor: 'rgba(239, 68, 68, 0.95)',
          },
          '50%': {
            boxShadow: '0 0 18px 2px rgba(239, 68, 68, 0.35)',
            borderColor: 'rgba(248, 113, 113, 0.6)',
          },
        },
        dashFlow: {
          to: {
            strokeDashoffset: '-24',
          },
        },
      },
      animation: {
        'leak-pulse': 'leakPulse 1.8s ease-in-out infinite',
        'dash-flow': 'dashFlow 1.2s linear infinite',
      },
    },
  },
  plugins: [],
};

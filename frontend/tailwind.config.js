/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#101010',
        panel: '#1d1d1d',
        bar: '#181818',
        field: '#2a2a2a',
        raised: '#262626',
        hover: '#333333',
        line: '#2f2f2f',
        line2: '#383838',
        line3: '#4a4a4a',
        ink: '#e6e6e6',
        muted: '#a8a8a8',
        faint: '#8a8a8a',
        mint: { DEFAULT: '#4b9cf5', hover: '#74b3f8' },
        sel: '#3a3a3a',
        capblock: '#7b1f7a',
        vclip: '#0f5a73',
        mclip: '#2f6b45',
        danger: '#ff6b6b',
      },
      fontFamily: { sans: ['Inter UI', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0e0e11',
        panel: '#16161a',
        bar: '#141418',
        field: '#1f1f25',
        raised: '#1f1f25',
        hover: '#26262c',
        line: '#26262c',
        line2: '#2c2c33',
        line3: '#3a3a42',
        ink: '#ececf1',
        muted: '#a1a1aa',
        faint: '#8b8b94',
        mint: { DEFAULT: '#3ee0b5', hover: '#7debcd' },
        sel: '#2a2a32',
        capblock: '#7a3b52',
        vclip: '#1d4a5a',
        mclip: '#3b2f5c',
        danger: '#ff6b6b',
      },
      fontFamily: { sans: ['Inter UI', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
};

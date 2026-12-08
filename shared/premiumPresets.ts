// Premium caption presets (canvas renderer). All sizes are relative:
// font size = % of frame width, everything else in em, so a preset looks the
// same at any resolution. Shared by the browser preview and the Node export.

export type Fill = { type: 'solid'; color: string } | { type: 'gradient'; stops: [number, string][] };

export type Preset = {
  id: string;
  name: string;
  font: string; // family key, e.g. 'Montserrat' (see FONT_FILES)
  weight: number;
  /** Use the italic file of font+weight (e.g. 'Montserrat 900i'). */
  italic?: boolean;
  sizePctOfWidth: number;
  case: 'none' | 'upper';
  tracking: number; // em
  fill: Fill;
  stroke?: { widthEm: number; color: string };
  shadows?: { x: number; y: number; blur: number; color: string }[]; // em
  glow?: { color: string; layers: number[] }; // blur radii in em
  box?: { color: string; radiusEm: number; padEm: [number, number]; borderColor?: string; frost?: boolean };
  active: { color?: string; pill?: { color: string; text: string; radiusEm: number }; scale?: number; liftEm?: number };
  upcomingOpacity?: number;
  /** Not-yet-spoken words keep the full-strength shadow (only the text is dimmed). */
  upcomingShadowFull?: boolean;
  keyword?: { font?: string; weight?: number; italic?: boolean; sizeMul?: number; color?: string; stroke?: { widthEm: number; color: string } };
  layout?: 'normal' | 'duo';
  duo?: { font: string; weight: number; italic?: boolean; sizeMul: number; color: string; tracking: number };
  rotateDeg?: number;
  entrance: { type: 'spring-pop' | 'fade-up' | 'blur-in' | 'none'; staggerMs: number; durationMs: number; overshoot: number };
  /** Background colour used for the style tile (not drawn on video). */
  tileBg?: string;
};

/** Every font+weight(+italic) maps to one registered family (one static file). */
export const FONT_FILES: Record<string, string> = {
  'Montserrat 800': 'VSP Montserrat 800',
  'Montserrat 900': 'VSP Montserrat 900',
  'Poppins 600': 'VSP Poppins 600',
  'Poppins 700': 'VSP Poppins 700',
  'Poppins 800': 'VSP Poppins 800',
  'Montserrat 800i': 'VSP Montserrat 800i',
  'Montserrat 900i': 'VSP Montserrat 900i',
  'Poppins 900i': 'VSP Poppins 900i',
  'Anton 400': 'VSP Anton 400',
  'Bebas Neue 400': 'VSP Bebas Neue 400',
  'Instrument Serif 400i': 'VSP Instrument Serif 400i',
  'Archivo Black 400': 'VSP Archivo Black 400',
  'Inter 500': 'VSP Inter 500',
  'Inter 600': 'VSP Inter 600',
  'Inter 700': 'VSP Inter 700',
  'Tinos 400': 'VSP Tinos 400',
  'Tinos 400i': 'VSP Tinos 400i',
  'Tinos 700': 'VSP Tinos 700',
  'Tinos 700i': 'VSP Tinos 700i',
  'Gelasio 400': 'VSP Gelasio 400',
};
export const TAMIL_FAMILY = 'VSP Noto Sans Tamil 700';
export const PREMIUM_FONT_CHOICES = Object.keys(FONT_FILES);

export function familyFor(font: string, weight: number, italic = false): string {
  return FONT_FILES[`${font} ${weight}${italic ? 'i' : ''}`] || FONT_FILES[`${font} ${weight}`] || 'VSP Inter 700';
}

const softShadow = [
  { x: 0, y: 0.04, blur: 0, color: 'rgba(0,0,0,0.35)' },
  { x: 0, y: 0.08, blur: 0.28, color: 'rgba(0,0,0,0.6)' },
];
const pop = { type: 'spring-pop' as const, staggerMs: 40, durationMs: 180, overshoot: 1.7 };

export const PREMIUM_PRESETS: Preset[] = [
  {
    id: 'spotlight', name: 'Spotlight', font: 'Montserrat', weight: 800, sizePctOfWidth: 8.3, case: 'none', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' }, shadows: softShadow,
    active: { pill: { color: '#3ee0b5', text: '#062a20', radiusEm: 0.22 }, scale: 1.08 }, entrance: pop, tileBg: '#2b3440',
  },
  {
    id: 'editorial', name: 'Editorial', font: 'Inter', weight: 700, sizePctOfWidth: 7.4, case: 'none', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' },
    shadows: [{ x: 0, y: 0.05, blur: 0.08, color: 'rgba(0,0,0,0.6)' }],
    keyword: { font: 'Instrument Serif', weight: 400, italic: true, sizeMul: 1.6, color: '#f6e7c9', stroke: { widthEm: 0.012, color: '#000000' } },
    active: { liftEm: 0.1 }, upcomingOpacity: 0.92, entrance: { type: 'fade-up', staggerMs: 40, durationMs: 220, overshoot: 0 }, tileBg: '#3b2e2a',
  },
  {
    id: 'hype', name: 'Hype', font: 'Anton', weight: 400, sizePctOfWidth: 12.1, case: 'upper', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' }, stroke: { widthEm: 0.2, color: '#000000' }, rotateDeg: -2,
    active: { color: '#ffd60a', scale: 1.14 }, entrance: { ...pop, overshoot: 2.2 }, tileBg: '#1f2a2a',
  },
  {
    id: 'karaoke', name: 'Karaoke sweep', font: 'Poppins', weight: 800, sizePctOfWidth: 8.0, case: 'none', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' }, shadows: softShadow, upcomingOpacity: 0.75, upcomingShadowFull: true, stroke: { widthEm: 0.023, color: '#000000' },
    active: { scale: 1.07 }, entrance: { type: 'none', staggerMs: 0, durationMs: 0, overshoot: 0 }, tileBg: '#2e2638',
  },
  {
    id: 'glass', name: 'Glass card', font: 'Poppins', weight: 600, sizePctOfWidth: 6.9, case: 'none', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' },
    box: { color: 'rgba(14,14,18,0.8)', radiusEm: 0.55, padEm: [0.65, 0.46], borderColor: 'rgba(255,255,255,0.38)', frost: true },
    active: { color: '#3ee0b5' }, entrance: { type: 'fade-up', staggerMs: 30, durationMs: 200, overshoot: 0 }, tileBg: '#2a2f22',
  },
  {
    id: 'duo', name: 'Duo tone', font: 'Montserrat', weight: 900, sizePctOfWidth: 12.1, case: 'upper', tracking: 0,
    fill: { type: 'solid', color: '#ffffff' }, shadows: softShadow, layout: 'duo',
    duo: { font: 'Inter', weight: 700, sizeMul: 0.37, color: '#3ee0b5', tracking: 0.2 },
    active: { scale: 1.08 }, entrance: pop, tileBg: '#36302a',
  },
  {
    id: 'neon', name: 'Neon', font: 'Bebas Neue', weight: 400, sizePctOfWidth: 12.6, case: 'none', tracking: 0.04,
    fill: { type: 'solid', color: '#ecffff' }, glow: { color: '#00e5ff', layers: [0.06, 0.18, 0.42] }, upcomingOpacity: 0.35,
    active: { scale: 1.1 }, entrance: { type: 'fade-up', staggerMs: 40, durationMs: 200, overshoot: 0 }, tileBg: '#1c2333',
  },
  {
    id: 'golden', name: 'Golden gradient', font: 'Archivo Black', weight: 400, sizePctOfWidth: 8.7, case: 'upper', tracking: 0,
    fill: { type: 'gradient', stops: [[0, '#fff2a8'], [0.45, '#ffcf3f'], [1, '#ff9a1f']] },
    shadows: [{ x: 0, y: 0.09, blur: 0, color: '#1a0f00' }, { x: 0, y: 0.18, blur: 0.3, color: 'rgba(0,0,0,0.55)' }],
    active: { scale: 1.12, liftEm: 0.03 }, entrance: pop, tileBg: '#33262c',
  },
  {
    // Two-tier "viral reel" captions: small white line, big glowing yellow line, heavy italic caps, blur-in.
    id: 'viral', name: 'Viral', font: 'Montserrat', weight: 900, italic: true, sizePctOfWidth: 11.5, case: 'upper', tracking: -0.01,
    fill: { type: 'gradient', stops: [[0, '#fff7b0'], [0.45, '#ffd400'], [1, '#ffae00']] },
    glow: { color: 'rgba(255,196,0,0.7)', layers: [0.1, 0.34] },
    shadows: [{ x: 0, y: 0.05, blur: 0.12, color: 'rgba(0,0,0,0.55)' }],
    layout: 'duo', duo: { font: 'Montserrat', weight: 900, italic: true, sizeMul: 0.48, color: '#ffffff', tracking: 0 },
    active: { scale: 1.04 }, entrance: { type: 'blur-in', staggerMs: 70, durationMs: 220, overshoot: 0 }, tileBg: '#2a2418',
  },
];

export const presetById = (id: string) => PREMIUM_PRESETS.find((p) => p.id === id);

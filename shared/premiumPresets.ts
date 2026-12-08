// Premium caption presets (canvas renderer). All sizes are relative:
// font size = % of frame width, everything else in em, so a preset looks the
// same at any resolution. Shared by the browser preview and the Node export.

export type Fill = { type: 'solid'; color: string } | { type: 'gradient'; stops: [number, string][]; across?: boolean };

/** 'letters', 'rise' and 'type' animate letter by letter; their staggerMs is per letter. */
export type EntranceType = 'spring-pop' | 'fade-up' | 'blur-in' | 'slide' | 'bounce' | 'letters' | 'rise' | 'type' | 'none';
export const ENTRANCE_TYPES: EntranceType[] = ['spring-pop', 'fade-up', 'blur-in', 'slide', 'bounce', 'letters', 'rise', 'type', 'none'];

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
  box?: { color: string; radiusEm: number; padEm: [number, number]; borderColor?: string; frost?: boolean; tail?: boolean; /** widens as letters are typed */ grow?: boolean };
  active: { color?: string; pill?: { color: string; text: string; radiusEm: number }; scale?: number; liftEm?: number };
  upcomingOpacity?: number;
  /** Not-yet-spoken words keep the full-strength shadow (only the text is dimmed). */
  upcomingShadowFull?: boolean;
  keyword?: { font?: string; weight?: number; italic?: boolean; sizeMul?: number; color?: string; stroke?: { widthEm: number; color: string } };
  /** 'hero': one big word (emphasised or longest) with the words before it above and the words after it below. */
  layout?: 'normal' | 'duo' | 'hero';
  /** Hero layout: filled pill behind the words after the big one. */
  tag?: { color: string; text: string };
  /** Decoration drawn with the caption. */
  mark?: { type: 'select' | 'underline' | 'strike'; color: string };
  /** Movement that keeps going while the caption is on screen. */
  loop?: 'wave' | 'jitter';
  duo?: {
    font: string; weight: number; italic?: boolean; sizeMul: number; color: string; tracking: number;
    /** Small words go under the big ones instead of above. */
    below?: boolean;
    /** Part of the words that make the first line (default 0.6). A line break in the caption wins. */
    share?: number;
    keepCase?: boolean;
  };
  /** Huge outlined copy of the big words behind them. */
  ghost?: { color: string; scale: number };
  rotateDeg?: number;
  entrance: { type: EntranceType; staggerMs: number; durationMs: number; overshoot: number; /** typing cursor colour */ cursor?: string; /** typed letters tilt as they land */ tilt?: boolean; /** letters start spread apart */ spread?: boolean };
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
  'Special Elite 400': 'VSP Special Elite 400',
  'Unbounded 900': 'VSP Unbounded 900',
  'Caveat 700': 'VSP Caveat 700',
  'Nosifer 400': 'VSP Nosifer 400',
  'Patrick Hand 400': 'VSP Patrick Hand 400',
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

const anim = (type: EntranceType, staggerMs: number, durationMs: number) => ({ type, staggerMs, durationMs, overshoot: 1.7 });
const look = (id: string, name: string, font: string, weight: number, sizePctOfWidth: number, color: string, extra: Partial<Preset>): Preset => ({
  id, name, font, weight, sizePctOfWidth, case: 'none', tracking: 0, fill: { type: 'solid', color }, active: {}, entrance: pop, tileBg: '#15151b', ...extra,
});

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
  // Animated looks.
  look('select', 'Selected text', 'Inter', 700, 7.6, '#ffffff', { mark: { type: 'select', color: '#1597ef' }, entrance: anim('fade-up', 40, 220) }),
  look('typing', 'Typing cursor', 'Poppins', 700, 7.4, '#ffffff', { shadows: softShadow, entrance: { ...anim('type', 55, 1), cursor: '#ffd60a' }, tileBg: '#3a0a6a' }),
  look('tape', 'Jitter tape', 'Special Elite', 400, 8.4, '#ffffff', { box: { color: '#e50914', radiusEm: 0.08, padEm: [0.25, 0.08], grow: true }, glow: { color: 'rgba(255,0,0,0.35)', layers: [0.5] }, entrance: { ...anim('type', 110, 1), tilt: true } }),
  look('candy', 'Candy wave', 'Anton', 400, 10, '#ffb8f4', { glow: { color: '#ff2fd0', layers: [0.12, 0.4] }, loop: 'wave', entrance: anim('letters', 30, 220) }),
  look('riseup', 'Reveal up', 'Poppins', 700, 8, '#ff8a2a', { glow: { color: 'rgba(255,60,0,0.75)', layers: [0.2, 0.5] }, entrance: anim('rise', 35, 260) }),
  look('sliding', 'Sliding', 'Poppins', 600, 7.8, '#f4ff4a', { glow: { color: 'rgba(210,230,0,0.65)', layers: [0.18, 0.45] }, entrance: anim('slide', 110, 320) }),
  look('bouncy', 'Bouncy', 'Montserrat', 900, 8.6, '#d8ff7a', { italic: true, case: 'upper', glow: { color: 'rgba(120,230,0,0.6)', layers: [0.16, 0.45] }, entrance: anim('bounce', 110, 420) }),
  look('rainbow', 'Rainbow glow', 'Poppins', 700, 8.6, '#ffffff', { fill: { type: 'gradient', across: true, stops: [[0, '#d400ff'], [0.5, '#3b82ff'], [1, '#ff3df0']] }, glow: { color: 'rgba(170,60,255,0.7)', layers: [0.2, 0.5] }, entrance: anim('letters', 40, 260) }),
  look('softin', 'Letter blur', 'Montserrat', 900, 9, '#ffffff', { glow: { color: 'rgba(255,255,255,0.65)', layers: [0.15, 0.42] }, entrance: anim('letters', 45, 300) }),
  look('swash', 'Underlined', 'Montserrat', 900, 9.4, '#2ea8ff', { fill: { type: 'gradient', stops: [[0, '#bfe6ff'], [0.5, '#2ea8ff'], [1, '#0a5cd8']] }, shadows: softShadow, mark: { type: 'underline', color: '#7fd0ff' }, entrance: anim('rise', 30, 260) }),
  look('strike', 'Strike out', 'Inter', 600, 8, '#ff8f8f', { shadows: softShadow, mark: { type: 'strike', color: '#ff1a1a' }, entrance: anim('fade-up', 60, 220) }),
  look('bubble', 'Chat bubble', 'Inter', 500, 6.8, '#ffffff', { box: { color: '#1e9bf7', radiusEm: 0.75, padEm: [0.6, 0.3], tail: true }, entrance: anim('spring-pop', 40, 220), tileBg: '#101418' }),
  look('punchtag', 'Punch tag', 'Montserrat', 900, 12.5, '#ffd400', {
    italic: true, case: 'upper', layout: 'hero', duo: { font: 'Montserrat', weight: 800, sizeMul: 0.36, color: '#ffffff', tracking: 0 }, tag: { color: '#ffd400', text: '#1a1200' },
    fill: { type: 'gradient', stops: [[0, '#fff7b0'], [0.45, '#ffd400'], [1, '#ffae00']] }, glow: { color: 'rgba(255,196,0,0.6)', layers: [0.1, 0.34] }, entrance: anim('blur-in', 90, 260),
  }),
  look('pinktag', 'Pink tag', 'Montserrat', 900, 12.5, '#ff2f9e', {
    italic: true, case: 'upper', layout: 'hero', duo: { font: 'Montserrat', weight: 800, sizeMul: 0.36, color: '#ffffff', tracking: 0 }, tag: { color: '#ff2f9e', text: '#ffffff' },
    glow: { color: 'rgba(255,0,140,0.65)', layers: [0.12, 0.38] }, entrance: anim('slide', 90, 300),
  }),
  look('serifhero', 'Serif hero', 'Instrument Serif', 400, 15, '#ffffff', {
    italic: true, layout: 'hero', duo: { font: 'Bebas Neue', weight: 400, sizeMul: 0.34, color: '#ffffff', tracking: 0.04 },
    glow: { color: 'rgba(255,255,255,0.55)', layers: [0.1, 0.3] }, entrance: anim('blur-in', 100, 300),
  }),
  look('cinestack', 'Cinematic stack', 'Montserrat', 900, 12, '#ffee00', {
    layout: 'hero', tracking: -0.03, duo: { font: 'Montserrat', weight: 900, sizeMul: 0.85, color: '#ffffff', tracking: -0.03 },
    glow: { color: 'rgba(255,230,0,0.6)', layers: [0.1, 0.35] }, shadows: softShadow, entrance: anim('rise', 30, 280),
  }),
  look('inkscript', 'Bold and script', 'Montserrat', 900, 11.5, '#ff9a1f', {
    layout: 'hero', duo: { font: 'Instrument Serif', weight: 400, italic: true, sizeMul: 0.7, color: '#ffffff', tracking: 0 },
    glow: { color: 'rgba(255,130,0,0.65)', layers: [0.14, 0.4] }, entrance: anim('letters', 40, 260),
  }),
  look('redcall', 'Red call-out', 'Inter', 600, 13, '#ff1f2d', {
    layout: 'hero', case: 'upper', duo: { font: 'Inter', weight: 500, sizeMul: 0.48, color: '#ffffff', tracking: 0 },
    glow: { color: 'rgba(255,0,30,0.5)', layers: [0.2, 0.5] }, entrance: anim('spring-pop', 120, 260),
  }),
  look('superb', 'Superb', 'Unbounded', 900, 9, '#a98bff', {
    case: 'upper', layout: 'duo', duo: { font: 'Caveat', weight: 700, sizeMul: 0.95, color: '#ffffff', tracking: 0, below: true, share: 0.5, keepCase: true },
    fill: { type: 'gradient', stops: [[0, '#e4d8ff'], [0.55, '#a98bff'], [1, '#6a3df0']] }, glow: { color: 'rgba(110,60,255,0.75)', layers: [0.25, 0.7] }, entrance: { ...anim('type', 60, 1), tilt: true },
  }),
  look('bigghost', 'Big ghost', 'Unbounded', 900, 8, '#ffe6ff', {
    case: 'upper', layout: 'duo', duo: { font: 'Inter', weight: 500, italic: true, sizeMul: 0.45, color: '#ffffff', tracking: 0, below: true, keepCase: true },
    ghost: { color: 'rgba(255,255,255,0.4)', scale: 2.3 }, glow: { color: 'rgba(255,120,255,0.45)', layers: [0.2] }, entrance: anim('letters', 70, 300),
  }),
  look('dripping', 'Dripping', 'Nosifer', 400, 9.5, '#d90412', { case: 'upper', glow: { color: 'rgba(255,0,0,0.6)', layers: [0.3, 0.8] }, entrance: anim('letters', 90, 450) }),
  look('hookline', 'Hook line', 'Montserrat', 900, 10.5, '#b6ff1a', {
    italic: true, layout: 'duo', duo: { font: 'Inter', weight: 500, italic: true, sizeMul: 0.62, color: '#ffffff', tracking: 0.04, share: 0.5, keepCase: true },
    glow: { color: 'rgba(90,255,0,0.65)', layers: [0.15, 0.45] }, entrance: { ...anim('letters', 70, 320), spread: true },
  }),
  look('bouncestack', 'Bouncy stack', 'Montserrat', 900, 9, '#e4ff9a', {
    italic: true, case: 'upper', layout: 'duo', duo: { font: 'Inter', weight: 500, italic: true, sizeMul: 0.55, color: '#ffffff', tracking: 0, keepCase: true },
    glow: { color: 'rgba(140,220,0,0.55)', layers: [0.2, 0.55] }, entrance: anim('bounce', 120, 420),
  }),
  look('slidestack', 'Sliding stack', 'Poppins', 600, 9, '#f4ff4a', {
    layout: 'duo', duo: { font: 'Inter', weight: 600, sizeMul: 0.52, color: '#ffffff', tracking: 0, share: 0.5, keepCase: true },
    glow: { color: 'rgba(210,230,0,0.65)', layers: [0.18, 0.45] }, entrance: anim('slide', 180, 360),
  }),
  look('bluehero', 'Blue serif', 'Instrument Serif', 400, 15, '#6fd8ff', {
    italic: true, layout: 'hero', duo: { font: 'Inter', weight: 500, sizeMul: 0.3, color: '#ffffff', tracking: 0 },
    glow: { color: 'rgba(0,190,255,0.7)', layers: [0.12, 0.4] }, entrance: anim('blur-in', 250, 380),
  }),
  look('markertitle', 'Marker title', 'Anton', 400, 15, '#19b6ff', {
    case: 'upper', layout: 'duo', duo: { font: 'Patrick Hand', weight: 400, sizeMul: 0.45, color: '#ffffff', tracking: 0, below: true, share: 0.4, keepCase: true },
    fill: { type: 'gradient', across: true, stops: [[0, '#19a8ff'], [0.5, '#5ff2ff'], [1, '#19a8ff']] }, glow: { color: 'rgba(0,170,255,0.5)', layers: [0.2] }, entrance: anim('spring-pop', 60, 260),
  }),
];

export const presetById = (id: string) => PREMIUM_PRESETS.find((p) => p.id === id);

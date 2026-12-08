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
  /** Lean the big words to the right (for fonts without an italic file). */
  slant?: number;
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
  mark?: { type: 'select' | 'underline' | 'strike' | 'guides' | 'circle' | 'burst' | 'ribbon' | 'eyes'; color: string };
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
  'Great Vibes 400': 'VSP Great Vibes 400',
  'Playfair Display 700': 'VSP Playfair Display 700',
  'Playfair Display 700i': 'VSP Playfair Display 700i',
  'Russo One 400': 'VSP Russo One 400',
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

const edge = { widthEm: 0.045, color: 'rgba(0,0,0,0.85)' };
const halo = [{ x: 0, y: 0.05, blur: 0.22, color: 'rgba(0,0,0,0.75)' }];
const anim = (type: EntranceType, staggerMs: number, durationMs: number) => ({ type, staggerMs, durationMs, overshoot: 1.7 });
const look = (id: string, name: string, font: string, weight: number, sizePctOfWidth: number, color: string, extra: Partial<Preset>): Preset => ({
  id, name, font, weight, sizePctOfWidth, case: 'none', tracking: 0, fill: { type: 'solid', color }, active: {}, entrance: pop, tileBg: '#15151b',
  // A thin dark edge and shadow keep pale and glowing text readable on white walls. Boxed looks don't need it.
  ...(extra.box || extra.mark?.type === 'select' ? {} : { stroke: edge, shadows: halo }),
  ...extra,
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
  look('typing', 'Typing cursor', 'Poppins', 700, 7.4, '#ffffff', { entrance: { ...anim('type', 55, 1), cursor: '#ffd60a' }, tileBg: '#3a0a6a' }),
  look('tape', 'Jitter tape', 'Special Elite', 400, 8.4, '#ffffff', { box: { color: '#e50914', radiusEm: 0.08, padEm: [0.25, 0.08], grow: true }, glow: { color: 'rgba(255,0,0,0.35)', layers: [0.5] }, loop: 'jitter', entrance: { ...anim('type', 110, 1), tilt: true } }),
  look('candy', 'Candy wave', 'Anton', 400, 10, '#ffb8f4', { glow: { color: '#ff2fd0', layers: [0.12, 0.4] }, loop: 'wave', entrance: anim('letters', 30, 220) }),
  look('riseup', 'Reveal up', 'Poppins', 700, 8, '#ff8a2a', { glow: { color: 'rgba(255,60,0,0.75)', layers: [0.2, 0.5] }, entrance: anim('rise', 35, 260) }),
  look('sliding', 'Sliding', 'Poppins', 600, 7.8, '#f4ff4a', { glow: { color: 'rgba(210,230,0,0.65)', layers: [0.18, 0.45] }, entrance: anim('slide', 110, 320) }),
  look('bouncy', 'Bouncy', 'Montserrat', 900, 8.6, '#d8ff7a', { italic: true, case: 'upper', glow: { color: 'rgba(120,230,0,0.6)', layers: [0.16, 0.45] }, entrance: anim('bounce', 110, 420) }),
  look('rainbow', 'Rainbow glow', 'Poppins', 700, 8.6, '#ffffff', { fill: { type: 'gradient', across: true, stops: [[0, '#d400ff'], [0.5, '#3b82ff'], [1, '#ff3df0']] }, glow: { color: 'rgba(170,60,255,0.7)', layers: [0.2, 0.5] }, entrance: anim('letters', 40, 260) }),
  look('softin', 'Letter blur', 'Montserrat', 900, 9, '#ffffff', { glow: { color: 'rgba(255,255,255,0.65)', layers: [0.15, 0.42] }, entrance: anim('letters', 45, 300) }),
  look('swash', 'Underlined', 'Montserrat', 900, 9.4, '#2ea8ff', { fill: { type: 'gradient', stops: [[0, '#bfe6ff'], [0.5, '#2ea8ff'], [1, '#0a5cd8']] }, shadows: softShadow, mark: { type: 'underline', color: '#7fd0ff' }, entrance: anim('rise', 30, 260) }),
  look('strike', 'Strike out', 'Inter', 600, 8, '#ff8f8f', { shadows: softShadow, mark: { type: 'strike', color: '#ff1a1a' }, entrance: anim('fade-up', 60, 220) }),
  look('bubble', 'Chat bubble', 'Inter', 500, 6.8, '#ffffff', { box: { color: '#1e9bf7', radiusEm: 0.75, padEm: [0.6, 0.3], tail: true }, entrance: anim('letters', 55, 200), tileBg: '#101418' }),
  look('punchtag', 'Punch tag', 'Russo One', 400, 12, '#ffd400', {
    slant: 0.2, case: 'upper', layout: 'hero', duo: { font: 'Montserrat', weight: 800, sizeMul: 0.36, color: '#ffffff', tracking: 0 }, tag: { color: '#ffd400', text: '#1a1200' },
    fill: { type: 'gradient', stops: [[0, '#fff7b0'], [0.45, '#ffd400'], [1, '#ffae00']] }, glow: { color: 'rgba(255,196,0,0.6)', layers: [0.1, 0.34] }, entrance: anim('blur-in', 90, 260),
  }),
  look('pinktag', 'Pink tag', 'Russo One', 400, 12, '#ff2f9e', {
    slant: 0.2, case: 'upper', layout: 'hero', duo: { font: 'Montserrat', weight: 800, sizeMul: 0.36, color: '#ffffff', tracking: 0 }, tag: { color: '#ff2f9e', text: '#ffffff' },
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
    ghost: { color: 'rgba(0,0,0,0.35)', scale: 2.3 }, glow: { color: 'rgba(255,120,255,0.45)', layers: [0.2] }, entrance: anim('letters', 70, 300),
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
  // Second reference pack.
  ...([['greentag', 'Green tag', '#4dff3a', '#06220a'], ['purpletag', 'Purple tag', '#9a6bff', '#ffffff']] as const).map(([id, name, color, ink]) => look(id, name, 'Russo One', 400, 12, color, {
    slant: 0.2, case: 'upper', layout: 'hero', duo: { font: 'Montserrat', weight: 800, italic: true, sizeMul: 0.36, color: '#ffffff', tracking: 0 }, tag: { color, text: ink },
    glow: { color, layers: [0.1, 0.34] }, entrance: anim('blur-in', 90, 260),
  })),
  look('redserif', 'Serif tag', 'Playfair Display', 700, 12.5, '#ff2438', {
    italic: true, layout: 'hero', duo: { font: 'Inter', weight: 600, sizeMul: 0.32, color: '#ffffff', tracking: 0 }, tag: { color: '#e0142b', text: '#ffffff' },
    glow: { color: 'rgba(255,0,40,0.55)', layers: [0.15, 0.45] }, entrance: anim('letters', 45, 300),
  }),
  look('bluepreset', 'Blue chrome', 'Playfair Display', 700, 13, '#4f8dff', {
    layout: 'duo', duo: { font: 'Inter', weight: 700, sizeMul: 0.55, color: '#ffffff', tracking: -0.02, share: 0.5, keepCase: true },
    fill: { type: 'gradient', stops: [[0, '#ffffff'], [0.5, '#6aa8ff'], [1, '#1c46d8']] }, glow: { color: 'rgba(40,110,255,0.7)', layers: [0.15, 0.45] }, entrance: anim('letters', 50, 300),
  }),
  look('twotone', 'Two tone', 'Montserrat', 900, 8.6, '#e26bff', {
    case: 'upper', layout: 'duo', duo: { font: 'Montserrat', weight: 900, sizeMul: 1, color: '#ffffff', tracking: 0, share: 0.5 },
    fill: { type: 'gradient', across: true, stops: [[0, '#d400ff'], [1, '#f0a6ff']] }, entrance: anim('letters', 35, 240),
  }),
  look('cleanline', 'Clean line', 'Inter', 600, 5.6, '#ffffff', { tracking: 0.06, entrance: anim('letters', 30, 220) }),
  look('textstack', 'Tight stack', 'Inter', 700, 10.5, '#ffffff', {
    tracking: -0.04, layout: 'duo', duo: { font: 'Inter', weight: 700, sizeMul: 0.82, color: '#ffffff', tracking: -0.03, share: 0.5, keepCase: true }, entrance: anim('blur-in', 130, 340),
  }),
  look('redswash', 'Red swash', 'Inter', 700, 10.5, '#ffffff', { tracking: -0.04, mark: { type: 'underline', color: '#ff1f2d' }, entrance: anim('rise', 30, 260) }),
  look('innerpower', 'Blue fade', 'Poppins', 600, 8, '#4aa8ff', {
    fill: { type: 'gradient', across: true, stops: [[0, '#2f6bff'], [0.5, '#5fd4ff'], [1, '#ff9a6a']] }, glow: { color: 'rgba(40,120,255,0.55)', layers: [0.25, 0.6] }, entrance: anim('letters', 55, 320),
  }),
  look('lookat', 'Yellow serif', 'Instrument Serif', 400, 14, '#ffd21f', {
    italic: true, layout: 'hero', duo: { font: 'Inter', weight: 700, sizeMul: 0.36, color: '#ffffff', tracking: -0.01 }, entrance: anim('letters', 45, 300),
  }),
  look('bestcontent', 'Green word', 'Montserrat', 900, 13, '#4dff7a', {
    tracking: -0.04, layout: 'hero', duo: { font: 'Montserrat', weight: 900, sizeMul: 0.6, color: '#ffffff', tracking: -0.04 }, entrance: anim('blur-in', 160, 320),
  }),
  look('commentred', 'White and red', 'Inter', 600, 14, '#ff1220', {
    case: 'upper', tracking: -0.03, layout: 'duo', duo: { font: 'Inter', weight: 500, sizeMul: 0.7, color: '#ffffff', tracking: -0.02, share: 0.5 },
    glow: { color: 'rgba(255,0,20,0.45)', layers: [0.25, 0.7] }, entrance: anim('spring-pop', 160, 280),
  }),
  look('blockyfollow', 'Wide block', 'Unbounded', 900, 7.4, '#ffffff', {
    case: 'upper', layout: 'duo', duo: { font: 'Unbounded', weight: 900, sizeMul: 1, color: '#ffe11f', tracking: 0, share: 0.5 }, entrance: anim('slide', 140, 320),
  }),
  look('neontall', 'Neon tall', 'Bebas Neue', 400, 19, '#3dff9a', { glow: { color: 'rgba(0,255,130,0.75)', layers: [0.08, 0.28] }, entrance: anim('blur-in', 80, 360) }),
  look('hazy', 'Hazy wide', 'Unbounded', 900, 9.4, '#d9a6ff', { glow: { color: 'rgba(170,80,255,0.85)', layers: [0.15, 0.5] }, entrance: anim('letters', 60, 420) }),
  look('heavygloom', 'Orange gloom', 'Tinos', 700, 12, '#ffd9a8', { italic: true, glow: { color: 'rgba(255,110,0,0.9)', layers: [0.1, 0.35, 0.7] }, entrance: anim('slide', 140, 380) }),
  look('minddaze', 'Blue daze', 'Anton', 400, 16, '#cfeaff', { case: 'upper', glow: { color: 'rgba(40,140,255,0.9)', layers: [0.1, 0.35, 0.7] }, entrance: anim('blur-in', 200, 500) }),
  look('dirtdust', 'Pink dust', 'Montserrat', 900, 11.5, '#ffd0ee', { italic: true, case: 'upper', glow: { color: 'rgba(255,30,170,0.85)', layers: [0.1, 0.35] }, entrance: anim('slide', 120, 300) }),
  look('scriptglow', 'Glowing script', 'Great Vibes', 400, 15, '#ffd9b0', {
    layout: 'duo', duo: { font: 'Inter', weight: 700, sizeMul: 0.55, color: '#ffffff', tracking: -0.02, share: 0.34, keepCase: true },
    glow: { color: 'rgba(255,110,30,0.85)', layers: [0.1, 0.3, 0.6] }, entrance: anim('blur-in', 140, 450),
  }),
  look('scriptteal', 'Teal script', 'Playfair Display', 700, 9, '#ffffff', {
    case: 'upper', layout: 'duo', duo: { font: 'Great Vibes', weight: 400, sizeMul: 1.15, color: '#7ff5ea', tracking: 0, share: 0.7, keepCase: true },
    glow: { color: 'rgba(0,220,200,0.45)', layers: [0.2] }, entrance: anim('blur-in', 140, 450),
  }),
  // Third reference pack.
  look('richgold', 'Rich gold', 'Montserrat', 800, 9.4, '#fff200', { tracking: -0.02, glow: { color: 'rgba(255,225,0,0.75)', layers: [0.18, 0.5] }, entrance: anim('letters', 40, 260) }),
  look('water', 'Water', 'Montserrat', 900, 10, '#ffffff', {
    tracking: -0.03, fill: { type: 'gradient', stops: [[0, '#ffffff'], [0.55, '#ffffff'], [0.62, '#19e6ff'], [1, '#00b8e0']] },
    glow: { color: 'rgba(255,255,255,0.45)', layers: [0.2] }, entrance: anim('rise', 45, 300),
  }),
  look('smoothup', 'Smoothly up', 'Playfair Display', 700, 8.4, '#ffffff', { italic: true, glow: { color: 'rgba(255,255,255,0.6)', layers: [0.2, 0.5] }, entrance: anim('rise', 45, 380) }),
  look('colormix', 'Colour mix', 'Playfair Display', 700, 8.4, '#ff1f9c', {
    italic: true, fill: { type: 'gradient', across: true, stops: [[0, '#ff1f9c'], [0.5, '#ffd9ee'], [1, '#ff1f9c']] }, glow: { color: 'rgba(255,0,140,0.7)', layers: [0.2, 0.5] }, entrance: anim('letters', 45, 300),
  }),
  look('vhsglow', 'VHS glow', 'Montserrat', 900, 12, '#e9b8ff', {
    case: 'upper', fill: { type: 'gradient', stops: [[0, '#ffffff'], [0.5, '#d58bff'], [1, '#8a35e8']] }, glow: { color: 'rgba(160,50,255,0.85)', layers: [0.15, 0.5] }, loop: 'jitter', entrance: anim('blur-in', 80, 300),
  }),
  look('bluescript', 'Blue script', 'Montserrat', 800, 9, '#ffffff', {
    layout: 'duo', duo: { font: 'Great Vibes', weight: 400, sizeMul: 1.5, color: '#6fe0ff', tracking: 0, below: true, share: 0.6, keepCase: true }, entrance: anim('blur-in', 140, 400),
  }),
  look('goldscript', 'Gold script', 'Great Vibes', 400, 13, '#ffc65c', { glow: { color: 'rgba(255,170,40,0.45)', layers: [0.2] }, entrance: anim('blur-in', 140, 450) }),
  look('ignored', 'Blue underline', 'Montserrat', 900, 12, '#1fa2ff', {
    layout: 'hero', duo: { font: 'Inter', weight: 600, sizeMul: 0.32, color: '#ffffff', tracking: 0 }, mark: { type: 'underline', color: '#7fd4ff' },
    fill: { type: 'gradient', stops: [[0, '#cfefff'], [0.5, '#1fa2ff'], [1, '#0a62d8']] }, entrance: anim('letters', 40, 260),
  }),
  look('limehero', 'Lime hero', 'Montserrat', 900, 11.5, '#7dff12', {
    tracking: -0.03, layout: 'hero', duo: { font: 'Inter', weight: 700, italic: true, sizeMul: 0.5, color: '#ffffff', tracking: -0.01 },
    fill: { type: 'gradient', across: true, stops: [[0, '#6dff00'], [0.5, '#d4ffb0'], [1, '#6dff00']] }, entrance: anim('letters', 40, 280),
  }),
  look('applestyle', 'Green serif', 'Playfair Display', 700, 12, '#7dff12', {
    italic: true, layout: 'duo', duo: { font: 'Inter', weight: 600, italic: true, sizeMul: 0.3, color: '#ffffff', tracking: 0, below: true, share: 0.4, keepCase: true },
    glow: { color: 'rgba(90,255,0,0.4)', layers: [0.2] }, entrance: anim('rise', 40, 320),
  }),
  look('cyanquote', 'Cyan underline', 'Montserrat', 800, 9, '#2ff0ff', {
    italic: true, layout: 'duo', duo: { font: 'Montserrat', weight: 800, sizeMul: 1, color: '#ffffff', tracking: -0.02, share: 0.5, keepCase: true },
    mark: { type: 'underline', color: '#2ff0ff' }, entrance: anim('slide', 180, 360),
  }),
  look('headlinebox', 'White headline', 'Bebas Neue', 400, 11, '#0b0b0d', { case: 'upper', box: { color: '#ffffff', radiusEm: 0.04, padEm: [0.22, 0.08] }, entrance: anim('spring-pop', 50, 220), tileBg: '#101014' }),
  // Looks with drawings.
  look('guides', 'Crosshair guides', 'Poppins', 700, 8, '#ffffff', { mark: { type: 'guides', color: '#ffffff' }, entrance: anim('blur-in', 60, 300) }),
  look('circled', 'Circled word', 'Inter', 700, 8.4, '#ffffff', { mark: { type: 'circle', color: '#ff1f2d' }, entrance: anim('fade-up', 90, 240) }),
  look('burst', 'Burst', 'Montserrat', 800, 9.4, '#5fe8ff', { italic: true, mark: { type: 'burst', color: '#ffffff' }, entrance: anim('spring-pop', 60, 240) }),
  look('ribbon', 'Curvy arrow', 'Inter', 600, 7.2, '#ffffff', { mark: { type: 'ribbon', color: '#1466ff' }, entrance: anim('fade-up', 120, 260) }),
  look('eyes', 'Eye doodle', 'Unbounded', 900, 8.6, '#d9a6ff', { glow: { color: 'rgba(170,80,255,0.8)', layers: [0.15, 0.45] }, mark: { type: 'eyes', color: '#d9a6ff' }, entrance: anim('letters', 55, 360) }),
];

export const STYLE_GROUPS = ['Classic', 'Tags & boxes', 'Big word', 'Two lines', 'Script & serif', 'Typing', 'Glow & motion', 'Drawings'] as const;
export type StyleGroup = (typeof STYLE_GROUPS)[number];
const FIRST_SET = new Set(['spotlight', 'editorial', 'hype', 'karaoke', 'glass', 'duo', 'neon', 'golden', 'viral']);
const FANCY = new Set(['Great Vibes', 'Playfair Display', 'Instrument Serif']);

/** The one tab of the styles grid a built-in look belongs to. */
export function styleGroup(p: Preset): StyleGroup {
  if (FIRST_SET.has(p.id)) return 'Classic';
  if (p.mark) return 'Drawings';
  if (p.tag || p.box) return 'Tags & boxes';
  if (FANCY.has(p.font) || (p.duo && FANCY.has(p.duo.font))) return 'Script & serif';
  if (p.layout === 'hero') return 'Big word';
  if (p.layout === 'duo') return 'Two lines';
  if (p.entrance.type === 'type' || p.entrance.type === 'letters' || p.entrance.type === 'rise') return 'Typing';
  return 'Glow & motion';
}

export const presetById = (id: string) => PREMIUM_PRESETS.find((p) => p.id === id);

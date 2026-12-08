// Per-line animations of stacked captions (In / Out / Loop). Pure functions of time:
// seek-safe and identical in the browser preview and the Node export (both call drawStack).

export type LineInType = 'none' | 'pop' | 'fade' | 'slideUp' | 'slideDown' | 'slideLeft' | 'slideRight' | 'zoom' | 'drop' | 'typewriter' | 'wipe' | 'blur';
export type LineOutType = 'none' | 'fade' | 'slideUp' | 'popOut';
export type LineLoopType = 'none' | 'pulse' | 'shake' | 'float';
export type LineAnim = {
  in?: { type: LineInType; duration: number; delay?: number };
  out?: { type: LineOutType; duration: number };
  loop?: { type: LineLoopType };
};
/** Caption-level fallback entrance (Story: pop 0.1 s, 1.06 -> 1). */
export type LineInFallback = { type: 'fade' | 'pop'; duration: number; scaleFrom?: number };

export const LINE_IN_TYPES: [LineInType, string][] = [
  ['none', 'None'], ['pop', 'Pop'], ['fade', 'Fade'], ['slideUp', 'Slide up'], ['slideDown', 'Slide down'], ['slideLeft', 'Slide left'],
  ['slideRight', 'Slide right'], ['zoom', 'Zoom in'], ['drop', 'Drop'], ['typewriter', 'Typewriter'], ['wipe', 'Wipe'], ['blur', 'Blur in'],
];
export const LINE_OUT_TYPES: [LineOutType, string][] = [['none', 'None'], ['fade', 'Fade'], ['slideUp', 'Slide up'], ['popOut', 'Pop out']];
export const LINE_LOOP_TYPES: [LineLoopType, string][] = [['none', 'None'], ['pulse', 'Pulse'], ['shake', 'Shake'], ['float', 'Float']];
export const LINE_FADE = 0.12;
export const DUR_MIN = 0.1, DUR_MAX = 1, DELAY_MAX = 1;
/** Slide distance in em of the line. */
export const SLIDE_EM = 0.6;
/** Blur-in start radius, px on the 1080 short-side frame. */
export const BLUR_FROM = 12;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
/** Overshoots a little past 1 then settles (Drop bounce). */
const easeOutBack = (p: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

/** Extra delay (s) of a line's entrance, 0–1 s. */
export const inDelay = (a?: LineAnim) => Math.max(0, Math.min(DELAY_MAX, a?.in?.delay ?? 0));

export type LineFrame = {
  alpha: number; scale: number; dx: number; dy: number;
  /** Blur radius (frame px). */
  blur: number;
  /** Left-to-right reveal: 'wipe' = fraction of the width, 'chars' = fraction of the letters. */
  reveal?: { kind: 'wipe' | 'chars'; f: number };
};

/**
 * State of a line `lt` seconds after it appears, with `left` seconds from its appearance to the caption end.
 * em = line size (frame px), H = frame height (px), px = frame px per 1080-unit.
 */
export function lineFrame(anim: LineAnim | undefined, fallback: LineInFallback | undefined, lt: number, left: number, m: { em: number; H: number; px: number }): LineFrame {
  const f: LineFrame = { alpha: 1, scale: 1, dx: 0, dy: 0, blur: 0 };
  const te = left - lt; // time to caption end
  // Out: ends exactly at the caption end; takes at most half the time on screen.
  const out = anim?.out && anim.out.type !== 'none' ? anim.out : null;
  const oDur = out ? Math.max(0.001, Math.min(out.duration, left / 2)) : 0;
  // In: explicit = clamped to finish before the out starts (so before the caption end); fallback = old rule (first half).
  const inSpec = anim?.in;
  if (inSpec) {
    if (inSpec.type !== 'none') {
      const d = Math.max(0.001, Math.min(inSpec.duration, left - oDur));
      applyIn(f, inSpec.type, clamp01(lt / d), 1.06, m);
    }
  } else {
    const d = Math.max(0.001, Math.min(fallback?.duration ?? LINE_FADE, left / 2));
    applyIn(f, fallback?.type === 'pop' ? 'pop' : 'fade', clamp01(lt / d), fallback?.scaleFrom ?? 1.06, m);
  }
  if (out) {
    const q = clamp01(1 - te / oDur);
    if (out.type === 'fade') f.alpha *= 1 - q;
    else if (out.type === 'slideUp') { f.alpha *= 1 - q; f.dy -= easeIn(q) * SLIDE_EM * m.em; }
    else if (out.type === 'popOut') { f.alpha *= 1 - q; f.scale *= 1 - 0.4 * easeIn(q); }
  }
  const loop = anim?.loop?.type;
  if (loop === 'pulse') f.scale *= 1 + 0.02 * (1 - Math.cos((2 * Math.PI * lt) / 0.8));
  else if (loop === 'shake') f.dx += 0.03 * m.em * Math.sin(2 * Math.PI * 9 * lt);
  else if (loop === 'float') f.dy += 0.01 * m.H * Math.sin((2 * Math.PI * lt) / 2);
  return f;
}
const easeIn = (q: number) => q * q;

function applyIn(f: LineFrame, type: LineInType, p: number, popFrom: number, m: { em: number; H: number; px: number }) {
  const e = easeOut(p);
  const D = SLIDE_EM * m.em;
  switch (type) {
    case 'none': return;
    case 'fade': f.alpha = p; return;
    case 'pop': f.alpha = p; f.scale = popFrom + (1 - popFrom) * e; return;
    case 'slideUp': f.alpha = p; f.dy = (1 - e) * D; return;
    case 'slideDown': f.alpha = p; f.dy = -(1 - e) * D; return;
    case 'slideLeft': f.alpha = p; f.dx = (1 - e) * D; return;
    case 'slideRight': f.alpha = p; f.dx = -(1 - e) * D; return;
    case 'zoom': f.alpha = p; f.scale = 0.6 + 0.4 * e; return;
    case 'drop': f.alpha = clamp01(p * 3); f.dy = p >= 1 ? 0 : -(1 - easeOutBack(p)) * D * 1.5; return;
    case 'typewriter': f.reveal = { kind: 'chars', f: p }; return;
    case 'wipe': f.reveal = { kind: 'wipe', f: e }; return;
    case 'blur': f.alpha = p; f.blur = (1 - e) * BLUR_FROM * m.px; return;
  }
}

// ---- Presets (one click: every line of a caption) ---------------------------------------

export type LineAnimPreset = { id: string; label: string; in?: { type: LineInType; duration: number }; stagger?: number };
export const LINE_ANIM_PRESETS: LineAnimPreset[] = [
  { id: 'story', label: 'Story pop' }, // = caption fallback (pop 0.1 s, 1.06 -> 1), per-line In cleared
  { id: 'slideStagger', label: 'Slide up stagger', in: { type: 'slideUp', duration: 0.25 }, stagger: 0.08 },
  { id: 'typewriter', label: 'Typewriter', in: { type: 'typewriter', duration: 0.5 } },
  { id: 'drop', label: 'Drop', in: { type: 'drop', duration: 0.4 } },
  { id: 'fade', label: 'Fade', in: { type: 'fade', duration: 0.3 } },
];
export const STORY_POP: LineInFallback = { type: 'pop', duration: 0.1, scaleFrom: 1.06 };

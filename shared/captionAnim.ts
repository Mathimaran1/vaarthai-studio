// Caption In / Out / Loop animations as pure functions of time.
//
// The browser preview (CaptionOverlay, animation tiles) evaluates these every
// frame from the playhead, so animations play while playing AND scrubbing.
// backend/services/ass_builder.py mirrors the same curves for the export
// (keep both in sync: same durations, same easing, same clamping).

export type InAnim = 'none' | 'pop' | 'bounce' | 'fade' | 'typewriter';
export type OutAnim = 'none' | 'fade' | 'pop' | 'slide';
export type LoopAnim = 'none' | 'pulse' | 'wiggle';

export const DEFAULT_ANIM_DUR = 0.3;
export const MIN_ANIM_DUR = 0.1;
export const MAX_ANIM_DUR = 1.0;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
function backOut(p: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}

/** In / Out durations (s), clamped so In + Out never exceeds the caption. */
export function animDurations(start: number, end: number, inKind: string, outKind: string, inDur = DEFAULT_ANIM_DUR, outDur = DEFAULT_ANIM_DUR) {
  const len = Math.max(0, end - start);
  let i = inKind && inKind !== 'none' ? Math.min(MAX_ANIM_DUR, Math.max(MIN_ANIM_DUR, inDur)) : 0;
  let o = outKind && outKind !== 'none' ? Math.min(MAX_ANIM_DUR, Math.max(MIN_ANIM_DUR, outDur)) : 0;
  if (i + o > len && i + o > 0) {
    const k = len / (i + o);
    i *= k;
    o *= k;
  }
  return { inD: i, outD: o };
}

/** Progress of the In (0 → 1, 1 = finished) and Out (0 = not started, 1 = gone) phases at time t. */
export function animProgress(t: number, start: number, end: number, inD: number, outD: number) {
  const pin = inD > 0 ? clamp01((t - start) / inD) : 1;
  const pout = outD > 0 ? clamp01(1 - (end - t) / outD) : 0;
  return { pin, pout };
}

/** Uniform scale of an In animation at progress p. */
export function inScale(kind: string, p: number): number {
  if (kind === 'pop') return 0.5 + 0.5 * backOut(p);
  if (kind === 'bounce') {
    if (p < 0.45) return 0.3 + 0.88 * easeOut(p / 0.45);
    if (p < 0.75) return 1.18 - 0.24 * easeInOut((p - 0.45) / 0.3);
    return 0.94 + 0.06 * easeInOut((p - 0.75) / 0.25);
  }
  return 1;
}

/** [scaleX, scaleY] of an Out animation at progress q. */
export function outScale(kind: string, q: number): [number, number] {
  if (kind === 'pop') { const s = 1 - 0.5 * q * q; return [s, s]; } // Shrink
  if (kind === 'slide') return [1, 1 - 0.9 * q * q]; // Squash
  return [1, 1];
}

/** Opacity: linear so libass's \fade reproduces it exactly. */
export function animOpacity(inKind: string, outKind: string, pin: number, pout: number): number {
  const a = inKind === 'fade' ? pin : 1;
  const b = outKind && outKind !== 'none' ? 1 - pout : 1;
  return a * b;
}

/** Number of words visible for the typewriter (word i appears at start + inD·i/n). */
export function revealCount(n: number, pin: number): number {
  if (pin >= 1) return n;
  return Math.min(n, Math.floor(pin * n + 1e-9) + 1);
}

export type AnimStyle = { animation?: string; animOut?: string; animLoop?: string; animInDur?: number; animOutDur?: number };
export type AnimFrame = { opacity: number; scaleX: number; scaleY: number; rotate: number; pin: number; pout: number };

/** Everything the renderer needs for one caption at time t. */
export function captionAnimFrame(st: AnimStyle, t: number, start: number, end: number): AnimFrame {
  const inKind = st.animation || 'none';
  const outKind = st.animOut || 'none';
  const { inD, outD } = animDurations(start, end, inKind, outKind, st.animInDur, st.animOutDur);
  const { pin, pout } = animProgress(t, start, end, inD, outD);
  const si = inScale(inKind, pin);
  const [ox, oy] = outScale(outKind, pout);
  let loopS = 1;
  let rotate = 0;
  if (st.animLoop && st.animLoop !== 'none' && t >= start + inD && t <= end - outD) {
    const v = loopValue(st.animLoop, t - start - inD);
    if (st.animLoop === 'pulse') loopS = v;
    else rotate = v;
  }
  return { opacity: animOpacity(inKind, outKind, pin, pout), scaleX: si * ox * loopS, scaleY: si * oy * loopS, rotate, pin, pout };
}

export const loopPeriod = (kind: string) => (kind === 'pulse' ? 0.7 : 0.5);

/** Loop value `u` s after the In ends: pulse = scale (1 → 1.06 → 1), wiggle = degrees (0 → 3 → -3 → 0).
 * Piecewise linear so the export's \t segments reproduce it exactly. */
export function loopValue(kind: string, u: number): number {
  const period = loopPeriod(kind);
  const ph = (((u % period) + period) % period) / period;
  if (kind === 'pulse') return 1 + 0.06 * (ph < 0.5 ? ph * 2 : 2 - ph * 2);
  if (kind === 'wiggle') return 3 * (ph < 0.25 ? 4 * ph : ph < 0.75 ? 2 - 4 * ph : 4 * ph - 4);
  return 0;
}

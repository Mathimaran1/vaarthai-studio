// Storytelling layers: overlays, text templates, adjustment layers, sound
// effects, keyframes, masks, effects and transitions. Shared by the editor,
// the browser compositor and the Node export (same maths everywhere).

export type Ease = 'linear' | 'easeInOut' | 'spring';
export type Keyframe = { t: number; v: number; ease: Ease }; // t = seconds from the layer start
export type Animatable = 'x' | 'y' | 'w' | 'h' | 'scale' | 'rotation' | 'panX' | 'panY' | 'opacity' | 'blur' | 'cropL' | 'cropT' | 'cropR' | 'cropB';
export const ANIMATABLE: Animatable[] = ['x', 'y', 'w', 'h', 'scale', 'rotation', 'panX', 'panY', 'opacity', 'blur', 'cropL', 'cropT', 'cropR', 'cropB'];

/** Box geometry, all relative: x,y = centre (0–1 of frame), w,h = box size (0–1), pan = content offset (-1..1). */
/** crop* = fraction of the box hidden from each side (0..0.95), keyframeable. */
export type Transform = {
  x: number; y: number; w: number; h: number; scale: number; rotation: number; panX: number; panY: number;
  cropL?: number; cropT?: number; cropR?: number; cropB?: number;
};
export const FULL_FRAME: Transform = { x: 0.5, y: 0.5, w: 1, h: 1, scale: 1, rotation: 0, panX: 0, panY: 0 };

export type Edge = { side: 'top' | 'bottom'; type: 'straight' | 'wave' | 'torn'; color: string; thickness: number; amplitude: number; wavelength: number;
  /** Wave only: how many wavelengths it travels per second (sign = direction). 0 / missing = still. */ speed?: number };
/** Shape mask on the overlay box. radius/border/thickness/amplitude/wavelength are px on a 1080-wide frame. */
export type MaskShape = 'rect' | 'round' | 'circle' | 'heart' | 'star';
/** Drop shadow (px on a 1080-wide frame). `true` = the default soft shadow. */
export type Shadow = { blur: number; dx: number; dy: number; color: string };
export const DEFAULT_SHADOW: Shadow = { blur: 36, dx: 0, dy: 12, color: 'rgba(0,0,0,0.5)' };
export type Mask = {
  shape: MaskShape; radius?: number; border?: { width: number; color: string }; shadow?: boolean | Shadow; edge?: Edge;
  /** Soft edge, px on a 1080-wide frame (0–50). */
  feather?: number;
  /** Show everything except the shape. */
  invert?: boolean;
};
/** Chroma key (green / blue screen). strength, softness, spill: 0..1. */
export type Chroma = { on: boolean; color: string; strength: number; softness: number; spill: number };
export const DEFAULT_CHROMA: Chroma = { on: true, color: '#00ff00', strength: 0.4, softness: 0.3, spill: 0.6 };

export type EffectType = 'lightleak' | 'grain' | 'vignette' | 'motionblur' | 'tunnel' | 'glow' | 'tint' | 'bw'
  | 'warm' | 'cool' | 'vivid' | 'moody' | 'faded' | 'cinema' | 'brighten' | 'contrast' | 'saturate' | 'dim' | 'outline'
  | 'temperature' | 'curves' | 'lut' | 'adjust' | 'filter'
  | 'sharpen' | 'softblur' | 'rgbsplit' | 'mosaic' | 'flash' | 'shake'; // from 'warm' on: colour grades (amount = strength; temperature: 0.5 = unchanged)
export type Effect = { type: EffectType; amount: number; color?: string; curves?: import('./grade.ts').Curves; lut?: import('./grade.ts').Lut; adjust?: import('./filters.ts').Adjust; look?: string };
export type TransitionType = 'dissolve' | 'flash' | 'lightleak' | 'zoomin' | 'zoomout' | 'whipleft' | 'whipright' | 'shake' | 'glitch'
  | 'filmburn' | 'pixelate' | 'whitewipe' | 'dipblack'
  | 'pop' | 'slideup' | 'slidedown' | 'slideleft' | 'slideright'
  | 'wipeleft' | 'wiperight' | 'wipeup' | 'wipedown' | 'circle' | 'open' | 'blurin'
  | 'bouncein' | 'elastic' | 'spin' | 'swingin' | 'flip' | 'dropin' | 'stretch' | 'corner'; // the last five are for overlays only (layouts, text); a cut between two main clips treats them as a dissolve
export type Transition = { type: TransitionType; duration: number };
export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'lighten' | 'darken' | 'soft-light';

export type TemplateId = 'hook' | 'bignum' | 'keyword' | 'lowerthird' | 'endcard' | 'headline' | 'nametag' | 'callcard' | 'appbadge';

type Base = {
  id: string;
  trackId: string;
  start: number;
  end: number;
  opacity: number;
  blend: Blend;
  blur: number; // px on a 1080-wide frame
  transform: Transform;
  keyframes?: Partial<Record<Animatable, Keyframe[]>>;
  effects?: Effect[];
  transIn?: Transition;
  transOut?: Transition;
  /** Set when a motion preset is applied: which one, and the transform/keyframes from before it (restored on remove). */
  motionBase?: { preset?: MotionPreset; transform: Transform; keyframes?: Partial<Record<Animatable, Keyframe[]>> };
  /** Marks items added automatically (e.g. key phrases, auto SFX). */
  auto?: string;
};
export type MediaLayer = Base & {
  kind: 'media'; mediaId: string; in: number; out: number; speed: number; volume: number; mask?: Mask;
  /** Overlay audio is kept but muted until the user unmutes it. */
  muted?: boolean;
  flipX?: boolean; flipY?: boolean;
  /** Repeat the source (GIFs, animated WebP) while the layer is on the timeline. */
  loop?: boolean;
  /** Freeze frame: show this source time for the whole layer. */
  freeze?: number;
  chroma?: Chroma;
  /** Set when mediaId is a reversed copy of this media. */
  reverseOf?: string;
  /** Set when mediaId is a background-removed copy of this media. */
  originalMediaId?: string;
  /** Layout this overlay was placed with (enables its size controls). */
  layout?: LayoutId;
  /** Draw above text layers and premium captions (person cut-out for "text behind person"). */
  front?: boolean;
};
export type TextLayer = Base & { kind: 'text'; template: TemplateId; data: Record<string, string> };
export type AdjustLayer = Base & { kind: 'adjust' };
export type SfxLayer = { kind: 'sfx'; id: string; trackId: string; start: number; end: number; sfx: string; volume: number; auto?: string };
export type Layer = MediaLayer | TextLayer | AdjustLayer | SfxLayer;
export type VisualLayer = MediaLayer | TextLayer | AdjustLayer;

export type TrackKind = 'text' | 'overlay' | 'sfx';
export type Track = { id: string; kind: TrackKind; name: string; hidden?: boolean; muted?: boolean; locked?: boolean };
export type Marker = { id: string; time: number; label: string; kind?: 'broll' | 'section' | 'user' | 'beat' };

// ---------------------------------------------------------------------------
// Easing + keyframes
// ---------------------------------------------------------------------------

export function ease(kind: Ease, p: number): number {
  const x = Math.min(1, Math.max(0, p));
  if (kind === 'linear') return x;
  if (kind === 'easeInOut') return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  if (x >= 1) return 1;
  return 1 - Math.exp(-6 * x) * Math.cos(11 * x); // spring: overshoots, then settles
}

/** Value of `prop` at local time `lt` (seconds from layer start). */
export function valueAt(kfs: Keyframe[] | undefined, lt: number, base: number): number {
  if (!kfs || !kfs.length) return base;
  const k = [...kfs].sort((a, b) => a.t - b.t);
  if (lt <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (lt >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (lt >= a.t && lt <= b.t) {
      const p = (lt - a.t) / Math.max(1e-6, b.t - a.t);
      return a.v + (b.v - a.v) * ease(a.ease, p);
    }
  }
  return base;
}

export type Animated = Required<Transform> & { opacity: number; blur: number };
export function animatedProps(l: VisualLayer, t: number): Animated {
  const lt = t - l.start;
  const out = { cropL: 0, cropT: 0, cropR: 0, cropB: 0, ...l.transform, opacity: l.opacity, blur: l.blur } as Animated;
  for (const p of ANIMATABLE) out[p] = valueAt(l.keyframes?.[p], lt, out[p] ?? 0);
  return out;
}

/** Add or replace a keyframe at local time lt (within one frame). */
export function setKeyframe(kfs: Keyframe[] | undefined, lt: number, v: number, easeKind: Ease = 'easeInOut'): Keyframe[] {
  const rest = (kfs || []).filter((k) => Math.abs(k.t - lt) > 1 / 60);
  return [...rest, { t: +lt.toFixed(3), v, ease: easeKind }].sort((a, b) => a.t - b.t);
}
export const keyframeAt = (kfs: Keyframe[] | undefined, lt: number) => (kfs || []).find((k) => Math.abs(k.t - lt) <= 1 / 60);

// ---------------------------------------------------------------------------
// Motion presets (photos) — produce keyframes over the layer duration
// ---------------------------------------------------------------------------

export const MOTION_PRESETS = [
  { id: 'kenburns-in', label: 'Ken Burns in' },
  { id: 'kenburns-out', label: 'Ken Burns out' },
  { id: 'pan-left', label: 'Pan left' },
  { id: 'pan-right', label: 'Pan right' },
  { id: 'punch', label: 'Punch zoom' },
  { id: 'float', label: 'Float' }, { id: 'pulse', label: 'Pulse' }, { id: 'swing', label: 'Swing' }, { id: 'drift', label: 'Slow drift' },
  { id: 'pan-up', label: 'Pan up' }, { id: 'pan-down', label: 'Pan down' }, { id: 'tilt-zoom', label: 'Tilt zoom' }, { id: 'heartbeat', label: 'Heartbeat' },
] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number]['id'];

/** Keyframes that go round every `period` seconds: `values` are spread evenly over one period. */
function repeat(duration: number, period: number, values: number[]): Keyframe[] {
  const step = period / values.length;
  const n = Math.min(400, Math.ceil(duration / step));
  return Array.from({ length: n + 1 }, (_, i) => ({ t: Math.round(i * step * 1000) / 1000, v: Math.round(values[i % values.length] * 10000) / 10000, ease: 'easeInOut' as const }));
}

/** `base` is the layer's own box, so moving presets stay around wherever the layer sits. */
export function motionKeyframes(preset: MotionPreset, duration: number, base: Transform = FULL_FRAME): Partial<Record<Animatable, Keyframe[]>> {
  const d = Math.max(0.3, duration);
  switch (preset) {
    case 'kenburns-in': return { scale: [{ t: 0, v: 1, ease: 'linear' }, { t: d, v: 1.15, ease: 'linear' }] };
    case 'kenburns-out': return { scale: [{ t: 0, v: 1.15, ease: 'linear' }, { t: d, v: 1, ease: 'linear' }] };
    case 'pan-left': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panX: [{ t: 0, v: 0.8, ease: 'linear' }, { t: d, v: -0.8, ease: 'linear' }] };
    case 'pan-right': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panX: [{ t: 0, v: -0.8, ease: 'linear' }, { t: d, v: 0.8, ease: 'linear' }] };
    case 'float': return { y: repeat(d, 2.4, [base.y - 0.012, base.y + 0.012]) };
    case 'pulse': return { w: repeat(d, 1.2, [base.w, base.w * 1.06]), h: repeat(d, 1.2, [base.h, base.h * 1.06]) };
    case 'swing': return { rotation: repeat(d, 2, [base.rotation - 4, base.rotation + 4]) };
    case 'drift': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panX: [{ t: 0, v: -0.5, ease: 'linear' }, { t: d, v: 0.5, ease: 'linear' }], panY: [{ t: 0, v: 0.5, ease: 'linear' }, { t: d, v: -0.5, ease: 'linear' }] };
    case 'pan-up': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panY: [{ t: 0, v: 0.8, ease: 'linear' }, { t: d, v: -0.8, ease: 'linear' }] };
    case 'pan-down': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panY: [{ t: 0, v: -0.8, ease: 'linear' }, { t: d, v: 0.8, ease: 'linear' }] };
    case 'tilt-zoom': return { scale: [{ t: 0, v: 1.18, ease: 'easeInOut' }, { t: d, v: 1.3, ease: 'linear' }], rotation: [{ t: 0, v: base.rotation - 2, ease: 'easeInOut' }, { t: d, v: base.rotation + 2, ease: 'linear' }] };
    case 'heartbeat': return { scale: repeat(d, 1, [1, 1.12, 1, 1.07, 1, 1]) };
    case 'punch': return { scale: [{ t: 0, v: 1, ease: 'easeInOut' }, { t: 0.15, v: 1.15, ease: 'linear' }] };
  }
}

// ---------------------------------------------------------------------------
// Layouts (apply to an overlay: transform + mask)
// ---------------------------------------------------------------------------

export const LAYOUTS = [
  { id: 'full', label: 'Full B-roll' },
  { id: 'split-top', label: 'Split top' },
  { id: 'split-bottom', label: 'Split bottom' },
  { id: 'side', label: 'Side by side' },
  { id: 'pip-card', label: 'PiP card' },
  { id: 'pip-circle', label: 'PiP circle' },
  { id: 'split3', label: '3-way split' },
  { id: 'grid', label: 'Grid 2×2' },
  { id: 'frame', label: 'Frame card' },
  { id: 'reveal', label: 'Circle reveal' },
  // Pro looks: shadow, moving wave / torn paper, tilted card.
  { id: 'wave-pro', label: 'Wave split' },
  { id: 'gold-wave', label: 'Gold wave' },
  { id: 'torn', label: 'Torn paper' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'top-card', label: 'Top card' }, { id: 'bottom-card', label: 'Bottom card' }, { id: 'center-card', label: 'Centre card' },
  { id: 'strip', label: 'Middle strip' }, { id: 'big-circle', label: 'Big circle' }, { id: 'tilt-card', label: 'Tilted card' },
  { id: 'phone', label: 'Phone side' }, { id: 'two-cards', label: 'Two cards' }, { id: 'three-columns', label: 'Three columns' },
  { id: 'photo-pile', label: 'Photo pile' }, { id: 'two-circles', label: 'Two circles' },
  // Reference reel 2: tilted B-roll columns, two tilted cards stacked on the right, tilted speaker card over a blur.
  { id: 'tilt-columns', label: 'Tilted columns' }, { id: 'tilt-stack', label: 'Tilted side stack' }, { id: 'tilt-frame', label: 'Tilted card on blur' },
] as const;
export type LayoutId = (typeof LAYOUTS)[number]['id'];
export type Placement = { transform: Transform; mask?: Mask; transIn?: Transition };

/** Layouts with an adjustable size, its range and default (share of the frame: height for splits, width otherwise). */
export const LAYOUT_SIZE: Partial<Record<LayoutId, { min: number; max: number; def: number; label: string }>> = {
  'split-top': { min: 0.2, max: 0.8, def: 0.35, label: 'Split position' },
  'split-bottom': { min: 0.2, max: 0.8, def: 0.35, label: 'Split position' },
  side: { min: 0.25, max: 0.75, def: 0.5, label: 'B-roll width' },
  'wave-pro': { min: 0.2, max: 0.8, def: 0.4, label: 'Split position' },
  'gold-wave': { min: 0.2, max: 0.8, def: 0.4, label: 'Split position' },
  torn: { min: 0.2, max: 0.8, def: 0.4, label: 'Split position' },
  polaroid: { min: 0.4, max: 0.95, def: 0.72, label: 'Card size' },
  'pip-card': { min: 0.2, max: 0.8, def: 0.42, label: 'PiP size' },
  'pip-circle': { min: 0.2, max: 0.8, def: 0.36, label: 'PiP size' },
};
const PIP_CARD_ASPECT = 0.3 / 0.42; // card height / width (relative units)
const POLAROID_H = 0.8; // card height / width in pixels
/** Split layouts: B-roll on the top (divider below it) or on the bottom (divider above it). */
export const SPLIT_TOP: LayoutId[] = ['split-top', 'wave-pro', 'torn'];
export const SPLIT_BOTTOM: LayoutId[] = ['split-bottom', 'gold-wave'];
const clamp01 = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * One B-roll placement for layout `id`. `size` overrides the default size (see LAYOUT_SIZE);
 * `aspect` = frame width / height (circles stay round in any ratio).
 */
export function layoutFor(id: LayoutId, edgeType: Edge['type'] = 'straight', color = '#e3191b', size?: number, aspect = 9 / 16): Placement {
  const edge = (side: Edge['side']): Edge => ({ side, type: edgeType, color, thickness: 8, amplitude: 14, wavelength: 180, ...(edgeType === 'wave' ? { speed: 0.5 } : {}) });
  const lim = LAYOUT_SIZE[id];
  const sz = lim ? r4(clamp01(size ?? lim.def, lim.min, lim.max)) : 0;
  switch (id) {
    case 'full': case 'reveal': return { transform: { ...FULL_FRAME }, mask: { shape: 'rect' } };
    case 'split-top': return { transform: { ...FULL_FRAME, y: r4(sz / 2), h: sz }, mask: { shape: 'rect', edge: edge('bottom') } };
    case 'split-bottom': return { transform: { ...FULL_FRAME, y: r4(1 - sz / 2), h: sz }, mask: { shape: 'rect', edge: edge('top') } };
    case 'side': return { transform: { ...FULL_FRAME, x: r4(1 - sz / 2), w: sz }, mask: { shape: 'rect' } };
    case 'wave-pro': return {
      transform: { ...FULL_FRAME, y: r4(sz / 2), h: sz },
      mask: { shape: 'rect', shadow: true, edge: { side: 'bottom', type: 'wave', color: '#e3191b', thickness: 10, amplitude: 20, wavelength: 240, speed: 0.4 } },
      transIn: { type: 'wipedown', duration: 0.5 },
    };
    case 'gold-wave': return {
      transform: { ...FULL_FRAME, y: r4(1 - sz / 2), h: sz },
      mask: { shape: 'rect', shadow: true, edge: { side: 'top', type: 'wave', color: '#f5b700', thickness: 10, amplitude: 18, wavelength: 200, speed: -0.5 } },
      transIn: { type: 'wipeup', duration: 0.5 },
    };
    case 'torn': return {
      transform: { ...FULL_FRAME, y: r4(sz / 2), h: sz },
      mask: { shape: 'rect', shadow: true, edge: { side: 'bottom', type: 'torn', color: '#f4efe6', thickness: 7, amplitude: 14, wavelength: 180 } },
      transIn: { type: 'slidedown', duration: 0.45 },
    };
    case 'polaroid': return {
      transform: { ...FULL_FRAME, x: 0.5, y: 0.3, w: sz, h: r4(sz * POLAROID_H * aspect), rotation: -4 },
      mask: { shape: 'round', radius: 10, border: { width: 14, color: '#ffffff' }, shadow: true },
      transIn: { type: 'pop', duration: 0.4 },
    };
    case 'pip-card': return {
      transform: { ...FULL_FRAME, x: 0.72, y: 0.26, w: sz, h: r4(sz * PIP_CARD_ASPECT) },
      mask: { shape: 'round', radius: 28, border: { width: 4, color: '#ffffff' }, shadow: true },
      transIn: { type: 'zoomin', duration: 0.3 },
    };
    case 'pip-circle': return {
      transform: { ...FULL_FRAME, x: 0.75, y: 0.24, w: sz, h: r4(sz * aspect) },
      mask: { shape: 'circle', border: { width: 5, color: '#ffffff' }, shadow: true },
      transIn: { type: 'zoomin', duration: 0.3 },
    };
    case 'top-card': return { transform: box(0.5, 0.21, 0.86, 0.32), mask: card(), transIn: enter };
    case 'bottom-card': return { transform: box(0.5, 0.76, 0.86, 0.32), mask: card(), transIn: enter };
    case 'center-card': return { transform: box(0.5, 0.5, 0.8, 0.48), mask: card(), transIn: enter };
    case 'strip': return { transform: box(0.5, 0.5, 1, 0.3), mask: { shape: 'rect', border: { width: 6, color: '#ffffff' } }, transIn: enter };
    case 'big-circle': return { transform: box(0.5, 0.3, 0.72, r4(0.72 * aspect)), mask: { shape: 'circle', border: { width: 8, color: '#ffffff' }, shadow: true }, transIn: enter };
    case 'tilt-card': return { transform: { ...box(0.67, 0.27, 0.56, 0.3), rotation: 7 }, mask: card(), transIn: enter };
    case 'phone': return { transform: box(0.74, 0.55, 0.44, 0.6), mask: card(48), transIn: enter };
    case 'two-cards': case 'three-columns': case 'photo-pile': case 'two-circles': case 'tilt-columns': case 'tilt-stack': return layoutPlan(id, edgeType, color, aspect).broll[0];
    case 'tilt-frame': {
      // Portrait card (pixel aspect 0.73) 60 % of the height, tilted +2 deg (measured 31 % x 57 % on the 4:3 reference).
      const h = 0.6;
      return { transform: { ...box(0.5, 0.5, r4(Math.min(0.9, (h * TILT_CARD_PX) / aspect)), h), rotation: 2 }, mask: { shape: 'round', radius: 12, border: { width: 3, color: '#111111' }, shadow: true }, transIn: enter };
    }
    case 'split3': return layoutPlan('split3', edgeType, color, aspect).broll[0];
    case 'grid': return layoutPlan('grid', edgeType, color, aspect).broll[0];
    case 'frame': return { transform: { ...FULL_FRAME, w: 0.84, h: 0.84 }, mask: FRAME_MASK, transIn: { type: 'zoomin', duration: 0.3 } };
  }
}

function box(x: number, y: number, w: number, h: number): Transform { return { ...FULL_FRAME, x, y, w, h }; }
function card(radius = 28, width = 5): Mask { return { shape: 'round', radius, border: { width, color: '#ffffff' }, shadow: true }; }
const enter: Transition = { type: 'zoomin', duration: 0.3 };

/** Tilted layouts (reference reel 2): card pixel aspect (w / h), column width and tilt. */
const TILT_CARD_PX = 0.73;
const TILT_STACK_PX = 0.69;
export const TILT_COLUMNS = { w: 0.4, h: 1.12, rotations: [-2.5, 2.5, -2.5] };

const FRAME_MASK: Mask = { shape: 'round', radius: 40, border: { width: 6, color: '#ffffff' }, shadow: true };

/**
 * Everything a layout adds: B-roll slots (filled in order), an optional copy of the speaker (main video, in sync)
 * drawn above the B-roll, and an optional blurred-background adjustment layer under it.
 */
export type LayoutPlan = { broll: Placement[]; speaker?: Placement; blurBackground?: boolean };
export function layoutPlan(id: LayoutId, edgeType: Edge['type'] = 'straight', color = '#e3191b', aspect = 9 / 16, size?: number): LayoutPlan {
  const edge = (side: Edge['side']): Edge => ({ side, type: edgeType, color, thickness: 8, amplitude: 14, wavelength: 180, ...(edgeType === 'wave' ? { speed: 0.5 } : {}) });
  const third = 1 / 3;
  switch (id) {
    case 'two-cards': return { broll: [0.27, 0.73].map((x) => ({ transform: box(x, 0.22, 0.42, 0.3), mask: card(), transIn: enter })) };
    case 'three-columns': return { broll: [1, 3, 5].map((n) => ({ transform: box(r4(n / 6), 0.5, r4(third), 1), mask: { shape: 'rect' as const, border: { width: 4, color: '#000000' } } })) };
    case 'photo-pile': return { broll: [[0.34, 0.24, -8], [0.66, 0.3, 7]].map(([x, y, rotation]) => ({ transform: { ...box(x, y, 0.52, 0.28), rotation }, mask: card(10, 14), transIn: enter })) };
    case 'two-circles': return { broll: [0.27, 0.73].map((x) => ({ transform: box(x, 0.2, 0.4, r4(0.4 * aspect)), mask: { shape: 'circle' as const, border: { width: 6, color: '#ffffff' }, shadow: true }, transIn: enter })) };
    case 'split3': return {
      broll: [
        { transform: { ...FULL_FRAME, y: r4(third / 2), h: r4(third) }, mask: { shape: 'rect', edge: edge('bottom') } },
        { transform: { ...FULL_FRAME, y: r4(1 - third / 2), h: r4(third) }, mask: { shape: 'rect', edge: edge('top') } },
      ],
    };
    case 'grid': return {
      broll: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => ({
        transform: { ...FULL_FRAME, x, y, w: 0.5, h: 0.5 }, mask: { shape: 'rect' as const, border: { width: 4, color: '#000000' } },
      })),
    };
    case 'frame': return { broll: [], speaker: layoutFor('frame'), blurBackground: true };
    case 'tilt-frame': return { broll: [], speaker: layoutFor('tilt-frame', edgeType, color, undefined, aspect), blurBackground: true };
    case 'tilt-columns': return {
      // Three overlapping columns (0.4 wide, taller than the frame), alternately tilted, soft shadow on the edges.
      broll: [1, 3, 5].map((n, i) => ({ transform: { ...box(r4(n / 6), 0.5, TILT_COLUMNS.w, TILT_COLUMNS.h), rotation: TILT_COLUMNS.rotations[i] }, mask: { shape: 'rect' as const, shadow: true }, transIn: { type: 'slideup' as const, duration: 0.3 } })),
    };
    case 'tilt-stack': {
      // Two cards stacked on the right edge, tilted +4 deg (measured x 0.75-1.0, y 0-0.5 / 0.5-1.0 on the 4:3 reference).
      const w = 0.36, h = r4(Math.min(0.5, (w * aspect) / TILT_STACK_PX));
      return { broll: [r4(0.5 - h / 2), r4(0.5 + h / 2)].map((y) => ({ transform: { ...box(0.84, y, w, h), rotation: 4 }, mask: { shape: 'rect' as const, shadow: true }, transIn: { type: 'slideleft' as const, duration: 0.3 } })) };
    }
    case 'reveal': {
      const w = 0.62;
      return {
        broll: [layoutFor('full')],
        speaker: { transform: { ...FULL_FRAME, x: 0.5, y: 0.76, w, h: r4(w * aspect), panY: -0.5 }, mask: { shape: 'circle', border: { width: 6, color: '#ffffff' }, shadow: true }, transIn: { type: 'zoomin', duration: 0.3 } },
      };
    }
    default: return { broll: [layoutFor(id, edgeType, color, size, aspect)] };
  }
}

/** Resize a layout overlay, keeping its anchor: splits keep their edge, side keeps the right edge, PiPs keep their centre (inside the frame). */
export function resizeLayout(t: Transform, id: LayoutId, size: number, aspect = 9 / 16): Transform {
  const lim = LAYOUT_SIZE[id];
  if (!lim) return t;
  const sz = r4(clamp01(size, lim.min, lim.max));
  if (SPLIT_TOP.includes(id)) return { ...t, h: sz, y: r4(sz / 2) };
  if (SPLIT_BOTTOM.includes(id)) return { ...t, h: sz, y: r4(1 - sz / 2) };
  if (id === 'polaroid') return { ...t, w: sz, h: r4(sz * POLAROID_H * aspect) };
  if (id === 'side') return { ...t, w: sz, x: r4(1 - sz / 2) };
  const h = r4(id === 'pip-card' ? sz * PIP_CARD_ASPECT : sz * aspect);
  return { ...t, w: sz, h, x: r4(clamp01(t.x, sz / 2, 1 - sz / 2)), y: r4(clamp01(t.y, h / 2, 1 - h / 2)) };
}

/** Current size of a layout overlay (inverse of resizeLayout). */
export function layoutSize(t: Transform, id: LayoutId): number | undefined {
  if (!LAYOUT_SIZE[id]) return undefined;
  return SPLIT_TOP.includes(id) || SPLIT_BOTTOM.includes(id) ? t.h : t.w;
}

export type Corner = 'tl' | 'tr' | 'bl' | 'br';
/** Move a box into a frame corner with a small margin. */
export function cornerPosition(t: Transform, corner: Corner, margin = 0.04): Transform {
  const x = corner.endsWith('l') ? t.w / 2 + margin : 1 - t.w / 2 - margin;
  const y = corner.startsWith('t') ? t.h / 2 + margin * 0.6 : 1 - t.h / 2 - margin * 0.6;
  return { ...t, x: r4(x), y: r4(y) };
}

export const TRANSITIONS: { type: TransitionType; label: string }[] = [
  { type: 'dissolve', label: 'Cross dissolve' }, { type: 'flash', label: 'Flash white' }, { type: 'lightleak', label: 'Light leak' },
  { type: 'zoomin', label: 'Zoom blur in' }, { type: 'zoomout', label: 'Zoom blur out' }, { type: 'whipleft', label: 'Whip pan left' },
  { type: 'whipright', label: 'Whip pan right' }, { type: 'shake', label: 'Shake' }, { type: 'glitch', label: 'Glitch' },
  { type: 'filmburn', label: 'Film burn' }, { type: 'pixelate', label: 'Pixelate' }, { type: 'whitewipe', label: 'White wipe' },
  { type: 'dipblack', label: 'Dip to black' },
];
/** Default length (s) of a newly added transition (measured on reference reels; others 0.3 s). */
export const TRANSITION_DUR: Partial<Record<TransitionType, number>> = { filmburn: 0.3, pixelate: 0.15, whitewipe: 0.15, dipblack: 0.1 };
export const transDur = (type: TransitionType) => TRANSITION_DUR[type] ?? 0.3;
/** How a layout or overlay appears: the cut transitions plus overlay-only entrances. */
export const LAYER_TRANSITIONS: { type: TransitionType; label: string }[] = [
  ...TRANSITIONS,
  { type: 'pop', label: 'Pop' }, { type: 'slideup', label: 'Slide up' }, { type: 'slidedown', label: 'Slide down' },
  { type: 'slideleft', label: 'Slide in from right' }, { type: 'slideright', label: 'Slide in from left' },
  { type: 'wipeleft', label: 'Wipe from left' }, { type: 'wiperight', label: 'Wipe from right' }, { type: 'wipeup', label: 'Wipe up' },
  { type: 'wipedown', label: 'Wipe down' }, { type: 'circle', label: 'Circle reveal' }, { type: 'open', label: 'Open from centre' }, { type: 'blurin', label: 'Blur to sharp' },
  { type: 'bouncein', label: 'Bounce' }, { type: 'elastic', label: 'Elastic pop' }, { type: 'spin', label: 'Spin in' }, { type: 'swingin', label: 'Swing in' },
  { type: 'flip', label: 'Card flip' }, { type: 'dropin', label: 'Drop and squash' }, { type: 'stretch', label: 'Stretch open' }, { type: 'corner', label: 'Fly from corner' },
];
/** The choices shown when applying a layout ('none' = appears at once). */
export const LAYOUT_ANIMS: { id: TransitionType | 'none'; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'zoomin', label: 'Zoom' }, { id: 'dissolve', label: 'Fade' }, { id: 'pop', label: 'Pop' },
  { id: 'slideup', label: 'Slide up' }, { id: 'slidedown', label: 'Slide down' }, { id: 'slideleft', label: 'From right' }, { id: 'slideright', label: 'From left' },
  { id: 'wipeleft', label: 'Wipe' }, { id: 'circle', label: 'Circle' }, { id: 'open', label: 'Open' }, { id: 'blurin', label: 'Blur in' },
  { id: 'bouncein', label: 'Bounce' }, { id: 'elastic', label: 'Elastic' }, { id: 'spin', label: 'Spin' }, { id: 'swingin', label: 'Swing' },
  { id: 'flip', label: 'Flip' }, { id: 'dropin', label: 'Drop' }, { id: 'stretch', label: 'Stretch' }, { id: 'corner', label: 'Corner' },
];
export const EFFECTS: { type: EffectType; label: string; color?: string }[] = [
  { type: 'lightleak', label: 'Light leak' }, { type: 'grain', label: 'Film grain' }, { type: 'vignette', label: 'Vignette' },
  { type: 'motionblur', label: 'Motion blur' }, { type: 'tunnel', label: 'Speed tunnel', color: '#ffffff' }, { type: 'glow', label: 'Glow' },
  { type: 'tint', label: 'Colour tint', color: '#ff8a3d' }, { type: 'bw', label: 'Black & white' },
  { type: 'warm', label: 'Warm' }, { type: 'cool', label: 'Cool' }, { type: 'vivid', label: 'Vivid' }, { type: 'moody', label: 'Moody' },
  { type: 'faded', label: 'Faded' }, { type: 'cinema', label: 'Cinematic' },
  { type: 'brighten', label: 'Brightness' }, { type: 'contrast', label: 'Contrast' }, { type: 'saturate', label: 'Saturation' },
  { type: 'temperature', label: 'Temperature' }, { type: 'curves', label: 'Curves' }, { type: 'lut', label: 'LUT' },
  { type: 'adjust', label: 'Adjust' }, { type: 'filter', label: 'Colour filter' },
  { type: 'sharpen', label: 'Sharpen' }, { type: 'softblur', label: 'Soft blur' }, { type: 'rgbsplit', label: 'RGB split' },
  { type: 'mosaic', label: 'Mosaic' }, { type: 'flash', label: 'Strobe flash' }, { type: 'shake', label: 'Shaky cam' },
];
/** A newly added effect. */
export function newEffect(type: EffectType): Effect {
  if (type === 'adjust') return { type, amount: 1, adjust: {} };
  if (type === 'filter') return { type, amount: 1, look: 'crisp' };
  if (type === 'temperature') return { type, amount: 0.75 };
  if (type === 'curves') return { type, amount: 1, curves: {} };
  const color = EFFECTS.find((e) => e.type === type)?.color;
  return { type, amount: type === 'lut' ? 1 : 0.6, ...(color ? { color } : {}) };
}
/** Colour grades and adjustments (they change the picture itself, unlike the light / grain overlays). */
export const GRADE_EFFECTS: EffectType[] = ['warm', 'cool', 'vivid', 'moody', 'faded', 'cinema', 'brighten', 'contrast', 'saturate', 'temperature', 'curves', 'lut', 'adjust', 'filter'];

/** Layers visible (drawn) at time t, in draw order: overlays bottom→top, adjust in place, then text tracks. */
export function visualLayersAt(layers: Layer[], tracks: Track[], t: number): VisualLayer[] {
  const order = (kind: TrackKind) => tracks.filter((tr) => tr.kind === kind && !tr.hidden).map((tr) => tr.id).reverse();
  const trackOrder = [...order('overlay'), ...order('text')];
  const out: VisualLayer[] = [];
  for (const tid of trackOrder) {
    for (const l of layers) {
      if (l.kind === 'sfx' || l.trackId !== tid) continue;
      if (t >= l.start && t < l.end) out.push(l);
    }
  }
  return out;
}

/** Source time of a media layer at timeline time t. */
export function layerSourceTime(l: MediaLayer, t: number): number {
  if (l.freeze != null) return l.freeze;
  const run = Math.max(0, (t - l.start) * (l.speed || 1));
  const span = l.out - l.in;
  if (l.loop && span > 0.01) return l.in + (run % span);
  return Math.min(l.out, l.in + run);
}

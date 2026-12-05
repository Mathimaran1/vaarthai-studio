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

export type Edge = { side: 'top' | 'bottom'; type: 'straight' | 'wave' | 'torn'; color: string; thickness: number; amplitude: number; wavelength: number };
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

export type EffectType = 'lightleak' | 'grain' | 'vignette' | 'motionblur' | 'tunnel' | 'glow' | 'tint' | 'bw';
export type Effect = { type: EffectType; amount: number; color?: string };
export type TransitionType = 'dissolve' | 'flash' | 'lightleak' | 'zoomin' | 'zoomout' | 'whipleft' | 'whipright' | 'shake' | 'glitch';
export type Transition = { type: TransitionType; duration: number };
export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'lighten' | 'darken' | 'soft-light';

export type TemplateId = 'hook' | 'bignum' | 'keyword' | 'lowerthird' | 'endcard' | 'headline';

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
};
export type TextLayer = Base & { kind: 'text'; template: TemplateId; data: Record<string, string> };
export type AdjustLayer = Base & { kind: 'adjust' };
export type SfxLayer = { kind: 'sfx'; id: string; trackId: string; start: number; end: number; sfx: string; volume: number; auto?: string };
export type Layer = MediaLayer | TextLayer | AdjustLayer | SfxLayer;
export type VisualLayer = MediaLayer | TextLayer | AdjustLayer;

export type TrackKind = 'text' | 'overlay' | 'sfx';
export type Track = { id: string; kind: TrackKind; name: string; hidden?: boolean; muted?: boolean; locked?: boolean };
export type Marker = { id: string; time: number; label: string };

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
] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number]['id'];

export function motionKeyframes(preset: MotionPreset, duration: number): Partial<Record<Animatable, Keyframe[]>> {
  const d = Math.max(0.3, duration);
  switch (preset) {
    case 'kenburns-in': return { scale: [{ t: 0, v: 1, ease: 'linear' }, { t: d, v: 1.15, ease: 'linear' }] };
    case 'kenburns-out': return { scale: [{ t: 0, v: 1.15, ease: 'linear' }, { t: d, v: 1, ease: 'linear' }] };
    case 'pan-left': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panX: [{ t: 0, v: 0.8, ease: 'linear' }, { t: d, v: -0.8, ease: 'linear' }] };
    case 'pan-right': return { scale: [{ t: 0, v: 1.12, ease: 'linear' }], panX: [{ t: 0, v: -0.8, ease: 'linear' }, { t: d, v: 0.8, ease: 'linear' }] };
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
] as const;
export type LayoutId = (typeof LAYOUTS)[number]['id'];

export function layoutFor(id: LayoutId, edgeType: Edge['type'] = 'straight', color = '#e3191b'): { transform: Transform; mask?: Mask; transIn?: Transition } {
  const edge = (side: Edge['side']): Edge => ({ side, type: edgeType, color, thickness: 8, amplitude: 14, wavelength: 180 });
  switch (id) {
    case 'full': return { transform: { ...FULL_FRAME }, mask: { shape: 'rect' } };
    case 'split-top': return { transform: { ...FULL_FRAME, y: 0.175, h: 0.35 }, mask: { shape: 'rect', edge: edge('bottom') } };
    case 'split-bottom': return { transform: { ...FULL_FRAME, y: 0.825, h: 0.35 }, mask: { shape: 'rect', edge: edge('top') } };
    case 'side': return { transform: { ...FULL_FRAME, x: 0.75, w: 0.5 }, mask: { shape: 'rect' } };
    case 'pip-card': return {
      transform: { ...FULL_FRAME, x: 0.72, y: 0.26, w: 0.42, h: 0.3 },
      mask: { shape: 'round', radius: 28, border: { width: 4, color: '#ffffff' }, shadow: true },
      transIn: { type: 'zoomin', duration: 0.3 },
    };
    case 'pip-circle': return {
      transform: { ...FULL_FRAME, x: 0.75, y: 0.24, w: 0.36, h: 0.2025 },
      mask: { shape: 'circle', border: { width: 5, color: '#ffffff' }, shadow: true },
      transIn: { type: 'zoomin', duration: 0.3 },
    };
  }
}

export const TRANSITIONS: { type: TransitionType; label: string }[] = [
  { type: 'dissolve', label: 'Cross dissolve' }, { type: 'flash', label: 'Flash white' }, { type: 'lightleak', label: 'Light leak' },
  { type: 'zoomin', label: 'Zoom blur in' }, { type: 'zoomout', label: 'Zoom blur out' }, { type: 'whipleft', label: 'Whip pan left' },
  { type: 'whipright', label: 'Whip pan right' }, { type: 'shake', label: 'Shake' }, { type: 'glitch', label: 'Glitch' },
];
export const EFFECTS: { type: EffectType; label: string; color?: string }[] = [
  { type: 'lightleak', label: 'Light leak' }, { type: 'grain', label: 'Film grain' }, { type: 'vignette', label: 'Vignette' },
  { type: 'motionblur', label: 'Motion blur' }, { type: 'tunnel', label: 'Speed tunnel', color: '#ffffff' }, { type: 'glow', label: 'Glow' },
  { type: 'tint', label: 'Colour tint', color: '#ff8a3d' }, { type: 'bw', label: 'Black & white' },
];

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

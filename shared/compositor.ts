// Full-frame compositor shared by the browser preview and the Node export.
// Per frame: main video (speed, effects, transitions) → overlay tracks
// (transform, keyframes, masks, effects, in/out transitions) → adjustment
// layers → text tracks → premium captions → person cut-outs (front layers).
//
// Media pixels come from `env.frame()` so each side plugs in its own decoder
// (browser: <video>/<img> elements; Node: FFmpeg-decoded frames).

import { drawCaptions, type RenderCaption } from './captionRenderer.ts';
import {
  chromaKey, drawOverlayEffects, drawTransition, effectFilter, hashStr, layerTransition, maskPath, type RevealKind, strokeEdge,
  NO_LAYER_TRANSITION, drawFilmBurn, drawWhiteWipe, pixelateCanvas, type LayerTransitionState,
  type CanvasLike, type FrameDrawer,
} from './fx.ts';
import { gradePixels, hasGrade } from './grade.ts';
import {
  animatedProps, DEFAULT_SHADOW, layerSourceTime, visualLayersAt, type AdjustLayer, type Shadow, type Effect, type Layer, type MediaLayer,
  type TextLayer, type Track, type Transition,
} from './layers.ts';
import { drawTemplate } from './textTemplates.ts';

type Ctx = CanvasRenderingContext2D;

export type SceneClip = {
  id: string; mediaId: string; trackStart: number; in: number; out: number;
  speed?: number; effects?: Effect[]; transitionIn?: Transition;
  frame?: ClipFrame | null;
  /** Time-ranged framing (timeline seconds, sorted, non-overlapping); `frame` is the base outside them. */
  frames?: FrameRange[] | null;
};
/** Framing for part of a clip; eases from the base frame in and out over `ease` s (default 0.3). */
export type FrameRange = { start: number; end: number; frame: ClipFrame; ease?: number; layerId?: string };
export const FRAME_EASE = 0.3;
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
/** Range of `ranges` covering timeline time `t`. */
export function frameRangeAt(ranges: FrameRange[] | null | undefined, t: number): FrameRange | undefined {
  return ranges?.find((r) => t >= r.start && t <= r.end);
}
/** Frame drawn at timeline time `t`: the base, or a range's frame blended in/out at its edges. */
export function frameAt(base: Partial<ClipFrame> | null | undefined, ranges: FrameRange[] | null | undefined, t: number): ClipFrame | null | undefined {
  const r = frameRangeAt(ranges, t);
  if (!r) return base as ClipFrame | null | undefined;
  const len = Math.max(0, r.end - r.start);
  const e = Math.min(Math.max(0, r.ease ?? FRAME_EASE), len / 3);
  let w = 1;
  if (e > 1e-6) w = easeInOut(Math.min(1, Math.max(0, Math.min(t - r.start, r.end - t) / e)));
  if (w >= 1) return r.frame;
  const a = normFrame(base);
  const b = normFrame(r.frame);
  const mix = (k: keyof BaseFrame) => a[k] + (b[k] - a[k]) * w;
  const out: ClipFrame = { scale: mix('scale'), panX: mix('panX'), panY: mix('panY'), x: mix('x'), y: mix('y') };
  for (const [k, , , d] of EXTRA) if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? d) + ((b[k] ?? d) - (a[k] ?? d)) * w;
  return out;
}
/**
 * Framing of a main-track clip: zoom (1–3) around the centre, pan inside the
 * overflow (-1..1, same maths as media layers), then offset of the whole
 * picture in frame units (-0.5..0.5). No frame = plain fit.
 */
export type ClipFrame = {
  scale: number; panX: number; panY: number; x?: number; y?: number;
  /** Degrees around the picture centre, 0–1 see-through, and the share cut off each edge. Missing = none. */
  rotation?: number; opacity?: number; cropL?: number; cropT?: number; cropR?: number; cropB?: number;
};
type BaseFrame = Required<Pick<ClipFrame, 'scale' | 'panX' | 'panY' | 'x' | 'y'>>;
/** The extra fields and their neutral values; stored only when changed. */
const EXTRA = [['rotation', -180, 180, 0], ['opacity', 0, 1, 1], ['cropL', 0, 0.9, 0], ['cropT', 0, 0.9, 0], ['cropR', 0, 0.9, 0], ['cropB', 0, 0.9, 0]] as const;
const clampN = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.min(hi, Math.max(lo, n));
};
/** Clamped frame values (defaults for missing fields). */
export function normFrame(f?: Partial<ClipFrame> | null): BaseFrame & ClipFrame {
  const out: BaseFrame & ClipFrame = {
    scale: clampN(f?.scale, 1, 4, 1), panX: clampN(f?.panX, -1, 1, 0), panY: clampN(f?.panY, -1, 1, 0),
    x: clampN(f?.x, -0.5, 0.5, 0), y: clampN(f?.y, -0.5, 0.5, 0),
  };
  for (const [k, lo, hi, d] of EXTRA) {
    const v = clampN(f?.[k], lo, hi, d);
    if (Math.abs(v - d) > 1e-3) out[k] = v;
  }
  return out;
}
/** True when the frame changes the picture (anything but 100 % / centred). */
export function frameActive(f?: Partial<ClipFrame> | null): boolean {
  if (!f) return false;
  const n = normFrame(f);
  return EXTRA.some(([k]) => n[k] !== undefined) || Math.abs(n.scale - 1) > 1e-3 || [n.panX, n.panY, n.x, n.y].some((v) => Math.abs(v) > 1e-3);
}
/** How far the framed picture overflows the frame on each side (fractions of W / H). */
export function frameOverflow(iw: number, ih: number, W: number, H: number, f?: Partial<ClipFrame> | null) {
  const n = normFrame(f);
  const s = Math.min(W / iw, H / ih) * n.scale;
  return { x: Math.max(0, (iw * s - W) / 2) / W, y: Math.max(0, (ih * s - H) / 2) / H };
}
/** Total picture shift along an axis (frame fractions, + = right / down): pan inside the overflow + offset. */
export function frameShift(f: Partial<ClipFrame> | null | undefined, axis: 'x' | 'y', ov: { x: number; y: number }) {
  const n = normFrame(f);
  return -(axis === 'x' ? n.panX : n.panY) * ov[axis] + n[axis];
}
/** Frame with a new total shift: pans first (no empty edges), the rest becomes an offset. */
export function withFrameShift(f: Partial<ClipFrame> | null | undefined, axis: 'x' | 'y', d: number, ov: { x: number; y: number }): ClipFrame {
  const n = normFrame(f);
  const o = ov[axis];
  let pan = 0;
  let off = d;
  if (o > 1e-6) {
    if (Math.abs(d) <= o) { pan = -d / o; off = 0; } else { pan = -Math.sign(d); off = d - Math.sign(d) * o; }
  }
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4 || 0;
  pan = r4(Math.min(1, Math.max(-1, pan)));
  off = r4(Math.min(0.5, Math.max(-0.5, off)));
  return axis === 'x' ? { ...n, panX: pan, x: off } : { ...n, panY: pan, y: off };
}
/** Placement of a clip picture (iw×ih) on a W×H frame. */
export function framedRect(iw: number, ih: number, W: number, H: number, f?: Partial<ClipFrame> | null, extraScale = 1) {
  const n = normFrame(f);
  const s = Math.min(W / iw, H / ih) * n.scale * extraScale;
  const w = iw * s;
  const h = ih * s;
  const ox = -Math.max(0, (w - W) / 2) * n.panX + n.x * W;
  const oy = -Math.max(0, (h - H) / 2) * n.panY + n.y * H;
  return { x: (W - w) / 2 + ox, y: (H - h) / 2 + oy, w, h };
}
/** 2D affine matrix [a, b, c, d, e, f] (canvas `transform()` order): x' = a x + c y + e, y' = b x + d y + f. */
export type Mat = [number, number, number, number, number, number];
export const applyMat = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export function invertMat(m: Mat): Mat {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c || 1;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
/** Main clip under timeline time t (same pick as the compositor's main track). */
export function mainClipAt<C extends SceneClip>(clips: C[], t: number): C | undefined {
  const s = [...clips].sort((a, b) => a.trackStart - b.trackStart);
  return s.find((x, i) => t >= x.trackStart && (t < x.trackStart + clipDuration(x) || i === s.length - 1));
}
/**
 * "Move with video": the transform the main clip's framing (Clip.frame + eased Clip.frames) applies to the
 * picture at time t, as a frame-pixel matrix. A point drawn at p on a plain-fit frame lands where the clip pixel
 * under p lands after zoom / pan / offset / rotation. null = identity (no framing).
 */
export function followMatrix(clips: SceneClip[], media: SceneMedia[], t: number, W: number, H: number,
  sizeOf?: (c: SceneClip) => { w: number; h: number }): Mat | null {
  const c = mainClipAt(clips, t);
  if (!c) return null;
  const f = frameAt(c.frame, c.frames, t);
  if (!frameActive(f)) return null;
  const m = media.find((x) => x.id === c.mediaId);
  const sz = sizeOf?.(c) ?? { w: m?.width || 16, h: m?.height || 9 };
  const r = framedRect(sz.w, sz.h, W, H, f);
  const r0 = framedRect(sz.w, sz.h, W, H, null);
  const k = r.w / r0.w;
  let out: Mat = [k, 0, 0, k, r.x - r0.x * k, r.y - r0.y * k];
  const rot = normFrame(f).rotation;
  if (rot) {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const co = Math.cos((rot * Math.PI) / 180);
    const si = Math.sin((rot * Math.PI) / 180);
    const [a, b, cc, d, e, ff] = out;
    // R(p) = c + rot(p - c), applied after the scale/shift.
    const R = (x: number, y: number) => [co * x - si * y, si * x + co * y];
    const [a2, b2] = R(a, b);
    const [c2, d2] = R(cc, d);
    const [e2, f2] = R(e - cx, ff - cy);
    out = [a2, b2, c2, d2, e2 + cx, f2 + cy];
  }
  return out;
}
export type SceneMedia = { id: string; kind: 'video' | 'image' | 'audio'; width?: number; height?: number };
export type Scene = {
  background: string;
  media: SceneMedia[];
  videoTrack: SceneClip[];
  layers: Layer[];
  tracks: Track[];
  captions: RenderCaption[]; // premium captions only (simple ones are libass / DOM)
  hideVideo?: boolean;
  hideCaptions?: boolean;
  /** Paused preview: stacked captions show all lines (no one-by-one). */
  allLines?: boolean;
};
export type CompositorEnv = {
  createCanvas(w: number, h: number): CanvasLike;
  /** Pixels of `mediaId` at source time `srcTime` for the item `key` (null = not ready). */
  frame(key: string, mediaId: string, srcTime: number): CanvasImageSource | null;
};

export const clipDuration = (c: SceneClip) => Math.max(0, (c.out - c.in) / (c.speed || 1));
const mediaSize = (scene: Scene, id: string, src: CanvasImageSource | null) => {
  const m = scene.media.find((x) => x.id === id);
  const s = src as unknown as { videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | null;
  const w = s?.videoWidth || s?.naturalWidth || s?.width || m?.width || 16;
  const h = s?.videoHeight || s?.naturalHeight || s?.height || m?.height || 9;
  return { w, h };
};

/** Timeline end of the main video track. */
export const mainDuration = (s: Scene) => s.videoTrack.reduce((a, c) => Math.max(a, c.trackStart + clipDuration(c)), 0);

// ---------------------------------------------------------------------------
// Main track
// ---------------------------------------------------------------------------

function clipFrame(_scene: Scene, env: CompositorEnv, c: SceneClip, t: number) {
  const src = Math.min(c.out - 1e-3, Math.max(c.in, c.in + (t - c.trackStart) * (c.speed || 1)));
  return env.frame(`clip:${c.id}`, c.mediaId, src);
}

/** The picture with the colour grade applied to its pixels (no larger than the output needs). */
function graded(env: CompositorEnv, key: string, img: CanvasImageSource, iw: number, ih: number, max: number, effects: Effect[], t: number): CanvasImageSource {
  const s = Math.min(1, max / Math.max(iw, ih));
  const w = Math.max(2, Math.round(iw * s));
  const h = Math.max(2, Math.round(ih * s));
  const cv = scratchCanvas(env, key, w, h);
  const c = cv.getContext('2d') as Ctx;
  c.clearRect(0, 0, w, h);
  c.drawImage(img, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h);
  gradePixels(d.data, effects, w, h, t);
  c.putImageData(d, 0, 0);
  return cv as unknown as CanvasImageSource;
}

function drawContain(ctx: Ctx, img: CanvasImageSource, iw: number, ih: number, W: number, H: number, o: Parameters<FrameDrawer>[1], frame?: ClipFrame | null) {
  const r = framedRect(iw, ih, W, H, frame, o.scale ?? 1);
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (o.filter && o.filter !== 'none') ctx.filter = o.filter;
  const x = r.x + (o.dx ?? 0);
  const y = r.y + (o.dy ?? 0);
  const n = normFrame(frame);
  if (n.opacity !== undefined) ctx.globalAlpha *= n.opacity;
  if (n.rotation) {
    ctx.translate(x + r.w / 2, y + r.h / 2);
    ctx.rotate((n.rotation * Math.PI) / 180);
    ctx.translate(-(x + r.w / 2), -(y + r.h / 2));
  }
  const [l, t, rt, b] = [n.cropL ?? 0, n.cropT ?? 0, n.cropR ?? 0, n.cropB ?? 0];
  if (l || t || rt || b) {
    ctx.beginPath();
    ctx.rect(x + l * r.w, y + t * r.h, Math.max(0, 1 - l - rt) * r.w, Math.max(0, 1 - t - b) * r.h);
    ctx.clip();
  }
  ctx.drawImage(img, x, y, r.w, r.h);
  ctx.restore();
}

function clipDrawer(scene: Scene, env: CompositorEnv, c: SceneClip, t: number, W: number, H: number): FrameDrawer {
  return (ctx, o) => {
    const img = clipFrame(scene, env, c, t);
    if (!img) return;
    const { w, h } = mediaSize(scene, c.mediaId, img);
    const f = effectFilter(c.effects, 0);
    const pic = hasGrade(c.effects) ? graded(env, `g:${c.id}`, img, w, h, Math.max(W, H), c.effects!, t) : img;
    drawContain(ctx, pic, w, h, W, H, { ...o, filter: [o.filter, f].filter((x) => x && x !== 'none').join(' ') || 'none' }, frameAt(c.frame, c.frames, t));
  };
}

function drawMain(ctx: Ctx, scene: Scene, t: number, W: number, H: number, env: CompositorEnv) {
  if (scene.hideVideo) return;
  const clips = [...scene.videoTrack].sort((a, b) => a.trackStart - b.trackStart);
  // Transition window around a cut: [cut - d/2, cut + d/2].
  for (let i = 1; i < clips.length; i++) {
    const tr = clips[i].transitionIn;
    if (!tr || tr.duration <= 0) continue;
    const cut = clips[i].trackStart;
    if (t >= cut - tr.duration / 2 && t < cut + tr.duration / 2) {
      const p = (t - (cut - tr.duration / 2)) / tr.duration;
      drawTransition(ctx, tr.type, p, clipDrawer(scene, env, clips[i - 1], t, W, H), clipDrawer(scene, env, clips[i], t, W, H), W, H, hashStr(clips[i].id));
      return;
    }
  }
  const c = clips.find((x, i) => t >= x.trackStart && (t < x.trackStart + clipDuration(x) || i === clips.length - 1));
  if (!c) return;
  const draw = clipDrawer(scene, env, c, t, W, H);
  draw(ctx, {});
  drawOverlayEffects(ctx, c.effects?.filter((e) => e.type !== 'bw'), { x: 0, y: 0, w: W, h: H }, t, W / 1080, env,
    (filter, dx) => draw(ctx, { filter, dx }));
}

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

/** Clip the box (centred on the origin) to the part a reveal has uncovered. */
function revealClip(ctx: Ctx, rv: { kind: RevealKind; q: number }, bw: number, bh: number) {
  const q = Math.max(0, Math.min(1, rv.q));
  ctx.beginPath();
  switch (rv.kind) {
    case 'wipeleft': ctx.rect(-bw / 2, -bh / 2, bw * q, bh); break;
    case 'wiperight': ctx.rect(bw / 2 - bw * q, -bh / 2, bw * q, bh); break;
    case 'wipeup': ctx.rect(-bw / 2, bh / 2 - bh * q, bw, bh * q); break;
    case 'wipedown': ctx.rect(-bw / 2, -bh / 2, bw, bh * q); break;
    case 'open': ctx.rect(-bw * q / 2, -bh / 2, bw * q, bh); break;
    case 'circle': ctx.arc(0, 0, Math.hypot(bw, bh) / 2 * q + 0.01, 0, Math.PI * 2); break;
  }
  ctx.clip();
}

/** Combined in/out transition state of a layer at time t. */
function transitionState(l: MediaLayer | TextLayer | AdjustLayer, t: number, W: number) {
  const seed = hashStr(l.id);
  const lt = t - l.start;
  const rt = l.end - t;
  let r: ReturnType<typeof layerTransition> = { ...NO_LAYER_TRANSITION };
  if (l.transIn && lt < l.transIn.duration) r = layerTransition(l.transIn.type, lt / l.transIn.duration, W, seed);
  else if (l.transOut && rt < l.transOut.duration) r = layerTransition(l.transOut.type, rt / l.transOut.duration, W, seed + 7);
  return r;
}

const BLEND: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', lighten: 'lighten', darken: 'darken', 'soft-light': 'soft-light',
};

// Per-layer scratch canvases (content + mask), reused between frames.
const scratch = new Map<string, CanvasLike>();
function scratchCanvas(env: CompositorEnv, key: string, w: number, h: number): CanvasLike {
  const k = `${key}:${w}x${h}`;
  let c = scratch.get(k);
  if (!c) {
    if (scratch.size > 48) scratch.clear();
    c = env.createCanvas(w, h);
    scratch.set(k, c);
  }
  return c;
}

const shadowOf = (m: MediaLayer['mask']): Shadow | null => (!m?.shadow ? null : m.shadow === true ? DEFAULT_SHADOW : m.shadow);

/**
 * Overlay layer. Drawn on its own canvas (box size) so crop, flip, chroma key,
 * effects, feathered / inverted masks and the drop shadow work the same in the
 * browser and in the export; then blended onto the frame with its transform.
 */
function drawMediaLayer(ctx: Ctx, scene: Scene, l: MediaLayer, t: number, W: number, H: number, env: CompositorEnv) {
  const a = animatedProps(l, t);
  const tr = transitionState(l, t, W);
  const k = W / 1080;
  const bw = a.w * W;
  const bh = a.h * H;
  const ow = Math.max(2, Math.min(4096, Math.ceil(bw)));
  const oh = Math.max(2, Math.min(4096, Math.ceil(bh)));
  const img = env.frame(`layer:${l.id}`, l.mediaId, layerSourceTime(l, t));
  const alpha = Math.max(0, Math.min(1, a.opacity)) * (tr.reveal ? 1 : tr.alpha);
  if (alpha <= 0 || (tr.reveal && tr.reveal.q <= 0)) { if (Math.max(0, Math.min(1, a.opacity)) > 0) postTransitionFx(ctx, tr, W, H); return; }

  // 1. Content (cover-fit, zoom, pan, flip) + effects on the layer canvas.
  const off = scratchCanvas(env, `c:${l.id}`, ow, oh);
  const o = off.getContext('2d') as Ctx;
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalCompositeOperation = 'source-over';
  o.globalAlpha = 1;
  o.filter = 'none';
  o.clearRect(0, 0, ow, oh);
  o.translate(ow / 2, oh / 2);
  const content = (filter: string, dx = 0) => {
    if (!img) return;
    const { w, h } = mediaSize(scene, l.mediaId, img);
    const s = Math.max(bw / w, bh / h) * Math.max(0.05, a.scale);
    const dw = w * s;
    const dh = h * s;
    const ox = -Math.max(0, (dw - bw) / 2) * a.panX;
    const oy = -Math.max(0, (dh - bh) / 2) * a.panY;
    o.save();
    if (filter !== 'none') o.filter = filter;
    o.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
    o.drawImage(img, -dw / 2 + ox + dx, -dh / 2 + oy, dw, dh);
    o.restore();
  };
  content(effectFilter(l.effects, (a.blur + tr.blur) * k, k));

  // 2. Chroma key on the straight-alpha pixels (before effects that add light).
  const grade = hasGrade(l.effects);
  if ((l.chroma?.on || grade) && img) {
    const d = o.getImageData(0, 0, ow, oh);
    if (l.chroma?.on) chromaKey(d.data, l.chroma);
    if (grade) gradePixels(d.data, l.effects!, ow, oh, t);
    o.putImageData(d, 0, 0);
  }
  drawOverlayEffects(o, l.effects?.filter((e) => e.type !== 'bw'), { x: -bw / 2, y: -bh / 2, w: bw, h: bh }, t, k, env,
    (filter, dx) => content(filter, dx));
  if (tr.pixel > 0) pixelateCanvas(o, tr.pixel);

  // 3. Mask = shape (feathered, optionally inverted) ∩ crop rectangle.
  const cl = Math.min(0.95, Math.max(0, a.cropL)) * bw;
  const ct = Math.min(0.95, Math.max(0, a.cropT)) * bh;
  const cr = Math.min(0.95, Math.max(0, a.cropR)) * bw;
  const cb = Math.min(0.95, Math.max(0, a.cropB)) * bh;
  const cropped = cl + ct + cr + cb > 0.5;
  const shaped = !!l.mask && (l.mask.shape !== 'rect' || !!l.mask.edge || !!l.mask.feather || !!l.mask.invert);
  if (shaped || cropped) {
    const mc = scratchCanvas(env, `m:${l.id}`, ow, oh);
    const m = mc.getContext('2d') as Ctx;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.filter = 'none';
    m.clearRect(0, 0, ow, oh);
    m.translate(ow / 2, oh / 2);
    const feather = (l.mask?.feather ?? 0) * k;
    if (l.mask?.invert) {
      m.fillStyle = '#fff';
      m.fillRect(-ow / 2, -oh / 2, ow, oh);
      m.globalCompositeOperation = 'destination-out';
    }
    if (feather > 0.3) m.filter = `blur(${(feather / 2).toFixed(2)}px)`;
    if (shaped) {
      // Feathered shapes shrink by the feather so the soft edge stays inside the box.
      const inset = feather > 0.3 && !l.mask?.invert ? feather : 0;
      maskPath(m, l.mask, Math.max(1, bw - inset * 2), Math.max(1, bh - inset * 2), k, t);
    } else {
      m.beginPath();
      m.rect(-bw / 2, -bh / 2, bw, bh);
    }
    m.fillStyle = '#fff';
    m.fill();
    m.filter = 'none';
    m.globalCompositeOperation = 'destination-in';
    m.fillStyle = '#fff';
    m.fillRect(-bw / 2 + cl, -bh / 2 + ct, Math.max(0, bw - cl - cr), Math.max(0, bh - ct - cb));
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(mc as unknown as CanvasImageSource, 0, 0);
    o.globalCompositeOperation = 'source-over';
  }

  // 4. Border + divider edge drawn on the layer (follow the shape, inside the crop).
  o.setTransform(1, 0, 0, 1, ow / 2, oh / 2);
  if (!l.mask?.invert && l.mask?.border && l.mask.border.width > 0) {
    o.save();
    if (cropped) { o.beginPath(); o.rect(-bw / 2 + cl, -bh / 2 + ct, bw - cl - cr, bh - ct - cb); o.clip(); }
    maskPath(o, l.mask, bw, bh, k, t);
    o.lineWidth = l.mask.border.width * k * 2; // half falls outside the shape and is clipped
    o.strokeStyle = l.mask.border.color;
    o.save();
    maskPath(o, l.mask, bw, bh, k, t);
    o.clip();
    maskPath(o, l.mask, bw, bh, k, t);
    o.stroke();
    o.restore();
    o.restore();
  }
  o.setTransform(1, 0, 0, 1, 0, 0);

  // 5. Onto the frame: blend, opacity, transform, drop shadow.
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.globalCompositeOperation = BLEND[l.blend] ?? 'source-over';
  ctx.translate(a.x * W + tr.dx, a.y * H + tr.dy);
  ctx.rotate(((a.rotation + tr.rot) * Math.PI) / 180);
  ctx.scale(tr.scale * tr.sx, tr.scale * tr.sy);
  if (tr.reveal) revealClip(ctx, tr.reveal, bw, bh);
  const sh = shadowOf(l.mask);
  if (sh) {
    ctx.shadowColor = sh.color;
    ctx.shadowBlur = sh.blur * k;
    ctx.shadowOffsetX = sh.dx * k;
    ctx.shadowOffsetY = sh.dy * k;
  }
  ctx.drawImage(off as unknown as CanvasImageSource, -bw / 2, -bh / 2, ow, oh);
  ctx.shadowColor = 'rgba(0,0,0,0)';
  if (l.mask?.edge && !l.mask.invert) strokeEdge(ctx, l.mask.edge, bw, bh, k, t); // divider can overhang the box
  ctx.restore();
  postTransitionFx(ctx, tr, W, H);
}

/** Full-frame flash / light leak while a layer transitions. */
function postTransitionFx(ctx: Ctx, tr: LayerTransitionState, W: number, H: number) {
  if (tr.burn > 0) drawFilmBurn(ctx, W, H, tr.burn, tr.burnP, 11);
  if (tr.wipe >= 0) drawWhiteWipe(ctx, W, H, tr.wipe);
  if (tr.dark > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${tr.dark.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (tr.flash > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${(0.9 * tr.flash).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (tr.leak > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(W * 0.25, H * 0.3, 0, W * 0.25, H * 0.3, Math.max(W, H) * 0.8);
    g.addColorStop(0, `rgba(255,170,80,${(0.85 * tr.leak).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

function drawTextLayer(ctx: Ctx, l: TextLayer, t: number, W: number, H: number, images: (id: string) => CanvasImageSource | null, env: CompositorEnv) {
  const a = animatedProps(l, t);
  const tr = transitionState(l, t, W);
  const alpha = Math.max(0, Math.min(1, a.opacity)) * tr.alpha;
  if (alpha <= 0) { if (a.opacity > 0) postTransitionFx(ctx, tr, W, H); return; }
  const mode = BLEND[l.blend] ?? 'source-over';
  // A blend mode or opacity must apply to the finished text (fill + outline + shadow together), not to each
  // stroke on its own, or the pieces blend into each other and the text looks muddy. So draw it on its own
  // canvas first, then put that onto the frame once.
  const whole = mode !== 'source-over' || alpha < 1;
  const off = whole ? scratchCanvas(env, `t:${l.id}`, W, H) : null;
  const c = off ? (off.getContext('2d') as Ctx) : ctx;
  c.save();
  if (off) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.filter = 'none';
    c.clearRect(0, 0, W, H);
  }
  c.translate(a.x * W + tr.dx, a.y * H + tr.dy);
  c.rotate(((a.rotation + tr.rot) * Math.PI) / 180);
  const s = a.scale * tr.scale;
  c.scale(s * tr.sx, s * tr.sy);
  if (a.blur + tr.blur > 0.3) c.filter = `blur(${((a.blur + tr.blur) * (W / 1080)).toFixed(1)}px)`;
  drawTemplate(c, l, t - l.start, l.end - l.start, W, H, { image: images });
  c.restore();
  if (off) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.globalCompositeOperation = mode;
    ctx.drawImage(off as unknown as CanvasImageSource, 0, 0);
    ctx.restore();
  }
  postTransitionFx(ctx, tr, W, H);
}

function drawAdjustLayer(ctx: Ctx, l: AdjustLayer, t: number, W: number, H: number, env: CompositorEnv, target: CanvasLike) {
  const a = animatedProps(l, t);
  const alpha = Math.max(0, Math.min(1, a.opacity)) * transitionState(l, t, W).alpha;
  if (alpha <= 0) return;
  const filter = effectFilter(l.effects, a.blur * (W / 1080), W / 1080);
  const grade = hasGrade(l.effects);
  const needsCopy = grade || filter !== 'none' || l.effects?.some((e) => e.type === 'glow' || e.type === 'motionblur');
  let snap: CanvasLike | null = null;
  if (needsCopy) {
    snap = env.createCanvas(W, H);
    (snap.getContext('2d') as Ctx).drawImage(target as unknown as CanvasImageSource, 0, 0);
  }
  if (snap && grade) {
    const c = snap.getContext('2d') as Ctx;
    const d = c.getImageData(0, 0, W, H);
    gradePixels(d.data, l.effects!, W, H, t);
    c.putImageData(d, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (snap && (grade || filter !== 'none')) {
    ctx.filter = filter;
    ctx.drawImage(snap as unknown as CanvasImageSource, 0, 0);
    ctx.filter = 'none';
  }
  drawOverlayEffects(ctx, l.effects?.filter((e) => e.type !== 'bw'), { x: 0, y: 0, w: W, h: H }, t, W / 1080, env,
    snap ? (f, dx) => { ctx.save(); if (f !== 'none') ctx.filter = f; ctx.drawImage(snap as unknown as CanvasImageSource, dx, 0); ctx.restore(); } : undefined);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

/** Draw the complete frame at time t into `target` (W×H). */
export function drawFrame(target: CanvasLike, scene: Scene, t: number, W: number, H: number, env: CompositorEnv): void {
  const ctx = target.getContext('2d') as Ctx;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.fillStyle = scene.background || '#000000';
  ctx.fillRect(0, 0, W, H);
  drawMain(ctx, scene, t, W, H, env);
  const images = (id: string) => env.frame(`img:${id}`, id, 0);
  const visible = visualLayersAt(scene.layers, scene.tracks, t);
  for (const l of visible) {
    if (l.kind === 'media' && l.front) continue; // drawn after the captions
    if (l.kind === 'media') drawMediaLayer(ctx, scene, l, t, W, H, env);
    else if (l.kind === 'text') drawTextLayer(ctx, l, t, W, H, images, env);
    else drawAdjustLayer(ctx, l, t, W, H, env, target);
  }
  if (!scene.hideCaptions && scene.captions.length) {
    let snap: CanvasLike | null = null;
    const follow = scene.captions.some((c) => c.followVideo)
      ? followMatrix(scene.videoTrack, scene.media, t, W, H, (c) => mediaSize(scene, c.mediaId, clipFrame(scene, env, c, t)))
      : null;
    drawCaptions(ctx, scene.captions, t, W, H, {
      allLines: scene.allLines,
      follow,
      backdrop: (c, rect) => {
        if (!snap) {
          snap = env.createCanvas(W, H);
          (snap.getContext('2d') as Ctx).drawImage(target as unknown as CanvasImageSource, 0, 0);
        }
        c.save();
        c.filter = `blur(${Math.max(4, Math.round(W * 0.012))}px)`;
        c.drawImage(snap as unknown as CanvasImageSource, 0, 0);
        c.restore();
        void rect;
      },
    });
  }
  // Person cut-outs go on top of text and captions, so the text looks like it is behind the person.
  for (const l of visible) if (l.kind === 'media' && l.front) drawMediaLayer(ctx, scene, l, t, W, H, env);
  ctx.restore();
}

/** Every media item the scene needs at time t (lets decoders prefetch / start / stop). */
export function activeSources(scene: Scene, t: number, lookahead = 0.6): { key: string; mediaId: string; srcTime: number }[] {
  const out: { key: string; mediaId: string; srcTime: number }[] = [];
  for (const c of scene.videoTrack) {
    const pad = (c.transitionIn?.duration ?? 0) / 2 + 0.3;
    if (t >= c.trackStart - pad - lookahead && t < c.trackStart + clipDuration(c) + 0.6) {
      out.push({ key: `clip:${c.id}`, mediaId: c.mediaId, srcTime: Math.min(c.out, Math.max(c.in, c.in + (t - c.trackStart) * (c.speed || 1))) });
    }
  }
  for (const l of scene.layers) {
    if (l.kind !== 'media') continue;
    if (t >= l.start - lookahead && t < l.end) out.push({ key: `layer:${l.id}`, mediaId: l.mediaId, srcTime: layerSourceTime(l, t) });
  }
  return out;
}

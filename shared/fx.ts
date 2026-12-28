// Effects, transitions and masks for the compositor (Canvas 2D only).
// Deterministic: any "random" value comes from a seeded hash, so the preview
// and the export draw the same thing for the same frame.

import type { Edge, Effect, Mask, TransitionType } from './layers.ts';
import { mosaic } from './pixelFx.ts';

type Ctx = CanvasRenderingContext2D;
export type CanvasLike = { width: number; height: number; getContext(type: '2d'): unknown };
export type Env = {
  createCanvas(w: number, h: number): CanvasLike;
};

/** Seeded pseudo-random in [0,1). */
export function rand(seed: number, i: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}
export const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const easeOutCubic = (p: number) => 1 - Math.pow(1 - clamp01(p), 3);
export const easeInOutCubic = (p: number) => { const x = clamp01(p); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

// ---------------------------------------------------------------------------
// Masks (path centred on 0,0 with box size bw×bh)
// ---------------------------------------------------------------------------

function edgePoints(edge: Edge, bw: number, bh: number, k: number, t = 0): [number, number][] {
  const phase = edge.type === 'wave' ? (edge.speed ?? 0) * t : 0; // in wavelengths
  const amp = edge.amplitude * k;
  const wl = Math.max(20, edge.wavelength * k);
  const sign = edge.side === 'bottom' ? 1 : -1;
  const base = (sign * bh) / 2;
  const pts: [number, number][] = [];
  const steps = Math.max(24, Math.ceil(bw / (k * 6)));
  for (let i = 0; i <= steps; i++) {
    const x = -bw / 2 + (bw * i) / steps;
    let off = 0;
    if (edge.type === 'wave') off = amp * (1 + Math.sin((2 * Math.PI * (x + bw / 2)) / wl - 2 * Math.PI * phase)); // 0..2amp, inside the box
    else if (edge.type === 'torn') off = amp * 2 * rand(7, Math.floor(i / 2)) * (i % 2 ? 1 : 0.55);
    pts.push([x, base - sign * off]);
  }
  return pts;
}

/** Trace the mask outline into the current path. */
export function maskPath(ctx: Ctx, mask: Mask | undefined, bw: number, bh: number, k: number, t = 0): void {
  ctx.beginPath();
  if (mask?.shape === 'circle') {
    ctx.ellipse(0, 0, Math.min(bw, bh) / 2, Math.min(bw, bh) / 2, 0, 0, Math.PI * 2);
    return;
  }
  if (mask?.shape === 'heart') {
    // Heart fitted to the box (unit path scaled to bw×bh).
    const sx = bw / 2;
    const sy = bh / 2;
    ctx.moveTo(0, 0.95 * sy);
    ctx.bezierCurveTo(-0.15 * sx, 0.8 * sy, -1 * sx, 0.25 * sy, -1 * sx, -0.35 * sy);
    ctx.bezierCurveTo(-1 * sx, -0.85 * sy, -0.45 * sx, -1.05 * sy, 0, -0.6 * sy);
    ctx.bezierCurveTo(0.45 * sx, -1.05 * sy, 1 * sx, -0.85 * sy, 1 * sx, -0.35 * sy);
    ctx.bezierCurveTo(1 * sx, 0.25 * sy, 0.15 * sx, 0.8 * sy, 0, 0.95 * sy);
    ctx.closePath();
    return;
  }
  if (mask?.shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.45 : 1;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(a) * r * (bw / 2);
      const y = Math.sin(a) * r * (bh / 2) + bh * 0.05; // optical centre
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    return;
  }
  if (mask?.shape === 'round' && !mask.edge) {
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min((mask.radius ?? 24) * k, bw / 2, bh / 2));
    return;
  }
  const e = mask?.edge;
  if (!e) {
    ctx.rect(-bw / 2, -bh / 2, bw, bh);
    return;
  }
  const pts = edgePoints(e, bw, bh, k, t);
  if (e.side === 'bottom') {
    ctx.moveTo(-bw / 2, -bh / 2);
    ctx.lineTo(bw / 2, -bh / 2);
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
  } else {
    ctx.moveTo(-bw / 2, bh / 2);
    ctx.lineTo(bw / 2, bh / 2);
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

/** Divider stroke along the masked edge (e.g. the red wave under a split-top overlay). */
export function strokeEdge(ctx: Ctx, edge: Edge, bw: number, bh: number, k: number, t = 0): void {
  if (edge.thickness <= 0) return;
  const pts = edgePoints(edge, bw, bh, k, t);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineWidth = edge.thickness * k;
  ctx.strokeStyle = edge.color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

/** CSS filter for effects that change pixels (black & white). */
export function effectFilter(effects: Effect[] | undefined, blurPx: number, k = 1): string {
  const parts: string[] = [];
  if (blurPx > 0.3) parts.push(`blur(${blurPx.toFixed(1)}px)`);
  for (const e of effects ?? []) {
    const a = clamp01(e.amount);
    switch (e.type) {
      case 'bw': parts.push(`grayscale(${a})`); break;
      case 'vivid': parts.push(`saturate(${(1 + 0.8 * a).toFixed(3)}) contrast(${(1 + 0.15 * a).toFixed(3)})`); break;
      case 'moody': parts.push(`contrast(${(1 + 0.25 * a).toFixed(3)}) brightness(${(1 - 0.18 * a).toFixed(3)}) saturate(${(1 - 0.3 * a).toFixed(3)})`); break;
      case 'faded': parts.push(`contrast(${(1 - 0.25 * a).toFixed(3)}) brightness(${(1 + 0.1 * a).toFixed(3)}) saturate(${(1 - 0.25 * a).toFixed(3)})`); break;
      case 'cinema': parts.push(`contrast(${(1 + 0.2 * a).toFixed(3)}) saturate(${(1 - 0.1 * a).toFixed(3)}) sepia(${(0.12 * a).toFixed(3)}) brightness(${(1 - 0.05 * a).toFixed(3)})`); break;
      case 'outline': { // coloured edge that follows the layer's alpha (a person cut-out): tight rings plus a soft halo
        const c = e.color ?? '#ff2a2a', w = (0.6 + 2.4 * a) * k;
        parts.push(`drop-shadow(0 0 ${(w * 0.4).toFixed(2)}px ${c}) drop-shadow(0 0 ${(w * 0.4).toFixed(2)}px ${c}) drop-shadow(0 0 ${(w * 4).toFixed(2)}px ${c})`);
        break;
      }
      case 'dim': parts.push(`brightness(${(1 - 0.75 * a).toFixed(3)})`); break;
      case 'brighten': parts.push(`brightness(${(1 + 0.6 * a).toFixed(3)})`); break;
      case 'contrast': parts.push(`contrast(${(1 + 0.8 * a).toFixed(3)})`); break;
      case 'saturate': parts.push(`saturate(${(1 + 1.5 * a).toFixed(3)})`); break;
    }
  }
  return parts.length ? parts.join(' ') : 'none';
}

const grainCache = new Map<number, CanvasLike>();
function grainTile(env: Env, frame: number): CanvasLike {
  const key = frame % 6;
  let c = grainCache.get(key);
  if (c) return c;
  c = env.createCanvas(160, 160);
  const g = c.getContext('2d') as Ctx;
  const img = g.createImageData(160, 160);
  for (let i = 0; i < 160 * 160; i++) {
    const v = Math.floor(rand(1000 + key, i) * 255);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainCache.set(key, c);
  return c;
}

/**
 * Overlay-type effects drawn over the rect (x,y,w,h) in the current transform.
 * `redraw(filter)` draws the layer content again (for glow / motion blur).
 */
export function drawOverlayEffects(
  ctx: Ctx, effects: Effect[] | undefined, rect: { x: number; y: number; w: number; h: number }, t: number, k: number, env: Env,
  redraw?: (filter: string, dx: number) => void,
): void {
  if (!effects?.length) return;
  const { x, y, w, h } = rect;
  const frame = Math.floor(t * 30);
  for (const e of effects) {
    const a = clamp01(e.amount);
    if (a <= 0) continue;
    ctx.save();
    switch (e.type) {
      case 'vignette': {
        const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.25, x + w / 2, y + h / 2, Math.hypot(w, h) * 0.62);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, `rgba(0,0,0,${(0.85 * a).toFixed(3)})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        break;
      }
      case 'grain': {
        const pat = ctx.createPattern(grainTile(env, frame) as unknown as CanvasImageSource, 'repeat');
        if (pat) {
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha *= 0.45 * a;
          ctx.fillStyle = pat;
          ctx.fillRect(x, y, w, h);
        }
        break;
      }
      case 'lightleak': {
        ctx.globalCompositeOperation = 'screen';
        const blobs = [
          { cx: 0.15 + 0.25 * Math.sin(t * 0.7), cy: 0.2, r: 0.75, c: '255,140,60' },
          { cx: 0.9, cy: 0.35 + 0.25 * Math.cos(t * 0.5), r: 0.6, c: '255,70,90' },
        ];
        for (const b of blobs) {
          const g = ctx.createRadialGradient(x + b.cx * w, y + b.cy * h, 0, x + b.cx * w, y + b.cy * h, b.r * Math.max(w, h));
          g.addColorStop(0, `rgba(${b.c},${(0.65 * a).toFixed(3)})`);
          g.addColorStop(1, `rgba(${b.c},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x, y, w, h);
        }
        break;
      }
      case 'tint': {
        ctx.globalCompositeOperation = 'color';
        ctx.globalAlpha *= 0.7 * a;
        ctx.fillStyle = e.color || '#ff8a3d';
        ctx.fillRect(x, y, w, h);
        break;
      }
      case 'tunnel': {
        ctx.globalCompositeOperation = 'screen';
        ctx.strokeStyle = e.color || '#ffffff';
        ctx.lineCap = 'round';
        const cx = x + w / 2;
        const cy = y + h / 2;
        const R = Math.hypot(w, h) / 2;
        for (let i = 0; i < 90; i++) {
          const ang = rand(42, i) * Math.PI * 2;
          const speed = 0.6 + rand(43, i) * 1.2;
          const ph = (rand(44, i) + t * speed) % 1;
          const r1 = R * (0.12 + ph * 0.9);
          const len = R * (0.08 + 0.22 * ph);
          ctx.globalAlpha = a * (0.25 + 0.6 * ph);
          ctx.lineWidth = k * (1.5 + 4 * ph);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          ctx.lineTo(cx + Math.cos(ang) * (r1 + len), cy + Math.sin(ang) * (r1 + len));
          ctx.stroke();
        }
        break;
      }
      case 'glow': {
        if (redraw) {
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha *= 0.55 * a;
          redraw(`blur(${(14 * k).toFixed(1)}px) brightness(1.25)`, 0);
        }
        break;
      }
      case 'motionblur': {
        if (redraw) {
          for (const dx of [-1, 1, -2, 2]) {
            ctx.globalAlpha = 0.18 * a;
            redraw('none', dx * 10 * k * a);
          }
        }
        break;
      }
      case 'bw':
        break; // handled as a filter while drawing
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

export type FrameDrawer = (ctx: Ctx, o: { scale?: number; dx?: number; dy?: number; filter?: string; alpha?: number }) => void;

/**
 * Film burn (reference reel 2): an orange flare sweeps left -> right with p, burns to near white at amt = 1, plus two
 * thin dark scratches. amt 0..1 = strength (0 -> 1 -> 0 over a cut).
 */
export function drawFilmBurn(ctx: Ctx, W: number, H: number, amt: number, p: number, seed: number): void {
  const a = clamp01(amt);
  if (a <= 0) return;
  const cx = W * (-0.2 + 1.4 * clamp01(p));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const band = ctx.createLinearGradient(cx - W * 0.8, 0, cx + W * 0.5, 0);
  band.addColorStop(0, 'rgba(255,90,20,0)');
  band.addColorStop(0.45, `rgba(255,110,30,${(0.85 * a).toFixed(3)})`);
  band.addColorStop(0.75, `rgba(255,200,110,${(0.95 * a).toFixed(3)})`);
  band.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(cx, H * 0.4, 0, cx, H * 0.4, Math.max(W, H) * 0.7);
  g.addColorStop(0, `rgba(255,244,214,${a.toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const white = clamp01((a - 0.6) / 0.4); // burnt through: near white at the peak
  if (white > 0) {
    ctx.fillStyle = `rgba(255,250,236,${(0.92 * white).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.strokeStyle = `rgba(30,15,10,${(0.55 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, 2.5 * (W / 1080));
  for (let s = 0; s < 2; s++) {
    const x = W * (0.3 + 0.5 * rand(seed + 50 + s, 1));
    ctx.beginPath();
    ctx.moveTo(x, -10);
    ctx.bezierCurveTo(x + W * 0.08 * (rand(seed + 60 + s, 1) - 0.5), H * 0.35, x - W * 0.1 * rand(seed + 70 + s, 1), H * 0.65, x + W * 0.04, H + 10);
    ctx.stroke();
  }
  ctx.restore();
}

/** White wipe: hard-edged white panel moving left -> right (covers the left half at p 0.2, all at 0.4–0.6, the right half at 0.8). */
export function whiteWipeSpan(p: number): [number, number] {
  return [clamp01((p - 0.6) / 0.4), clamp01(p / 0.4)];
}
export function drawWhiteWipe(ctx: Ctx, W: number, H: number, p: number): void {
  const [l, r] = whiteWipeSpan(p);
  if (r <= l) return;
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.floor(l * W), 0, Math.ceil((r - l) * W), H);
  ctx.restore();
}

/** Pixelate what is already on ctx's canvas: blocks of `frac` x the canvas width (no-op under 2 px). */
export function pixelateCanvas(ctx: Ctx, frac: number): void {
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  const size = frac * cw;
  if (!(size >= 2) || !cw || !ch) return;
  const d = ctx.getImageData(0, 0, cw, ch);
  mosaic(d.data, cw, ch, size);
  ctx.putImageData(d, 0, 0);
}
/** Biggest pixelate block (share of the width) at the cut: measured 4–13 % on the reference. */
export const PIXELATE_MAX = 0.1;

/** Main-track transition between clip A (outgoing) and B (incoming) at progress p (0..1). */
export function drawTransition(ctx: Ctx, type: TransitionType, p: number, A: FrameDrawer, B: FrameDrawer, W: number, H: number, seed: number): void {
  const k = W / 1080;
  const mid = 1 - Math.abs(2 * p - 1); // 0 → 1 → 0
  switch (type) {
    case 'pop': case 'slideup': case 'slidedown': case 'slideleft': case 'slideright':
    case 'wipeleft': case 'wiperight': case 'wipeup': case 'wipedown': case 'circle': case 'open': case 'blurin': case 'bouncein': case 'elastic': case 'spin': case 'swingin': case 'flip': case 'dropin': case 'stretch': case 'corner': // overlay-only entrances: a cut between clips just dissolves
    case 'dissolve':
      A(ctx, {});
      B(ctx, { alpha: easeInOutCubic(p) });
      return;
    case 'flash':
      (p < 0.5 ? A : B)(ctx, {});
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${Math.pow(mid, 0.7).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      return;
    case 'filmburn':
      (p < 0.5 ? A : B)(ctx, {});
      drawFilmBurn(ctx, W, H, Math.pow(mid, 0.6), p, seed);
      return;
    case 'pixelate':
      (p < 0.5 ? A : B)(ctx, {});
      pixelateCanvas(ctx, PIXELATE_MAX * Math.pow(mid, 1.5));
      return;
    case 'whitewipe':
      (p < 0.5 ? A : B)(ctx, {});
      drawWhiteWipe(ctx, W, H, p);
      return;
    case 'dipblack':
      (p < 0.5 ? A : B)(ctx, {});
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, mid * 2).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      return;
    case 'lightleak': {
      A(ctx, {});
      B(ctx, { alpha: easeInOutCubic(p) });
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(W * (0.2 + 0.6 * p), H * 0.3, 0, W * (0.2 + 0.6 * p), H * 0.3, Math.max(W, H) * 0.8);
      g.addColorStop(0, `rgba(255,170,80,${(0.9 * mid).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(255,90,60,${(0.45 * mid).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      return;
    }
    case 'zoomin': {
      const blur = (filter: number) => (filter > 0.3 ? `blur(${filter.toFixed(1)}px)` : 'none');
      if (p < 0.5) A(ctx, { scale: 1 + 0.6 * easeInOutCubic(p * 2), filter: blur(28 * k * easeInOutCubic(p * 2)) });
      else B(ctx, { scale: 1 + 0.6 * (1 - easeOutCubic((p - 0.5) * 2)), filter: blur(28 * k * (1 - easeOutCubic((p - 0.5) * 2))) });
      return;
    }
    case 'zoomout': {
      const q = easeInOutCubic(p);
      B(ctx, { scale: 1 + 0.35 * (1 - q), filter: `blur(${(20 * k * (1 - q)).toFixed(1)}px)` });
      A(ctx, { scale: 1 - 0.35 * q, alpha: 1 - q, filter: `blur(${(20 * k * q).toFixed(1)}px)` });
      return;
    }
    case 'whipleft':
    case 'whipright': {
      const dir = type === 'whipleft' ? -1 : 1;
      const q = easeInOutCubic(p);
      const blur = `blur(${(36 * k * mid).toFixed(1)}px)`;
      A(ctx, { dx: dir * W * q, filter: blur });
      B(ctx, { dx: dir * (W * q - W), filter: blur });
      return;
    }
    case 'shake': {
      const amp = 0.035 * W * mid;
      const i = Math.floor(p * 24);
      (p < 0.5 ? A : B)(ctx, { dx: (rand(seed, i) - 0.5) * 2 * amp, dy: (rand(seed + 1, i) - 0.5) * 2 * amp, scale: 1 + 0.06 * mid });
      return;
    }
    case 'glitch': {
      const src = p < 0.5 ? A : B;
      src(ctx, {});
      const i = Math.floor(p * 20);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      src(ctx, { dx: 12 * k * mid, alpha: 0.5 * mid, filter: 'sepia(1) saturate(6) hue-rotate(-50deg)' });
      src(ctx, { dx: -12 * k * mid, alpha: 0.5 * mid, filter: 'sepia(1) saturate(6) hue-rotate(150deg)' });
      ctx.restore();
      for (let s = 0; s < 7; s++) {
        if (rand(seed + s, i) > mid) continue;
        const y = rand(seed + 10 + s, i) * H;
        const h = (0.02 + rand(seed + 20 + s, i) * 0.06) * H;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y, W, h);
        ctx.clip();
        src(ctx, { dx: (rand(seed + 30 + s, i) - 0.5) * 0.15 * W });
        ctx.restore();
      }
      return;
    }
  }
}

/** How an overlay/text layer looks while it transitions in (p: 0→1) or out (p: 1→0). */
/** Clip shapes a layer is revealed through (overlay-only entrances). */
export type RevealKind = 'wipeleft' | 'wiperight' | 'wipeup' | 'wipedown' | 'circle' | 'open';

/** Layer transition state when nothing runs. burn / wipe / dark: full-frame film burn, white wipe progress (-1 = off),
 *  black dip; pixel: pixelate block size (share of the layer width). */
export const NO_LAYER_TRANSITION = {
  alpha: 1, scale: 1, dx: 0, dy: 0, blur: 0, flash: 0, leak: 0, rot: 0, sx: 1, sy: 1, reveal: null as null | { kind: RevealKind; q: number },
  burn: 0, burnP: 0, pixel: 0, wipe: -1, dark: 0,
};
export type LayerTransitionState = typeof NO_LAYER_TRANSITION;

export function layerTransition(type: TransitionType, p: number, W: number, seed: number): LayerTransitionState {
  const q = easeOutCubic(p);
  const k = W / 1080;
  const r = { ...NO_LAYER_TRANSITION };
  const mid = 1 - Math.abs(2 * p - 1);
  switch (type) {
    case 'filmburn': r.alpha = p < 0.5 ? 0 : 1; r.burn = Math.pow(mid, 0.6); r.burnP = p; break;
    case 'pixelate': r.alpha = Math.min(1, p * 3); r.pixel = PIXELATE_MAX * Math.pow(1 - clamp01(p), 1.5); break;
    case 'whitewipe': r.alpha = p < 0.5 ? 0 : 1; r.wipe = p; break;
    case 'dipblack': r.alpha = p < 0.5 ? 0 : 1; r.dark = Math.min(1, mid * 2); break;
    case 'dissolve': r.alpha = q; break;
    case 'flash': r.alpha = q; r.flash = 1 - Math.abs(2 * p - 1); break;
    case 'lightleak': r.alpha = q; r.leak = 1 - Math.abs(2 * p - 1); break;
    case 'zoomin': r.scale = 0.6 + 0.4 * q; r.alpha = Math.min(1, p * 2); r.blur = 24 * k * (1 - q); break;
    case 'zoomout': r.scale = 1.5 - 0.5 * q; r.alpha = q; r.blur = 24 * k * (1 - q); break;
    case 'pop': { const c = 1.70158, b = p - 1; r.scale = 0.5 + 0.5 * (1 + (c + 1) * b * b * b + c * b * b); r.alpha = Math.min(1, p * 3); break; }
    case 'slideup': r.dy = 0.8 * W * (1 - q); r.alpha = Math.min(1, p * 3); break;
    case 'slidedown': r.dy = -0.8 * W * (1 - q); r.alpha = Math.min(1, p * 3); break;
    case 'wipeleft': case 'wiperight': case 'wipeup': case 'wipedown': case 'circle': case 'open':
      r.reveal = { kind: type, q: easeInOutCubic(p) }; r.alpha = p; break; // media layers clip to the shape (alpha is only used by text, which fades)
    case 'blurin': r.blur = 40 * k * (1 - q); r.alpha = Math.min(1, p * 2.5); break;
    case 'bouncein': { const n = 7.5625; let x = p; let b: number;
      if (x < 1 / 2.75) b = n * x * x; else if (x < 2 / 2.75) { x -= 1.5 / 2.75; b = n * x * x + 0.75; } else if (x < 2.5 / 2.75) { x -= 2.25 / 2.75; b = n * x * x + 0.9375; } else { x -= 2.625 / 2.75; b = n * x * x + 0.984375; }
      r.dy = -0.6 * W * (1 - b); r.alpha = Math.min(1, p * 4); break; }
    case 'elastic': r.scale = p >= 1 ? 1 : 1 - Math.cos(p * Math.PI * 4.5) * (1 - p) ** 2; r.alpha = Math.min(1, p * 4); break;
    case 'spin': r.rot = -200 * (1 - q); r.scale = 0.3 + 0.7 * q; r.alpha = Math.min(1, p * 2); break;
    case 'swingin': r.rot = 35 * Math.cos(p * Math.PI * 3) * (1 - p); r.alpha = Math.min(1, p * 3); break;
    case 'flip': r.sx = Math.max(0.02, Math.sin((q * Math.PI) / 2)); r.alpha = Math.min(1, p * 3); break;
    case 'dropin': { const fall = Math.min(1, p / 0.65), land = clamp01((p - 0.65) / 0.35), squash = Math.sin(land * Math.PI) * 0.22;
      r.dy = -0.7 * W * (1 - fall * fall); r.sx = 1 + squash; r.sy = 1 - squash; r.alpha = Math.min(1, p * 4); break; }
    case 'stretch': r.sy = Math.max(0.02, q); r.sx = 1 + 0.25 * (1 - q); r.alpha = Math.min(1, p * 3); break;
    case 'corner': r.dx = 0.7 * W * (1 - q); r.dy = -0.7 * W * (1 - q); r.rot = 18 * (1 - q); r.alpha = Math.min(1, p * 3); break;
    case 'slideleft': r.dx = W * (1 - q); break;
    case 'slideright': r.dx = -W * (1 - q); break;
    case 'whipleft': r.dx = W * (1 - q); r.blur = 30 * k * (1 - q); break;
    case 'whipright': r.dx = -W * (1 - q); r.blur = 30 * k * (1 - q); break;
    case 'shake': { const i = Math.floor(p * 18); const a = 0.03 * W * (1 - q); r.dx = (rand(seed, i) - 0.5) * 2 * a; r.dy = (rand(seed + 1, i) - 0.5) * 2 * a; r.alpha = Math.min(1, p * 3); break; }
    case 'glitch': r.alpha = rand(seed, Math.floor(p * 20)) < p ? 1 : 0.15; r.dx = (rand(seed + 2, Math.floor(p * 20)) - 0.5) * 30 * k * (1 - p); break;
  }
  return r;
}

// ---------------------------------------------------------------------------
// Chroma key (same maths in the browser preview and the Node export)
// ---------------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Key out `color` from straight-alpha RGBA pixels, in place.
 * Distance is measured in the CbCr (colour) plane so shadows on the screen key out too.
 * strength: how far from the key colour is still removed; softness: width of the soft edge;
 * spill: pulls the key colour's channel down to the other two (removes green fringes).
 */
export function chromaKey(px: Uint8ClampedArray, c: { color: string; strength: number; softness: number; spill: number }): void {
  const [kr, kg, kb] = hexToRgb(c.color);
  const kcb = (-0.168736 * kr - 0.331264 * kg + 0.5 * kb) / 255;
  const kcr = (0.5 * kr - 0.418688 * kg - 0.081312 * kb) / 255;
  const lo = 0.02 + clamp01(c.strength) * 0.4;
  const hi = lo + 0.01 + clamp01(c.softness) * 0.3;
  const dom = kr >= kg && kr >= kb ? 0 : kg >= kb ? 1 : 2; // dominant channel of the key colour
  const spill = clamp01(c.spill);
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (!a) continue;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const cb = (-0.168736 * r - 0.331264 * g + 0.5 * b) / 255;
    const cr = (0.5 * r - 0.418688 * g - 0.081312 * b) / 255;
    const d = Math.hypot(cb - kcb, cr - kcr);
    const keep = smooth(lo, hi, d);
    px[i + 3] = Math.round(a * keep);
    if (spill > 0 && px[i + 3]) {
      const ch = i + dom;
      const others = Math.max(dom === 0 ? g : r, dom === 2 ? g : b);
      const v = px[ch];
      if (v > others) px[ch] = Math.round(v - (v - others) * spill);
    }
  }
}

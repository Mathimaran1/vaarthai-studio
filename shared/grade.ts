// Per-pixel colour grading (colour temperature, curves, .cube LUTs), shared by the preview and the export.
// All colour effects of an item are baked into one 3D table, then each pixel is looked up once.
import { adjustColour, filterById, filterColour } from './filters.ts';
import type { Effect } from './layers.ts';
import { blur, flash, mosaic, sharpen, shift } from './pixelFx.ts';

/** Curve heights (0..1) at inputs 0, .25, .5, .75, 1. A missing channel is a straight line. */
export type Curves = { m?: number[]; r?: number[]; g?: number[]; b?: number[] };
/** A 3D LUT: size³ RGB bytes (red changes fastest, as in .cube files), base64. */
export type Lut = { name: string; size: number; data: string };

export const CURVE_X = [0, 0.25, 0.5, 0.75, 1];
const MAX_SIZE = 33;
const COLOUR_TYPES = ['warm', 'cool', 'temperature', 'curves', 'lut', 'adjust', 'filter'];
const PIXEL_TYPES = [...COLOUR_TYPES, 'sharpen', 'softblur', 'rgbsplit', 'mosaic', 'flash', 'shake'];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const isActive = (e: Effect) => PIXEL_TYPES.includes(e.type) && e.amount > 0
  && !(e.type === 'temperature' && Math.abs(e.amount - 0.5) < 1e-3)
  && !(e.type === 'lut' && !e.lut) && !(e.type === 'curves' && !e.curves)
  && !(e.type === 'filter' && !filterById(e.look)) && !(e.type === 'adjust' && !Object.values(e.adjust ?? {}).some((v) => v));
export const hasGrade = (effects?: Effect[]) => !!effects?.some(isActive);

/** RGB of a black body at `k` kelvin (Tanner Helland's fit), 0..1. */
function kelvinRgb(k: number): number[] {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, g, b].map((v) => clamp01(v / 255));
}

/** Channel gains for a temperature shift v: -1 (cool) .. 0 (unchanged) .. +1 (warm). Brightness is kept. */
export function temperatureGains(v: number): number[] {
  // Equal steps in mired (1e6 / kelvin) look equally strong in both directions.
  const k = 1e6 / (1e6 / 6500 + 100 * Math.max(-1, Math.min(1, v)));
  const ref = kelvinRgb(6500);
  const g = kelvinRgb(k).map((c, i) => c / ref[i]);
  const lum = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
  return g.map((c) => c / lum);
}

/** Smooth curve through the 5 points that never overshoots them (monotone cubic). */
export function curveAt(ys: number[] | undefined, x: number): number {
  if (!ys || ys.length !== 5) return x;
  const h = 0.25;
  const d = [0, 1, 2, 3].map((i) => (ys[i + 1] - ys[i]) / h);
  const slope = (i: number) => (i === 0 ? d[0] : i === 4 ? d[3] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  const i = Math.min(3, Math.max(0, Math.floor(x / h)));
  const s = (x - i * h) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return clamp01((2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * slope(i) + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * slope(i + 1));
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    s += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  return s; // length is always a multiple of 3 (RGB triples), so no padding
}
function fromBase64(s: string): Uint8Array {
  const out = new Uint8Array((s.length / 4) * 3);
  for (let i = 0, o = 0; i < s.length; i += 4) {
    const n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) | (B64.indexOf(s[i + 2]) << 6) | B64.indexOf(s[i + 3]);
    out[o++] = n >> 16; out[o++] = (n >> 8) & 255; out[o++] = n & 255;
  }
  return out;
}

/** Trilinear lookup of (r,g,b in 0..1) in an n³ RGB table; writes into `out`. */
function sample(t: ArrayLike<number>, n: number, r: number, g: number, b: number, out: number[]) {
  const x = r * (n - 1), y = g * (n - 1), z = b * (n - 1);
  const x0 = Math.min(n - 2, x | 0), y0 = Math.min(n - 2, y | 0), z0 = Math.min(n - 2, z | 0);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const dx = 3, dy = 3 * n, dz = 3 * n * n;
  const p = x0 * dx + y0 * dy + z0 * dz;
  for (let c = 0; c < 3; c++) {
    const q = p + c;
    const a = t[q] + (t[q + dx] - t[q]) * fx;
    const bb = t[q + dy] + (t[q + dy + dx] - t[q + dy]) * fx;
    const cc = t[q + dz] + (t[q + dz + dx] - t[q + dz]) * fx;
    const dd = t[q + dz + dy] + (t[q + dz + dy + dx] - t[q + dz + dy]) * fx;
    const low = a + (bb - a) * fy;
    out[c] = low + (cc + (dd - cc) * fy - low) * fz;
  }
}

/** Parse the text of a .cube 3D LUT. Big tables are reduced to 33³ to keep the project file small. */
export function parseCube(text: string, name: string): Lut {
  let size = 0;
  let min = [0, 0, 0];
  let max = [1, 1, 1];
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE')) continue;
    const p = line.split(/\s+/);
    if (p[0] === 'LUT_1D_SIZE') throw new Error('This is a 1D LUT. Please use a 3D .cube file.');
    if (p[0] === 'LUT_3D_SIZE') size = Number(p[1]);
    else if (p[0] === 'DOMAIN_MIN') min = p.slice(1, 4).map(Number);
    else if (p[0] === 'DOMAIN_MAX') max = p.slice(1, 4).map(Number);
    else if (p.length === 3 && p.every((v) => Number.isFinite(Number(v)))) values.push(Number(p[0]), Number(p[1]), Number(p[2]));
  }
  if (!Number.isInteger(size) || size < 2 || size > 129 || values.length !== size ** 3 * 3) {
    throw new Error('This is not a complete 3D .cube LUT.');
  }
  const n = Math.min(size, MAX_SIZE);
  const bytes = new Uint8Array(n ** 3 * 3);
  const px = [0, 0, 0];
  const input = (v: number, c: number) => clamp01((v / (n - 1) - min[c]) / (max[c] - min[c] || 1));
  for (let b = 0, o = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    sample(values, size, input(r, 0), input(g, 1), input(b, 2), px);
    for (let c = 0; c < 3; c++) bytes[o++] = Math.round(clamp01(px[c]) * 255);
  }
  return { name, size: n, data: toBase64(bytes) };
}

function bake(effects: Effect[]): Float32Array {
  const n = MAX_SIZE;
  const table = new Float32Array(n ** 3 * 3);
  const steps = effects.filter((e) => isActive(e) && COLOUR_TYPES.includes(e.type)).map((e) => {
    const a = clamp01(e.amount);
    if (e.type === 'adjust' || e.type === 'filter') {
      const f = e.type === 'filter' ? filterById(e.look)! : undefined;
      const gains = temperatureGains((f ? f.adjust : e.adjust!).temperature ?? 0).map((g) => g ** (1 / 2.2));
      const out = [0, 0, 0];
      return (px: number[]) => {
        for (let c = 0; c < 3; c++) out[c] = px[c];
        if (f) filterColour(out, f, gains); else adjustColour(out, e.adjust!, gains);
        for (let c = 0; c < 3; c++) px[c] += (out[c] - px[c]) * a;
      };
    }
    if (e.type === 'lut') {
      const lut = e.lut!;
      const t = fromBase64(lut.data);
      const out = [0, 0, 0];
      return (px: number[]) => {
        sample(t, lut.size, px[0], px[1], px[2], out);
        for (let c = 0; c < 3; c++) px[c] += (out[c] / 255 - px[c]) * a;
      };
    }
    if (e.type === 'curves') {
      const cv = e.curves!;
      const own = [cv.r, cv.g, cv.b];
      return (px: number[]) => {
        for (let c = 0; c < 3; c++) px[c] += (curveAt(own[c], curveAt(cv.m, px[c])) - px[c]) * a;
      };
    }
    const gains = temperatureGains(e.type === 'warm' ? a : e.type === 'cool' ? -a : (a - 0.5) * 2);
    // Gains apply to linear light (2.2 gamma), which is the same as scaling the coded value by gain^(1/2.2).
    const coded = gains.map((g) => g ** (1 / 2.2));
    return (px: number[]) => { for (let c = 0; c < 3; c++) px[c] = clamp01(px[c] * coded[c]); };
  });
  const px = [0, 0, 0];
  for (let b = 0, o = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    px[0] = r / (n - 1); px[1] = g / (n - 1); px[2] = b / (n - 1);
    for (const step of steps) step(px);
    for (let c = 0; c < 3; c++) table[o++] = clamp01(px[c]) * 255;
  }
  return table;
}

// Table cell and position inside it for each of the 256 channel values.
const AT = Uint8Array.from({ length: 256 }, (_, v) => Math.min(MAX_SIZE - 2, Math.floor((v / 255) * (MAX_SIZE - 1))));
const PART = Float32Array.from({ length: 256 }, (_, v) => (v / 255) * (MAX_SIZE - 1) - AT[v]);

// Effects arrays are immutable in the project store, so one table per array.
const cache = new WeakMap<Effect[], Float32Array>();

/** All pixel effects of an item, applied to its w×h RGBA picture in place; `time` drives shake and flash. */
export function gradePixels(data: Uint8ClampedArray, effects: Effect[], w = data.length / 4, h = 1, time = 0): void {
  const on = effects.filter(isActive);
  const get = (type: Effect['type']) => on.find((e) => e.type === type);
  const px = (fraction: number) => Math.round(fraction * w);
  const sh = get('shake');
  if (sh) {
    const d: [number, number] = [px(0.025 * sh.amount * Math.sin(time * 47)), px(0.025 * sh.amount * Math.sin(time * 61 + 1))];
    shift(data, w, h, [d, d, d, d]);
  }
  const split = get('rgbsplit');
  if (split) {
    const d = px(0.02 * split.amount);
    shift(data, w, h, [[d, 0], [0, 0], [-d, 0], [0, 0]]);
  }
  const mo = get('mosaic');
  if (mo) mosaic(data, w, h, Math.max(2, 0.05 * mo.amount * w));
  const soft = get('softblur');
  if (soft) blur(data, w, h, Math.max(1, px(0.02 * soft.amount)));
  if (on.some((e) => COLOUR_TYPES.includes(e.type))) lookUp(data, effects);
  const f = get('filter');
  const sharp = (get('sharpen')?.amount ?? 0) * 1.5 + (f ? (filterById(f.look)!.sharpen ?? 0) * f.amount : 0);
  // A radius cannot go below one pixel, so a small (preview) picture gets less strength to look like the full-size export.
  if (sharp > 0) sharpen(data, w, h, Math.max(1, px(0.0015)), sharp * Math.min(1, w / 900));
  const fl = get('flash');
  if (fl) flash(data, fl.amount * Math.max(0, 1 - (time % 0.8) / 0.15)); // a short white pop every 0.8 s
}

function lookUp(data: Uint8ClampedArray, effects: Effect[]): void {
  let t = cache.get(effects);
  if (!t) cache.set(effects, (t = bake(effects)));
  // Hot loop (every pixel of every frame): tetrahedral interpolation, four table reads instead of eight.
  const n = MAX_SIZE;
  const dx = 3, dy = 3 * n, dz = 3 * n * n;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const x0 = AT[r], y0 = AT[g], z0 = AT[b];
    const fx = PART[r], fy = PART[g], fz = PART[b];
    const p = x0 * dx + y0 * dy + z0 * dz;
    // Walk from the low corner to the high one along the axes, largest fraction first.
    let a: number, c: number, hi: number, mid: number, lo: number;
    if (fx >= fy) {
      if (fy >= fz) { a = dx; c = dx + dy; hi = fx; mid = fy; lo = fz; }
      else if (fx >= fz) { a = dx; c = dx + dz; hi = fx; mid = fz; lo = fy; }
      else { a = dz; c = dz + dx; hi = fz; mid = fx; lo = fy; }
    } else if (fx >= fz) { a = dy; c = dy + dx; hi = fy; mid = fx; lo = fz; }
    else if (fy >= fz) { a = dy; c = dy + dz; hi = fy; mid = fz; lo = fx; }
    else { a = dz; c = dz + dy; hi = fz; mid = fy; lo = fx; }
    const w0 = 1 - hi, w1 = hi - mid, w2 = mid - lo, q = p + a, s = p + c, e = p + dx + dy + dz;
    data[i] = t[p] * w0 + t[q] * w1 + t[s] * w2 + t[e] * lo;
    data[i + 1] = t[p + 1] * w0 + t[q + 1] * w1 + t[s + 1] * w2 + t[e + 1] * lo;
    data[i + 2] = t[p + 2] * w0 + t[q + 2] * w1 + t[s + 2] * w2 + t[e + 2] * lo;
  }
}

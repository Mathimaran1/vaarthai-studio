// Export speed-up for blurred text (Node / @napi-rs/canvas only; the browser preview is untouched).
//
// With `ctx.filter = 'blur(…)'` Skia draws each fillText/strokeText through a layer the size of the
// clip, i.e. the whole 1080×1920 frame, and blurs all of it: ~20 ms per letter. Clipping each such
// call to the glyphs' ink box plus a margin larger than the blur / shadow reach gives the same
// pixels (nothing is drawn outside that box anyway) while blurring only the small layer (~10× faster).
// The clip is a Path2D (the caller's current path is not touched) in local units, covering a device-space box.

import { Path2D, createCanvas } from '@napi-rs/canvas';

let installed = false;
const BLUR_ONLY = /^(\s*blur\(\s*([\d.]+)px\s*\)\s*)+$/;

/** Total blur radius (px) of a filter made only of blur(Npx) parts; null for anything else. */
function blurOf(filter: unknown): number | null {
  if (typeof filter !== 'string' || filter === 'none' || !BLUR_ONLY.test(filter)) return null;
  let sum = 0;
  for (const m of filter.matchAll(/blur\(\s*([\d.]+)px\s*\)/g)) sum += Number(m[1]);
  return sum;
}

type Ctx = CanvasRenderingContext2D;

export function installBoundedFilters(): void {
  if (installed) return;
  installed = true;
  const proto = Object.getPrototypeOf(createCanvas(1, 1).getContext('2d')) as Record<string, unknown>;
  for (const name of ['fillText', 'strokeText'] as const) {
    const orig = proto[name] as (this: Ctx, text: string, x: number, y: number, maxWidth?: number) => void;
    proto[name] = function (this: Ctx, text: string, x: number, y: number, maxWidth?: number) {
      const blur = blurOf(this.filter);
      if (blur === null || maxWidth !== undefined) return orig.call(this, text, x, y, maxWidth as number);
      const m = this.measureText(text);
      const em = (m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || 0) + (m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || 0);
      // Local ink box (alignment is already in the actualBoundingBox values), padded for stroke, spacing, italics.
      const pad = em * 0.6 + (name === 'strokeText' ? this.lineWidth : 0) + Math.abs(parseFloat(String(this.letterSpacing)) || 0) * (text.length + 1) + 2;
      const x0 = x - (m.actualBoundingBoxLeft || 0) - pad;
      const x1 = x + (m.actualBoundingBoxRight || m.width || 0) + pad;
      const y0 = y - (m.actualBoundingBoxAscent || em) - pad;
      const y1 = y + (m.actualBoundingBoxDescent || 0) + pad;
      const tm = this.getTransform();
      const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([px, py]) => [tm.a * px + tm.c * py + tm.e, tm.b * px + tm.d * py + tm.f]);
      const scale = Math.max(1, Math.hypot(tm.a, tm.b), Math.hypot(tm.c, tm.d));
      // Reach of the filter blur (σ = radius, Skia stops at 3σ) and of the shadow blur (σ up to shadowBlur),
      // with room to spare and scaled with the transform in case either is applied in local units.
      const reach = 4 * (blur + Math.max(0, this.shadowBlur || 0)) * scale + 8;
      const minX = Math.min(...pts.map((p) => p[0])) - reach;
      const maxX = Math.max(...pts.map((p) => p[0])) + reach;
      const minY = Math.min(...pts.map((p) => p[1])) - reach;
      const maxY = Math.max(...pts.map((p) => p[1])) + reach;
      const det = tm.a * tm.d - tm.b * tm.c;
      if (![minX, maxX, minY, maxY, 1 / det].every(Number.isFinite)) return orig.call(this, text, x, y);
      // The clip is built in local units (the current transform maps it back onto the device box): changing the
      // transform with setTransform and back is not exact in Skia, and would move the text by a fraction of a pixel.
      const toLocal = (dx: number, dy: number): [number, number] => {
        const u = dx - tm.e, v = dy - tm.f;
        return [(tm.d * u - tm.c * v) / det, (-tm.b * u + tm.a * v) / det];
      };
      const clip = new Path2D();
      const box = (ox: number, oy: number) => {
        const c = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]].map(([px, py]) => toLocal(px + ox, py + oy));
        if (tm.b === 0 && tm.c === 0) { // no rotation / skew: a plain rect stays a (fast) rect clip
          const lx = Math.min(c[0][0], c[2][0]), ly = Math.min(c[0][1], c[2][1]);
          clip.rect(lx, ly, Math.abs(c[2][0] - c[0][0]), Math.abs(c[2][1] - c[0][1]));
          return;
        }
        clip.moveTo(c[0][0], c[0][1]);
        for (const q of c.slice(1)) clip.lineTo(q[0], q[1]);
        clip.closePath();
      };
      box(0, 0);
      const sx = this.shadowOffsetX || 0;
      const sy = this.shadowOffsetY || 0;
      if (sx || sy) box(sx, sy); // where the shadow lands (shadow offsets are in device pixels)
      this.save();
      this.clip(clip as unknown as globalThis.Path2D);
      orig.call(this, text, x, y);
      this.restore();
    };
  }
}

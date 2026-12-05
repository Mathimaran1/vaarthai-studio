// Helpers to show a rendered sample inside a fixed tile: find the drawn
// pixels' bounding box, then draw them scaled to FIT (contain) with padding.

export type Box = { x: number; y: number; w: number; h: number };

/** Bounding box of non-transparent pixels, or null when nothing was drawn. */
export function alphaBBox(c: HTMLCanvasElement): Box | null {
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const { width: W, height: H } = c;
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (d[(y * W + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Draw `box` of `src` into a W×H area at (0,0) of `ctx`, contained with `pad` px on each side (never upscaled past `maxScale`). */
export function drawContain(ctx: CanvasRenderingContext2D, src: CanvasImageSource, box: Box, W: number, H: number, pad: number, maxScale = 4) {
  const s = Math.min((W - pad * 2) / box.w, (H - pad * 2) / box.h, maxScale);
  const dw = box.w * s;
  const dh = box.h * s;
  ctx.drawImage(src, box.x, box.y, box.w, box.h, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

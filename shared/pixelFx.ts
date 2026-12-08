// Effects that move or mix pixels (shake, RGB split, mosaic, blur, sharpen, flash). Done on the pixel buffer so the
// preview and the export agree; sizes are fractions of the picture width, so they look the same at any resolution.

type Px = Uint8ClampedArray;

/** Move each channel by its own offset (whole pixels), repeating the edge. */
export function shift(d: Px, w: number, h: number, offsets: [number, number][]): void {
  const src = d.slice();
  for (let c = 0; c < 4; c++) {
    const [dx, dy] = offsets[c];
    if (!dx && !dy) continue;
    for (let y = 0; y < h; y++) {
      const row = Math.min(h - 1, Math.max(0, y - dy)) * w;
      for (let x = 0; x < w; x++) d[(y * w + x) * 4 + c] = src[(row + Math.min(w - 1, Math.max(0, x - dx))) * 4 + c];
    }
  }
}

/** Blocks of `size` px (may be fractional, so the grid sits at the same place at any resolution), each its average colour. */
export function mosaic(d: Px, w: number, h: number, size: number): void {
  for (let by = 0; Math.round(by * size) < h; by++) {
    const y0 = Math.round(by * size), y1 = Math.min(h, Math.round((by + 1) * size));
    for (let bx = 0; Math.round(bx * size) < w; bx++) {
      const x0 = Math.round(bx * size), x1 = Math.min(w, Math.round((bx + 1) * size));
      const sum = [0, 0, 0, 0];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 4; c++) sum[c] += d[(y * w + x) * 4 + c];
      const n = (y1 - y0) * (x1 - x0);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = sum[c] / n;
    }
  }
}

// Box-blur passes use running sums, so the cost does not grow with the radius. These loops run over every pixel of
// every frame: no per-pixel function calls, and both passes walk memory row by row.

/** Blur along rows (edge pixels repeat). `channels` = 3 leaves alpha alone. */
function rowPass(src: Px, out: Px, w: number, h: number, r: number, channels: number): void {
  const k = 1 / (2 * r + 1);
  const last = (w - 1) * 4;
  const reach = r * 4;
  for (let y = 0; y < h; y++) {
    const base = y * w * 4;
    for (let c = 0; c < channels; c++) {
      const first = base + c, end = first + last;
      let sum = src[first] * (r + 1);
      for (let i = 1; i <= r; i++) sum += src[Math.min(end, first + i * 4)];
      for (let o = first; o <= end; o += 4) {
        out[o] = sum * k;
        const add = o + reach + 4, drop = o - reach;
        sum += src[add > end ? end : add] - src[drop < first ? first : drop];
      }
    }
  }
}

/** Blur along columns, keeping one running sum per column. */
function columnPass(src: Px, out: Px, w: number, h: number, r: number, channels: number): void {
  const k = 1 / (2 * r + 1);
  const row = w * 4;
  const sums = new Int32Array(row);
  for (let y = -r; y <= r; y++) {
    const at = Math.min(h - 1, Math.max(0, y)) * row;
    for (let i = 0; i < row; i++) sums[i] += src[at + i];
  }
  for (let y = 0; y < h; y++) {
    const o = y * row;
    const add = Math.min(h - 1, y + r + 1) * row;
    const drop = Math.max(0, y - r) * row;
    for (let x = 0; x < row; x += 4) {
      for (let c = 0; c < channels; c++) {
        const i = x + c;
        out[o + i] = sums[i] * k;
        sums[i] += src[add + i] - src[drop + i];
      }
    }
  }
}

const opaque = (d: Px) => { for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return false; return true; };

export function blur(d: Px, w: number, h: number, r: number): void {
  const channels = opaque(d) ? 3 : 4; // a video frame has no transparency to blur
  const tmp = d.slice();
  for (let pass = 0; pass < 2; pass++) { // two box passes look close to a soft (Gaussian) blur
    rowPass(d, tmp, w, h, r, channels);
    columnPass(tmp, d, w, h, r, channels);
  }
}

export function sharpen(d: Px, w: number, h: number, r: number, amount: number): void {
  // One pass is enough for the tiny radius used here; alpha stays as it is.
  const tmp = d.slice();
  const soft = d.slice();
  rowPass(d, tmp, w, h, r, 3);
  columnPass(tmp, soft, w, h, r, 3);
  const k = amount * 1.2; // one box pass is a little narrower than two
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] + (d[i] - soft[i]) * k;
    d[i + 1] = d[i + 1] + (d[i + 1] - soft[i + 1]) * k;
    d[i + 2] = d[i + 2] + (d[i + 2] - soft[i + 2]) * k;
  }
}

export function flash(d: Px, k: number): void {
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (255 - d[i + c]) * k;
  }
}

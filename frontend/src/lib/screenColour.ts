// Finds a green / blue screen behind the speaker: looks at the edges of one video frame (top strip and both sides,
// where the person is not) and returns the screen colour when it is saturated, green or blue, and even.

export type Screen = { hex: string };

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Pure part (tested): average the edge pixels of RGBA data and decide if they look like a screen. */
export function screenFromPixels(data: Uint8ClampedArray, w: number, h: number): Screen | null {
  const px: [number, number, number][] = [];
  const at = (x: number, y: number) => { const i = (y * w + x) * 4; px.push([data[i], data[i + 1], data[i + 2]]); };
  for (let y = 0; y < h * 0.7; y++) for (let x = 0; x < w; x++) if (y < h * 0.1 || x < w * 0.06 || x >= w * 0.94) at(x, y);
  if (!px.length) return null;
  const m = [0, 1, 2].map((c) => px.reduce((t, p) => t + p[c], 0) / px.length);
  const spread = px.reduce((t, p) => t + Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]), 0) / px.length;
  const max = Math.max(...m), min = Math.min(...m);
  const sat = max ? (max - min) / max : 0;
  const [r, g, b] = m;
  const hue = max === min ? 0 : (max === g ? 60 * (2 + (b - r) / (max - min)) : max === b ? 60 * (4 + (r - g) / (max - min)) : 60 * (((g - b) / (max - min)) % 6) + 360) % 360;
  const screenHue = (hue >= 60 && hue <= 170 && g > r * 1.03) || (hue >= 190 && hue <= 260); // lime / olive screens sit near 65°
  return sat > 0.3 && max > 70 && spread < 55 && screenHue ? { hex: hex(r, g, b) } : null;
}

/** Load one frame of `url` at `time` seconds and look for a screen. Resolves null when none (or the frame cannot be read). */
export function detectScreen(url: string, time: number): Promise<Screen | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    const done = (s: Screen | null) => { v.removeAttribute('src'); v.load(); resolve(s); };
    const timer = window.setTimeout(() => done(null), 8000);
    v.onerror = () => { clearTimeout(timer); done(null); };
    v.onloadeddata = () => { v.currentTime = Math.max(0, time); };
    v.onseeked = () => {
      clearTimeout(timer);
      try {
        const w = 96, h = Math.max(2, Math.round((96 * v.videoHeight) / v.videoWidth));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(v, 0, 0, w, h);
        done(screenFromPixels(ctx.getImageData(0, 0, w, h).data, w, h));
      } catch { done(null); }
    };
    v.src = url;
  });
}

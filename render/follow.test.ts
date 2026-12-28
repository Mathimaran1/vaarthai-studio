// "Move with video": captions with followVideo ride the main clip's zoom / pan in the shared compositor (the export
// path); captions without it stay put. Usage: node render/follow.test.ts   (exit code 1 on failure)
import { createCanvas } from '@napi-rs/canvas';
import { applyMat, drawFrame, followMatrix, type CompositorEnv, type Scene, type SceneClip } from '../shared/compositor.ts';
import { drawStack, stackBounds, type CaptionLine } from '../shared/stack.ts';
import type { RenderCaption } from '../shared/captionRenderer.ts';
import { registerFonts } from './overlayCore.ts';
registerFonts();
let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
type C2D = CanvasRenderingContext2D;
const W = 540, H = 960;
// Black picture (so only caption ink is bright).
const pic = createCanvas(1080, 1920);
(pic.getContext('2d') as unknown as C2D).fillStyle = '#000';
(pic.getContext('2d') as unknown as C2D).fillRect(0, 0, 1080, 1920);
const env: CompositorEnv = { createCanvas: (w, h) => createCanvas(w, h) as never, frame: () => pic as never };
const line = (color: string, y: number): CaptionLine => ({ text: 'MOVE', fontFamily: 'Inter', weight: 700, size: 110, letterSpacing: 0, color, x: 0.5, y, width: 0.8, align: 'center' });
const cap = (id: string, l: CaptionLine, followVideo: boolean): RenderCaption => ({ id, text: 'MOVE', start: 0, end: 10, x: 0.5, y: l.y, maxWidth: 0.8, preset: {} as never, lines: [l], ...(followVideo ? { followVideo } : {}) });
// Push in from 100 % to 150 % (pan up) over 1–2 s, eased; held to 4 s.
const clip: SceneClip = { id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 10, frames: [{ start: 1, end: 4, frame: { scale: 1.5, panX: 0, panY: -0.4 }, ease: 1 }] };
const scene: Scene = {
  background: '#000', media: [{ id: 'm', kind: 'video', width: 1080, height: 1920 }], videoTrack: [clip], layers: [], tracks: [],
  captions: [cap('f', line('#ff0000', 0.3), true), cap('s', line('#00ff00', 0.75), false)],
};
// Ink centroid per colour channel (red = following, green = static).
function ink(t: number) {
  const c = createCanvas(W, H);
  drawFrame(c as never, scene, t, W, H, env);
  const d = (c.getContext('2d') as unknown as C2D).getImageData(0, 0, W, H).data;
  const acc = { r: { x: 0, y: 0, n: 0, x0: W, x1: 0 }, g: { x: 0, y: 0, n: 0, x0: W, x1: 0 } };
  for (let i = 0; i < d.length; i += 4) {
    const k = d[i] > 160 && d[i + 1] < 80 ? acc.r : d[i + 1] > 160 && d[i] < 80 ? acc.g : null;
    if (!k) continue;
    const x = (i / 4) % W, y = Math.floor(i / 4 / W);
    k.x += x; k.y += y; k.n++; k.x0 = Math.min(k.x0, x); k.x1 = Math.max(k.x1, x);
  }
  const fin = (k: typeof acc.r) => ({ x: k.x / k.n, y: k.y / k.n, n: k.n, w: k.x1 - k.x0 });
  return { r: fin(acc.r), g: fin(acc.g), data: d };
}
const a = ink(0.5), b = ink(3);
const m = followMatrix(scene.videoTrack, scene.media, 3, W, H)!;
const want = applyMat(m, a.r.x, a.r.y);
check(Math.abs(b.r.x - want.x) < 1.5 && Math.abs(b.r.y - want.y) < 1.5,
  `following caption moves with the push-in: (${a.r.x.toFixed(1)},${a.r.y.toFixed(1)}) → (${b.r.x.toFixed(1)},${b.r.y.toFixed(1)}), expected (${want.x.toFixed(1)},${want.y.toFixed(1)})`);
check(Math.abs(b.r.w / a.r.w - 1.5) < 0.04, `following caption scales ×1.5 (width ${a.r.w} → ${b.r.w} px)`);
check(Math.abs(b.g.x - a.g.x) < 0.3 && Math.abs(b.g.y - a.g.y) < 0.3 && Math.abs(b.g.n - a.g.n) < 3, `non-following caption stays (Δy ${(b.g.y - a.g.y).toFixed(2)} px)`);
// Export == preview: drawFrame (export) equals the caption drawn by hand under the same matrix (what the preview canvas does),
// and the overlay hit box (stackBounds through the matrix) matches the drawn ink.
const only: Scene = { ...scene, captions: [scene.captions[0]] };
const ex = createCanvas(W, H);
drawFrame(ex as never, only, 2.5, W, H, env);
const pv = createCanvas(W, H);
const pc = pv.getContext('2d') as unknown as C2D;
pc.fillStyle = '#000'; pc.fillRect(0, 0, W, H);
const m2 = followMatrix(only.videoTrack, only.media, 2.5, W, H)!;
pc.save(); pc.transform(...m2); drawStack(pc, { start: 0, end: 10, lines: only.captions[0].lines! }, 2.5, W, H); pc.restore();
const de = (ex.getContext('2d') as unknown as C2D).getImageData(0, 0, W, H).data, dp = pc.getImageData(0, 0, W, H).data;
let diff = 0;
for (let i = 0; i < de.length; i++) diff = Math.max(diff, Math.abs(de[i] - dp[i]));
check(diff <= 2, `export frame == preview drawing for a following stacked caption (max diff ${diff})`);
const bb = stackBounds(pc, only.captions[0].lines!, W, H);
const p0 = applyMat(m2, bb.x, bb.y), p1 = applyMat(m2, bb.x + bb.w, bb.y + bb.h);
let x0 = W, x1 = 0;
for (let i = 0; i < de.length; i += 4) if (de[i] > 160) { const x = (i / 4) % W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
check(x0 >= p0.x - 2 && x1 <= p1.x + 2 && (x1 - x0) > 0.7 * (p1.x - p0.x), `hit box follows the ink (box ${p0.x.toFixed(0)}–${p1.x.toFixed(0)}, ink ${x0}–${x1})`);
if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');

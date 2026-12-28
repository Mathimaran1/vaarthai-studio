// Reference reel 2 additions, drawn with the shared renderer on @napi-rs/canvas (same code as the export):
// (1) the new cut transitions at mid-transition (pixel checks), (2) Letters rise draws a word letter by letter.
// Usage: node render/ref2.test.ts   (exit code 1 on failure)
import { createCanvas } from '@napi-rs/canvas';
import { drawTransition, type FrameDrawer } from '../shared/fx.ts';
import { drawStack, type CaptionLine } from '../shared/stack.ts';
import { registerFonts } from './overlayCore.ts';
registerFonts();
let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const W = 216, H = 384;
type C2D = CanvasRenderingContext2D;
// A = dark blue frame with a white bar, B = dark green frame.
const A: FrameDrawer = (ctx) => { ctx.fillStyle = '#10204a'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 9, H); };
const B: FrameDrawer = (ctx) => { ctx.fillStyle = '#0c4a1c'; ctx.fillRect(0, 0, W, H); };
function frame(type: Parameters<typeof drawTransition>[1], p: number) {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d') as unknown as C2D;
  drawTransition(ctx, type, p, A, B, W, H, 7);
  const d = ctx.getImageData(0, 0, W, H).data;
  const px = (x: number, y: number) => { const i = (Math.floor(y) * W + Math.floor(x)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  let sum = 0, rb = 0;
  for (let i = 0; i < d.length; i += 4) { sum += (d[i] + d[i + 1] + d[i + 2]) / 3; rb += d[i] - d[i + 2]; }
  return { px, luma: sum / (W * H), rb: rb / (W * H) };
}
// Film burn: near white and warm (orange) at the peak, the plain frames at the ends.
const fb = frame('filmburn', 0.5);
check(fb.luma > 200 && fb.rb > 5, `film burn peak is bright and warm (luma ${fb.luma.toFixed(0)}, R-B ${fb.rb.toFixed(0)})`);
const fbEnd = frame('filmburn', 0.999);
check(fbEnd.luma < 60, `film burn ends on the new shot (luma ${fbEnd.luma.toFixed(0)})`);
// Pixelate: the 9 px white bar of A is smeared into a block (no pure white, no pure blue at x 4) at p 0.4.
const px = frame('pixelate', 0.4).px(4, 100);
check(px[0] > 40 && px[0] < 230, `pixelate averages blocks (pixel ${px})`);
const px0 = frame('pixelate', 0.01).px(4, 100);
check(px0[0] > 240, `pixelate is sharp at the start (pixel ${px0})`);
// White wipe: left half white on A at 0.2, all white at 0.5, right half white on B at 0.8.
const w2 = frame('whitewipe', 0.2), w5 = frame('whitewipe', 0.5), w8 = frame('whitewipe', 0.8);
check(w2.px(W * 0.25, 200)[0] === 255 && w2.px(W * 0.75, 200)[2] === 0x4a, 'white wipe covers the left half of A at 0.2');
check(w5.luma > 250, 'white wipe is all white at 0.5');
check(w8.px(W * 0.25, 200)[1] === 0x4a && w8.px(W * 0.75, 200)[0] === 255, 'white wipe leaves B on the left, white on the right at 0.8');
// Dip to black: black at the cut.
check(frame('dipblack', 0.5).luma < 1, 'dip to black is black at 0.5');

// Letters rise: halfway through the In, the first letters are drawn and the last ones are not yet.
const line: CaptionLine = { text: 'CHANGE', fontFamily: 'Playfair Display', weight: 700, italic: true, size: 160, letterSpacing: 0, color: '#F2D012', x: 0.5, y: 0.5, width: 0.95, align: 'center', anim: { in: { type: 'letters', duration: 0.4 } } };
const ink = (t: number) => {
  const c = createCanvas(1080, 1920);
  const ctx = c.getContext('2d') as unknown as C2D;
  drawStack(ctx, { start: 0, end: 2, lines: [line] }, t, 1080, 1920);
  const d = ctx.getImageData(0, 860, 1080, 200).data;
  let left = 0, right = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 128) { if ((i / 4) % 1080 < 540) left++; else right++; } }
  return { left, right };
};
const half = ink(0.2), done = ink(1);
check(half.left > 0.3 * done.left && half.right < 0.6 * done.right, `letters rise: left letters first (half ${half.left}/${half.right}, done ${done.left}/${done.right})`);
check(ink(0).left + ink(0).right < 0.05 * (done.left + done.right), 'letters rise: nothing at the start');

// Drift: a white line drifting up 40 px/s (1080 units, zoom 0) moves up by 40 px between 0.5 s and 1.5 s.
const drift: CaptionLine = { text: 'drift', fontFamily: 'Inter', weight: 700, size: 120, letterSpacing: 0, color: '#ffffff', x: 0.5, y: 0.5, width: 0.9, align: 'center',
  anim: { in: { type: 'none', duration: 0.1 }, loop: { type: 'drift', dir: 'up', speed: 40, zoom: 0 } } };
const topInk = (t: number) => {
  const c = createCanvas(1080, 1920);
  const ctx = c.getContext('2d') as unknown as C2D;
  drawStack(ctx, { start: 0, end: 4, lines: [drift] }, t, 1080, 1920);
  const d = ctx.getImageData(0, 0, 1080, 1920).data;
  let sy = 0, n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) { sy += Math.floor(i / 4 / 1080); n++; }
  return sy / Math.max(1, n);
};
const dy = topInk(0.5) - topInk(1.5);
check(Math.abs(dy - 40) < 1.5, `drift moves the line up 40 px in 1 s (measured ${dy.toFixed(2)} px)`);
if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');

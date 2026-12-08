// "Frame the main video": a main clip with `frame` is zoomed / panned / offset; no frame = plain fit.
// Usage: node render/frame.test.ts   (exit code 1 on failure)
import { createCanvas } from '@napi-rs/canvas';
import { drawFrame, frameActive, frameAt, frameShift, type ClipFrame, type FrameRange, type CompositorEnv, type Scene } from '../shared/compositor.ts';

const W = 90, H = 160;
// Source picture: top half red, bottom half blue (same aspect as the frame).
const src = createCanvas(W, H);
const sx = src.getContext('2d');
sx.fillStyle = '#ff0000'; sx.fillRect(0, 0, W, H / 2);
sx.fillStyle = '#0000ff'; sx.fillRect(0, H / 2, W, H / 2);
const env: CompositorEnv = { createCanvas: (w, h) => createCanvas(w, h) as never, frame: () => src as never };
const scene = (frame?: ClipFrame): Scene => ({
  background: '#00ff00', media: [{ id: 'm', kind: 'image', width: W, height: H }],
  videoTrack: [{ id: 'c', mediaId: 'm', trackStart: 0, in: 0, out: 5, frame }], layers: [], tracks: [], captions: [],
});
const px = (frame: ClipFrame | undefined, x: number, y: number) => {
  const c = createCanvas(W, H);
  drawFrame(c as never, scene(frame), 1, W, H, env);
  return [...c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)];
};
const is = (p: number[], rgb: [number, number, number]) => p.every((v, i) => Math.abs(v - rgb[i]) < 40);
const RED: [number, number, number] = [255, 0, 0], BLUE: [number, number, number] = [0, 0, 255], BG: [number, number, number] = [0, 255, 0];

const checks: [string, boolean][] = [
  // No frame: plain fit, top red / bottom blue.
  ['no frame unchanged', is(px(undefined, 45, 20), RED) && is(px(undefined, 45, 140), BLUE)],
  ['identity frame inactive', !frameActive({ scale: 1, panX: 0, panY: 0 }) && frameActive({ scale: 1.2, panX: 0, panY: 0 })],
  // Zoom 2× around the centre, pan to the top: the whole frame is red.
  ['zoom + pan top', is(px({ scale: 2, panX: 0, panY: -1 }, 45, 150), RED)],
  // Zoom 2×, pan to the bottom: the top of the frame is blue.
  ['zoom + pan bottom', is(px({ scale: 2, panX: 0, panY: 1 }, 45, 10), BLUE)],
  // Offset down by a quarter at 100 %: the top quarter shows the background.
  ['offset shows background', is(px({ scale: 1, panX: 0, panY: 0, y: 0.25 }, 45, 20), BG) && is(px({ scale: 1, panX: 0, panY: 0, y: 0.25 }, 45, 60), RED)],
];

// Time-ranged framing: base = plain fit, range 7–10 s moves the picture down 14 %.
const ranges: FrameRange[] = [{ start: 7, end: 10, frame: { scale: 1, panX: 0, panY: 0, y: 0.14 } }];
const yAt = (t: number) => frameShift(frameAt(undefined, ranges, t), 'y', { x: 0, y: 0 });
let maxJump = 0;
for (let i = 0; i < 15 * 30; i++) maxJump = Math.max(maxJump, Math.abs(yAt((i + 1) / 30) - yAt(i / 30)));
const rangedPx = (t: number) => {
  const c = createCanvas(W, H);
  drawFrame(c as never, { ...scene(), videoTrack: [{ id: 'c', mediaId: 'm', trackStart: 0, in: 0, out: 15, frames: ranges }] }, t, W, H, env);
  return [...c.getContext('2d').getImageData(45, 10, 1, 1).data.slice(0, 3)];
};
checks.push(
  ['range: base before and after', yAt(6.9) === 0 && yAt(10.1) === 0],
  ['range: full frame inside', Math.abs(yAt(8.5) - 0.14) < 1e-9],
  ['range: eased (half-way at ease/2)', Math.abs(yAt(7.15) - 0.07) < 1e-6 && yAt(7.05) < 0.07 / 2],
  ['range: no jump > 4 % per 1/30 s (instant = 14 %)', maxJump < 0.04],
  ['range: ease clamped to a third', Math.abs(frameShift(frameAt(undefined, [{ ...ranges[0], end: 7.3, ease: 1 }], 7.1), 'y', { x: 0, y: 0 }) - 0.14) < 1e-9],
  ['range: drawn by the compositor', is(rangedPx(2), RED) && is(rangedPx(8.5), BG)],
);
let ok = true;
for (const [name, pass] of checks) {
  console.log(`${name}: ${pass ? 'ok' : 'FAIL'}`);
  ok &&= pass;
}
if (!ok) process.exit(1);

// Stacked captions: (1) each of 3 lines is drawn at its own position, (2) export == preview:
// the frontend's toRenderCaption() drawn like the preview gives the same pixels as the export
// frames made from the backend's render_caption() of the same caption.
// Usage: node render/stack.test.ts   (exit code 1 on failure)

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import { drawCaptions } from '../shared/captionRenderer.ts';
import { STORY_STACK, drawStack, layoutLine, stackLines, type CaptionLine } from '../shared/stack.ts';
import { toRenderCaption } from '../frontend/src/lib/premium.ts';
import { ROOT, overlayFrames, registerFonts } from './overlayCore.ts';

registerFonts();
const W = 360, H = 640;
let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

const lines: CaptionLine[] = stackLines([
  { ...STORY_STACK[1], text: 'If you have' },
  { ...STORY_STACK[2], text: 'diabetes' },
  { ...STORY_STACK[3], text: 'check this daily' },
], 1080, 1920, 0.5, 0.24);
const cap = {
  id: 'c1', text: lines.map((l) => l.text).join('\n'), start: 0, end: 3, x: 0.5, y: 0.8, maxWidth: 0.8, script: 'tanglish',
  style: { font: 'Poppins', size: 64, color: '#ffffff', highlightColor: '#ffd60a', stroke: '#000000', strokeWidth: 4, align: 'center', lineSpacing: 1.2, animation: 'pop', wordHighlight: true },
  lines, stacked: true, lineTiming: 'together',
};

const fams = ['VSP Tinos 400', 'VSP Tinos 400i', 'VSP Anton 400'];
check(fams.every((f) => GlobalFonts.has(f)), 'Tinos regular, Tinos italic and Anton are bundled and registered');

// 1. Positions: three boxes, top to bottom, centred where the lines say; ink inside each box.
const cv = createCanvas(W, H);
const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const boxes = lines.map((l) => layoutLine(ctx, l, W, H).box);
check(boxes.every((b, i) => Math.abs(b.y + b.h / 2 - lines[i].y * H) < 0.01 && Math.abs(b.x + b.w / 2 - W / 2) < 0.01), 'line boxes centred on their own x / y');
check(boxes[0].y < boxes[1].y && boxes[1].y < boxes[2].y && boxes[2].y + boxes[2].h < H / 2, '3 lines stacked top to bottom in the top half');
const rc = toRenderCaption(cap as never)!;
drawCaptions(ctx, [rc], 1, W, H);
const px = ctx.getImageData(0, 0, W, H).data;
const inkIn = (b: { x: number; y: number; w: number; h: number }) => {
  let n = 0;
  for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(H, b.y + b.h); y++)
    for (let x = Math.max(0, Math.floor(b.x)); x < Math.min(W, b.x + b.w); x++) if (px[(y * W + x) * 4 + 3] > 128) n++;
  return n;
};
check(boxes.every((b) => inkIn(b) > 30), 'each line drawn inside its own box');
let red = 0;
for (let i = 0; i < px.length; i += 4) if (px[i] > 180 && px[i + 1] < 80 && px[i + 3] > 200) red++;
check(red > 100, 'emphasis line drawn in red');

// 2. Export == preview, through the backend's render_caption().
const py = join(ROOT, 'backend', '.venv', 'bin', 'python');
if (!existsSync(py)) check(false, 'backend venv missing (run npm run setup)');
else {
  const out = execFileSync(py, ['-c', [
    'import json,sys', 'from models import Caption', 'from routers.export import render_caption',
    'print(json.dumps(render_caption(Caption(**json.loads(sys.stdin.read())))))',
  ].join('\n')], { cwd: join(ROOT, 'backend'), input: JSON.stringify(cap) }).toString();
  const backend = JSON.parse(out);
  const fps = 10, t = 1;
  const frames = overlayFrames({ width: W, height: H, fps, duration: 1.2, captions: [backend] });
  let frame: Buffer | undefined;
  for (let f = 0; f <= t * fps; f++) frame = frames.next().value as Buffer;
  const prev = createCanvas(W, H);
  const pctx = prev.getContext('2d') as unknown as CanvasRenderingContext2D;
  drawCaptions(pctx, [rc], t, W, H);
  const a = pctx.getImageData(0, 0, W, H).data;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - frame![i]));
  check(!!backend.lines && backend.lines.length === 3 && diff === 0, `export frame == preview frame (max diff ${diff})`);
}
// 3. Word highlight in a stacked line ("Show line by line"): keyword colour + spoken-word box, drawn on the right word.
{
  const base = { ...STORY_STACK[3], text: 'grow your startup', x: 0.5, y: 0.5, width: 0.9, color: '#ffffff', shadow: undefined };
  const sc = { start: 0, end: 3, lines: [{ ...base, marks: [{ from: 1, to: 1, color: '#00ff00' }], activeBox: { color: '#ff0000', text: '#0e0e11' } }],
    words: [{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }] };
  const c2 = createCanvas(W, H);
  const x2 = c2.getContext('2d') as unknown as CanvasRenderingContext2D;
  drawStack(x2, sc, 2.5, W, H, { allLines: true }); // "startup" is spoken
  const L = layoutLine(x2, base, W, H);
  x2.font = `${L.size}px "${L.family}"`;
  const wx = (s: string) => L.x + x2.measureText(s).width;
  const d = x2.getImageData(0, 0, W, H).data;
  const count = (x0: number, x1: number, test: (r: number, g: number, b: number) => boolean) => {
    let n = 0;
    for (let y = Math.floor(L.box.y); y < L.box.y + L.box.h; y++) for (let x = Math.floor(x0); x < x1; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] > 200 && test(d[i], d[i + 1], d[i + 2])) n++;
    }
    return n;
  };
  const redBox = count(wx('grow your '), wx('grow your startup'), (r, g, b) => r > 200 && g < 60 && b < 60);
  const redElse = count(L.x, wx('grow your ') - 0.2 * L.size, (r, g, b) => r > 200 && g < 60 && b < 60);
  const green = count(wx('grow '), wx('grow your'), (r, g, b) => g > 200 && r < 80 && b < 80);
  check(redBox > 200 && redElse === 0, `spoken word "startup" gets the red box, other words don't (${redBox} / ${redElse})`);
  check(green > 20, `keyword "your" drawn in its own colour (${green})`);
}
// 4. Per-line animation: a "Slide up" line (0.25 s) is lower at t0 + 0.05 and in place after its duration.
// Browser path (frontend toRenderCaption + drawCaptions) and the Node drawStack give the same pixels.
{
  const slide = lines.map((l, i) => (i === 1 ? { ...l, anim: { in: { type: 'slideUp' as const, duration: 0.25 } } } : l));
  const sc = { ...cap, lines: slide, start: 1, end: 4 };
  const rc2 = toRenderCaption(sc as never)!;
  const L = layoutLine(ctx, slide[1], W, H);
  const centroid = (t: number, browser: boolean, allLines = false) => {
    const cv = createCanvas(W, H);
    const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    if (browser) drawCaptions(x, [rc2], t, W, H, { allLines });
    else drawStack(x, { ...sc, lines: [slide[1]] }, t, W, H, { allLines });
    const d = x.getImageData(0, 0, W, H).data;
    const x0 = Math.floor(L.box.x), x1 = Math.ceil(L.box.x + L.box.w);
    let sy = 0, n = 0;
    // Only the line's column band below line 1 (line 2 can slide down into line 3's area).
    for (let y = Math.floor(L.box.y - L.size); y < Math.min(H, L.box.y + 2 * L.size); y++) for (let xx = x0; xx < x1; xx++) {
      const i = (y * W + xx) * 4;
      if (d[i] > 150 && d[i + 1] < 80 && d[i + 3] > 30) { sy += y; n++; } // red emphasis line only
    }
    return n ? sy / n : NaN;
  };
  const rest = centroid(1.5, false);
  const early = centroid(1.05, false);
  const earlyB = centroid(1.05, true);
  const restB = centroid(1.5, true);
  check(early - rest > 0.15 * L.size, `slide up: line offset down at t0+0.05 (${(early - rest).toFixed(1)} px)`);
  check(Math.abs(centroid(1.26, false) - rest) < 0.5, 'slide up: in place after its duration');
  check(Math.abs(earlyB - early) < 0.5 && Math.abs(restB - rest) < 0.5, `browser path == Node path (${earlyB.toFixed(1)} / ${early.toFixed(1)})`);
  check(Math.abs(centroid(1.05, true, true) - rest) < 0.5, 'paused preview (allLines): line fully in place');
}
process.exit(fail ? 1 : 0);

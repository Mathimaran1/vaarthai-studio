// Premium caption -> "Show line by line": the Viral look survives the conversion.
// (1) data: small white top line + big main line with the yellow gradient, glow, shadow, caps, italic;
// (2) pixels: the main line is drawn yellow (not white), the top line white; (3) export frame == preview frame.
// Usage: node render/premiumStack.test.ts   (exit code 1 on failure)

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { drawCaptions } from '../shared/captionRenderer.ts';
import { premiumLines } from '../shared/premiumLines.ts';
import { presetById } from '../shared/premiumPresets.ts';
import { drawStack, layoutLine, type CaptionLine } from '../shared/stack.ts';
import { toRenderCaption } from '../frontend/src/lib/premium.ts';
import { ROOT, overlayFrames, registerFonts } from './overlayCore.ts';

registerFonts();
let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

const viral = structuredClone(presetById('viral')!);
const src = { text: 'ORU KAALATHULA\nOORODA TOP-LA IRUNDHA', x: 0.5, y: 0.7, maxWidth: 0.86, style: { align: 'center' as const, premium: viral } };
const mctx = createCanvas(8, 8).getContext('2d') as unknown as CanvasRenderingContext2D;
const measure = (l: CaptionLine) => layoutLine(mctx, { ...l, noShrink: true }, 1080, 1920).box.w;
const lines = premiumLines(src, 1080, 1920, measure);

// 1. Data.
check(lines.length === 2 && lines[0].text === 'ORU KAALATHULA' && lines[1].text === 'OORODA TOP-LA IRUNDHA', `two lines: top line + main line (${lines.map((l) => l.text).join(' | ')})`);
const [top, main] = lines;
check(top.color.toLowerCase() === '#ffffff' && !top.fill && !top.glow, 'top line: white, no gradient, no glow');
check(Math.abs(top.size / main.size - viral.duo!.sizeMul) < 0.01 && top.size < main.size, `top line smaller (${top.size} vs ${main.size})`);
check(main.fill?.type === 'gradient' && JSON.stringify(main.fill.stops) === JSON.stringify((viral.fill as { stops: unknown }).stops), 'main line keeps the yellow gradient stops');
check(!!main.glow && main.glow.layers.length === 2 && !!main.shadow && main.shadow.blur > 0, 'main line keeps glow + soft shadow');
check(lines.every((l) => l.uppercase && l.italic && l.fontFamily === 'Montserrat' && l.weight === 900), 'Montserrat Black Italic caps on both lines');
check(top.y < main.y && Math.abs((top.y + main.y) / 2 - 0.7) < 0.03, 'lines stacked around the caption position');

// 2. Pixels (preview drawing of the stack).
const W = 360, H = 640;
const cv = createCanvas(W, H);
const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
const sc = { start: 0, end: 3, lines, lineTiming: 'together' as const };
drawStack(ctx, sc, 1, W, H, { allLines: true });
const d = ctx.getImageData(0, 0, W, H).data;
const count = (b: { x: number; y: number; w: number; h: number }, test: (r: number, g: number, bl: number) => boolean) => {
  let n = 0;
  for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(H, b.y + b.h); y++)
    for (let x = Math.max(0, Math.floor(b.x)); x < Math.min(W, b.x + b.w); x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] > 230 && test(d[i], d[i + 1], d[i + 2])) n++;
    }
  return n;
};
const yellow = (r: number, g: number, b: number) => r > 200 && g > 140 && b < 110;
const white = (r: number, g: number, b: number) => r > 235 && g > 235 && b > 235;
const mb = layoutLine(ctx, main, W, H).box, tb = layoutLine(ctx, top, W, H).box;
const mY = count(mb, yellow), mW = count(mb, white), tW = count(tb, white), tY = count(tb, yellow);
check(mY > 400 && mY > 4 * mW, `main line pixels are yellow, not white (yellow ${mY}, white ${mW})`);
check(tW > 100 && tW > 4 * tY, `top line pixels are white (white ${tW}, yellow ${tY})`);

// Premium renderer of the same caption, for reference: the main line is yellow there too.
const pcap = { id: 'p', text: src.text, start: 0, end: 3, x: 0.5, y: 0.7, maxWidth: 0.86, align: 'center' as const, preset: viral };
const pc = createCanvas(W, H);
const px = pc.getContext('2d') as unknown as CanvasRenderingContext2D;
drawCaptions(px, [pcap], 2.5, W, H);
const pd = px.getImageData(0, 0, W, H).data;
let pY = 0;
for (let y = Math.floor(mb.y); y < mb.y + mb.h; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4;
  if (pd[i + 3] > 230 && yellow(pd[i], pd[i + 1], pd[i + 2])) pY++;
}
check(pY > 400 && Math.abs(mY - pY) / pY < 0.35, `yellow ink close to the premium renderer's (${mY} vs ${pY})`);

// 3. Export == preview through the backend's render_caption().
const py = join(ROOT, 'backend', '.venv', 'bin', 'python');
if (!existsSync(py)) check(false, 'backend venv missing (run npm run setup)');
else {
  const cap = {
    id: 'v1', text: lines.map((l) => l.text).join('\n'), start: 0, end: 3, x: 0.5, y: 0.7, maxWidth: 0.86, script: 'tanglish',
    style: { font: 'Montserrat', size: 64, color: '#ffffff', highlightColor: '#ffd60a', stroke: '#000000', strokeWidth: 0, align: 'center', lineSpacing: 1.2, animation: 'none', wordHighlight: false, premium: viral },
    lines, stacked: true, lineTiming: 'together',
  };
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
  drawCaptions(pctx, [toRenderCaption(cap as never)!], t, W, H);
  const a = pctx.getImageData(0, 0, W, H).data;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - frame![i]));
  check(backend.lines?.[1]?.fill?.type === 'gradient' && diff === 0, `export keeps fill/glow and export frame == preview frame (max diff ${diff})`);
}

if (fail) { console.log(`${fail} check(s) failed`); process.exit(1); }
console.log('all premium line-by-line checks passed');

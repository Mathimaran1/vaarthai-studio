// Style review: renders the reference phrase with the Story looks on solid #93A491 at 1080x1920
// through the shared stack renderer (same code as the export) and prints each line's width.
// Usage: node render/style-review.ts   -> docs/style-review/story-stack*.png

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { drawStack, layoutLine, type CaptionLine, type StackCaption } from '../shared/stack.ts';
import { lineIn, lineStyle, lineTiming, lookPreset, stackYs, type LookDef, type Role, type StoryPreset } from '../shared/storyPreset.ts';
import { ROOT, registerFonts } from './overlayCore.ts';

registerFonts();
const W = 1080, H = 1920, BG = '#93A491';
const story: StoryPreset = JSON.parse(readFileSync(join(ROOT, 'presets', 'story-captions.json'), 'utf8'));
const looks: LookDef[] = JSON.parse(readFileSync(join(ROOT, 'presets', 'caption-looks.json'), 'utf8')).looks;
const PHRASE: [string, Role][] = [["you don't need a huge", 'lead'], ['INVESTMENT TO START A', 'emphasis'], ['Business', 'tail']];
const OUT = join(ROOT, 'docs', 'style-review');
const FILES: Record<string, string> = { story: 'story-stack.png', 'story-3': 'story-stack-3-families.png' };

function caption(p: StoryPreset): StackCaption {
  const ys = stackYs(p, 3, H, W);
  const lines: CaptionLine[] = PHRASE.map(([text, role], i) => ({ ...lineStyle(p, role), text, x: 0.5, y: ys[i] }));
  return { start: 0, end: 10, lines, lineTiming: 'together', lineIn: lineIn(p) };
}

/** Width (px) of the pixels a single line changes against the background (glyphs + stroke + shadow). */
function inkWidth(c: StackCaption, i: number): number {
  const cv = createCanvas(W, H);
  const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
  x.fillStyle = BG;
  x.fillRect(0, 0, W, H);
  const bg = x.getImageData(0, 0, 1, 1).data;
  drawStack(x, { ...c, lines: [c.lines[i]] }, 5, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  let lo = W, hi = -1;
  for (let p = 0; p < d.length; p += 4) {
    if (Math.abs(d[p] - bg[0]) + Math.abs(d[p + 1] - bg[1]) + Math.abs(d[p + 2] - bg[2]) <= 30) continue;
    const col = (p / 4) % W;
    if (col < lo) lo = col;
    if (col > hi) hi = col;
  }
  return hi < 0 ? 0 : hi - lo + 1;
}

mkdirSync(OUT, { recursive: true });
const mctx = createCanvas(W, H).getContext('2d') as unknown as CanvasRenderingContext2D;
for (const look of looks.filter((l) => l.base === 'story' && !l.lines)) {
  const p = lookPreset(story, look);
  const c = caption(p);
  const pct = (v: number) => `${((v / W) * 100).toFixed(1)} %`;
  const rows = c.lines.map((l, i) => `${l.role} ${l.fontFamily}${l.italic ? ' Italic' : ''} ${l.size}px: text ${pct(layoutLine(mctx, l, W, H).box.w)}, ink ${pct(inkWidth(c, i))}`);
  console.log(`${look.label}\n  ${rows.join('\n  ')}`);
  const file = FILES[look.id];
  if (!file) continue;
  const cv = createCanvas(W, H);
  const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
  x.fillStyle = BG;
  x.fillRect(0, 0, W, H);
  drawStack(x, c, 5, W, H);
  writeFileSync(join(OUT, file), cv.toBuffer('image/png'));
  console.log(`  -> docs/style-review/${file}`);
}

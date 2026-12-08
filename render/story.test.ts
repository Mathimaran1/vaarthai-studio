// "Story" look: line widths of the reference phrase, both Story looks render, blurred shadow,
// one-by-one pop timing, instant replace, number pop only with digits, three independent fonts.
// Usage: node render/story.test.ts   (exit code 1 on failure)

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { drawStack, layoutLine, lineDelay, type CaptionLine, type StackCaption } from '../shared/stack.ts';
import { lineIn, lineStyle, lineTiming, numberText, stackYs, withVariant, type Role, type StoryPreset } from '../shared/storyPreset.ts';
import { ROOT, registerFonts } from './overlayCore.ts';

registerFonts();
const story: StoryPreset = JSON.parse(readFileSync(join(ROOT, 'presets', 'story-captions.json'), 'utf8'));
const W = 1080, H = 1920;
let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const ctx = createCanvas(W, H).getContext('2d') as unknown as CanvasRenderingContext2D;

export const PHRASE: [string, Role][] = [["you don't need a huge", 'lead'], ['INVESTMENT TO START A', 'emphasis'], ['Business', 'tail']];
export function storyCaption(p: StoryPreset, start = 0, end = 3): StackCaption {
  const ys = stackYs(p, 3, H, W);
  const lines: CaptionLine[] = PHRASE.map(([text, role], i) => ({ ...lineStyle(p, role), text, x: 0.5, y: ys[i] }));
  return { start, end, lines, lineTiming: lineTiming(p), lineIn: lineIn(p) };
}

// 1. Measured widths vs 85 / 79 / 30 % (within 5 % relative), for Story and Story (3 families).
const cap = storyCaption(story);
const three = storyCaption(withVariant(story, 'threeFamilies'));
const TARGETS = [85, 79, 30];
for (const [name, c] of [['Story', cap], ['3 families', three]] as const) {
  const widths = c.lines.map((l) => (layoutLine(ctx, l, W, H).box.w / W) * 100);
  widths.forEach((w, i) => check(Math.abs(w - TARGETS[i]) <= TARGETS[i] * 0.05, `${name} line ${i + 1} width ${w.toFixed(1)} % (target ${TARGETS[i]} %)`));
  check(c.lines.every((l) => l.size >= 60), `${name} sizes >= 60`);
}

// 2. Three independent fonts; both Story looks render.
const fams = cap.lines.map((l) => `${l.fontFamily} ${l.weight}${l.italic ? 'i' : ''}`);
check(fams.join('|') === 'Tinos 400i|Anton 400|Tinos 400', `Story fonts: ${fams.join(', ')}`);
check(new Set(three.lines.map((l) => `${l.fontFamily}${l.italic ? 'i' : ''}`)).size === 3 && three.lines[2].fontFamily === 'Gelasio', '3-families look: a different family per line');
{
  // Changing one line's font leaves the other lines alone.
  const one = { ...cap, lines: cap.lines.map((l, i) => (i === 2 ? { ...l, fontFamily: 'Gelasio', italic: undefined } : l)) };
  check(one.lines[0].fontFamily === 'Tinos' && one.lines[0].italic === true && one.lines[1].fontFamily === 'Anton' && one.lines[2].fontFamily === 'Gelasio', 'line fonts are independent');
  // Combined variants: white text + 3 families.
  const both = withVariant(story, ['whiteText', 'threeFamilies']);
  const lead = both.lines.find((l) => l.role === 'lead')!, tail = both.lines.find((l) => l.role === 'tail')!;
  check(lead.color === '#FFFFFF' && lead.stroke?.width === 1 && lead.stroke.color === '#FFFFFF' && tail.font === 'Gelasio Regular' && tail.size === three.lines[2].size,
    'whiteText + threeFamilies combine (white 1 px lead stroke, Gelasio tail)');
  const base = story.lines.find((l) => l.role === 'lead')!;
  check(base.stroke?.width === 1 && base.stroke.color === '#0D140D' && withVariant(story, 'threeFamilies').lines[0].stroke?.color === '#0D140D', 'lead 1 px #0D140D stroke in Story and 3 families');
}
const ink = (c: StackCaption, t: number) => {
  const cv = createCanvas(W, H);
  const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
  x.fillStyle = '#93A491';
  x.fillRect(0, 0, W, H);
  const bg = x.getImageData(0, 0, W, H).data;
  drawStack(x, c, t, W, H);
  const d = x.getImageData(0, 0, W, H).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[i]) + Math.abs(d[i + 1] - bg[i + 1]) + Math.abs(d[i + 2] - bg[i + 2]) > 30) n++;
  return { n, d };
};
check(ink(cap, 2).n > 20000 && ink(three, 2).n > 20000, 'Story and Story (3 families) both render');
{
  // The tail line is drawn in a different font: its pixels differ between the two looks.
  const a = ink({ ...cap, lines: [cap.lines[2]] }, 2).d, b = ink({ ...three, lines: [three.lines[2]] }, 2).d;
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) diff++;
  check(diff > 2000, `tail font differs between the looks (${diff} px)`);
}

// 3. Blurred shadow: soft pixels below the emphasis line (between background and shadow colour).
{
  const { d } = ink(cap, 2.5);
  const b = layoutLine(ctx, cap.lines[2], W, H).box;
  let soft = 0;
  for (let y = Math.round(b.y + b.h * 0.6); y < Math.round(b.y + b.h + 12); y++)
    for (let x = Math.round(b.x); x < Math.round(b.x + b.w); x++) {
      const v = d[(y * W + x) * 4 + 1];
      if (v > 40 && v < 150) soft++;
    }
  check(soft > 50, `blurred drop shadow (${soft} soft pixels under line 3)`);
}

// 4. One by one: no word timings -> equal thirds; 0.1 s pop.
{
  check(ink(cap, 0.05).n > 0, 'line 1 visible at the start');
  check(lineDelay(cap, 0) === 0 && Math.abs(lineDelay(cap, 1) - 1) < 1e-9 && Math.abs(lineDelay(cap, 2) - 2) < 1e-9, 'lines appear at equal thirds without word timings');
  const b = layoutLine(ctx, cap.lines[2], W, H).box;
  const inBox = (t: number) => {
    const { d } = ink(cap, t);
    let n = 0;
    for (let y = Math.round(b.y); y < b.y + b.h; y++) for (let x = Math.round(b.x); x < b.x + b.w; x++) if (d[(y * W + x) * 4] > 175) n++;
    return n;
  };
  const before = inBox(1.99), mid = inBox(2.05), full = inBox(2.2);
  check(before === 0 && mid > 0 && full > 0 && mid !== full, `line 3 pops in over 0.1 s at 2.0 s (${before} / ${mid} / ${full})`);
}

// 5. Instant replace: nothing of a caption at or after its end.
check(ink(cap, 3).n === 0 && ink(cap, 2.999).n > 0, 'caption gone exactly at its end (no out animation)');

// 6. Number pop only for captions with digits.
check(numberText('8,500 kodi roobai valuation') === '8,500 kodi' && numberText('oru company') === null && numberText('₹500 only') === '₹500', 'number pop text only when there are digits');

// 7. Paused preview (allLines): every line fully drawn; playing hides line 3 before its time.
{
  const b = layoutLine(ctx, cap.lines[2], W, H).box;
  const inBox3 = (allLines: boolean) => {
    const cv = createCanvas(W, H);
    const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    drawStack(x, cap, 0.5, W, H, { allLines });
    const d = x.getImageData(0, 0, W, H).data;
    let n = 0;
    for (let y = Math.round(b.y); y < b.y + b.h; y++) for (let xx = Math.round(b.x); xx < b.x + b.w; xx++) if (d[(y * W + xx) * 4 + 3] > 200) n++;
    return n;
  };
  const paused = inBox3(true), playing = inBox3(false);
  check(paused > 500 && playing === 0, `paused shows line 3 at 0.5 s, playing hides it (${paused} / ${playing})`);
}

// 8. Last line's word at the caption end (zero length): every line still shows while playing.
{
  const ys = stackYs(story, 3, H, W);
  const texts: [string, Role][] = [['Innaikki', 'lead'], ['adhe thappa', 'emphasis'], ['dhaan', 'tail']];
  const lines: CaptionLine[] = texts.map(([text, role], i) => ({ ...lineStyle(story, role), text, x: 0.5, y: ys[i] }));
  const real: StackCaption = {
    start: 4.752, end: 6.297, lines, lineTiming: 'onebyone', lineIn: lineIn(story),
    words: [{ start: 4.752, end: 5.138 }, { start: 5.138, end: 5.718 }, { start: 5.718, end: 6.297 }, { start: 6.297, end: 6.297 }],
  };
  const px = (c: StackCaption, t: number, allLines = false) => {
    const cv = createCanvas(W, H);
    const x = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
    drawStack(x, c, t, W, H, { allLines });
    return x.getImageData(0, 0, W, H).data;
  };
  const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) n++; return n; };
  const d6 = diff(px(real, 6.0), px(real, 6.0, true));
  check(d6 === 0 && lineDelay(real, 2) < 6.0 - real.start, `t=6.0 s playing shows all 3 lines like the paused view (${d6} px differ)`);
  const line1 = { ...real, lines: [lines[0]], words: undefined };
  const d48 = diff(px(real, 4.8), px(line1, 4.8));
  check(d48 === 0 && px(real, 4.8).some((v, i) => i % 4 === 3 && v > 0), `t=4.8 s shows only line 1 (${d48} px differ)`);
  const dur = real.end - real.start, n = 3;
  check(lineDelay(real, 2) <= dur - Math.min(0.4, dur / (2 * n)) + 1e-9 && lineDelay(real, 1) <= lineDelay(real, 2), 'line 3 appears early enough, in order');
  // Bad word timings (wrong count / outside the caption): equal parts.
  const eq = (c: StackCaption) => Math.abs(lineDelay(c, 1) - dur / 3) < 1e-9 && Math.abs(lineDelay(c, 2) - (2 * dur) / 3) < 1e-9;
  check(eq({ ...real, words: real.words!.slice(0, 3) }) && eq({ ...real, words: real.words!.map((w) => ({ start: w.start + 10, end: w.end + 10 })) }), 'equal parts when word timings are bad');
  // Good word timings near the end are clamped so the last line still shows long enough.
  const late: StackCaption = { ...real, words: [{ start: 4.752, end: 5.1 }, { start: 5.1, end: 5.5 }, { start: 5.5, end: 6.25 }, { start: 6.25, end: 6.29 }] };
  check(Math.abs(lineDelay(late, 2) - (dur - Math.min(0.4, dur / 6))) < 1e-9, 'late last word clamped to the minimum show time');
}
process.exit(fail ? 1 : 0);

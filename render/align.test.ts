// Alignment test for the premium caption renderer: left / centre / right must place every wrapped line
// at the left edge / centre / right edge of the caption's width area, for several premium styles.
// Usage: node render/align.test.ts   (exit code 1 on failure)

import { createCanvas } from '@napi-rs/canvas';
import { layoutCaption, type RenderCaption } from '../shared/captionRenderer.ts';
import { PREMIUM_PRESETS } from '../shared/premiumPresets.ts';
import { registerFonts } from './overlayCore.ts';

registerFonts();
const W = 1080, H = 1920, MAXW = 0.86, CX = 0.5;
const ctx = createCanvas(W, H).getContext('2d') as unknown as CanvasRenderingContext2D;
let failed = 0;
const check = (name: string, ok: boolean, info: unknown) => {
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info));
  if (!ok) failed++;
};

for (const id of ['hype', 'glass', 'duo']) {
  const preset = PREMIUM_PRESETS.find((p) => p.id === id)!;
  for (const align of ['left', 'center', 'right'] as const) {
    // Two manual lines of clearly different width.
    const text = id === 'duo' ? 'Naan content\nsales la work panren' : 'Naan content sales\nla work';
    const cap: RenderCaption = { id: 'a', text, start: 0, end: 3, x: CX, y: 0.5, maxWidth: MAXW, align, preset };
    const L = layoutCaption(ctx, cap, W, H);
    const lines = new Map<number, typeof L.words>();
    for (const w of L.words) lines.set(Math.round(w.baseline), [...(lines.get(Math.round(w.baseline)) ?? []), w]);
    const spans = [...lines.values()].map((ws) => ({ l: Math.min(...ws.map((w) => w.x)), r: Math.max(...ws.map((w) => w.x + w.width)) }));
    const areaL = (CX - MAXW / 2) * W, areaR = (CX + MAXW / 2) * W, cx = CX * W;
    const ok = spans.length === 2 && spans.every((s) =>
      align === 'left' ? Math.abs(s.l - areaL) < 1 : align === 'right' ? Math.abs(s.r - areaR) < 1 : Math.abs((s.l + s.r) / 2 - cx) < 1);
    check(`${id} ${align}: each line aligned`, ok, { spans, areaL, areaR, cx });
    // The card / glow box is the bounding box of the lines, not the whole width area.
    const bl = Math.min(...spans.map((s) => s.l)), br = Math.max(...spans.map((s) => s.r));
    check(`${id} ${align}: box follows the lines`, Math.abs(L.box.x - bl) < 1 && Math.abs(L.box.x + L.box.w - br) < 1, { box: L.box, bl, br });
  }
}
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('alignment: all passed');

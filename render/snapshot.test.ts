// Snapshot test: the same caption drawn at the same time at 1080×1920 in the
// browser (Chrome via Playwright) and in Node (@napi-rs/canvas) must match:
// pixel difference under 1% of the frame for every premium preset.
// Usage: node render/snapshot.test.ts   (exit code 1 on failure)

import { createCanvas } from '@napi-rs/canvas';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { drawCaptions, type RenderCaption } from '../shared/captionRenderer.ts';
import { PREMIUM_PRESETS } from '../shared/premiumPresets.ts';
import { FONTS_DIR, registerFonts, ROOT } from './overlayCore.ts';

const W = 1080, H = 1920, T = 1.6;
const TOL = 24; // per-channel tolerance (anti-aliasing)

const caption = (id: string): Omit<RenderCaption, 'preset'> => {
  const words = 'Naan content sales-la work panren'.split(' ').map((t, k) => ({ text: t, start: 0.3 + k * 0.5, end: 0.8 + k * 0.5, emphasis: k === 2 }));
  return { id, text: words.map((w) => w.text).join(' '), start: 0.1, end: 3.25, x: 0.5, y: 0.62, maxWidth: 0.86, words };
};

// Same renderer source for the browser: strip types, inline the preset module.
function browserBundle(): string {
  const strip = (f: string) => stripTypeScriptTypes(readFileSync(join(ROOT, 'shared', f), 'utf8'), { mode: 'strip' });
  return [strip('premiumPresets.ts'), strip('captionRenderer.ts')]
    .join('\n')
    .replace(/^import[^;]*;\s*$/gm, '')
    .replace(/^export\s+(?=(const|function|type|let))/gm, '');
}

registerFonts();
const manifest: { family: string; file: string }[] = JSON.parse(readFileSync(join(FONTS_DIR, 'manifest.json'), 'utf8'));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.setContent(`<canvas id="c" width="${W}" height="${H}"></canvas>`);
await page.addScriptTag({ content: browserBundle() });
await page.evaluate(async (fonts) => {
  await Promise.all(fonts.map(async (f) => {
    const face = new FontFace(f.family, `url(data:font/ttf;base64,${f.b64})`);
    await face.load();
    document.fonts.add(face);
  }));
}, manifest.map((f) => ({ family: f.family, b64: readFileSync(join(FONTS_DIR, f.file)).toString('base64') })));

const outDir = join(ROOT, 'docs', 'style-samples', 'snapshots');
mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const p of PREMIUM_PRESETS) {
  const cap = { ...caption(p.id), preset: p };
  // Node
  const nc = createCanvas(W, H);
  const nctx = nc.getContext('2d') as unknown as CanvasRenderingContext2D;
  drawCaptions(nctx, [cap], T, W, H);
  const a = nctx.getImageData(0, 0, W, H).data;
  // Browser
  const b64: string = await page.evaluate(({ cap, T, W, H }) => {
    const c = document.getElementById('c') as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).drawCaptions(ctx, [cap], T, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return btoa(s);
  }, { cap, T, W, H });
  const b = Buffer.from(b64, 'base64');
  let diff = 0;
  let ink = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
    if (d > TOL) diff++;
    if (a[i + 3] > 0 || b[i + 3] > 0) ink++;
  }
  const pct = (100 * diff) / (W * H);
  const ofInk = ink ? (100 * diff) / ink : 0;
  const ok = pct < 1;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${p.id.padEnd(10)} differing pixels: ${pct.toFixed(3)}% of frame (${ofInk.toFixed(2)}% of caption pixels)`);
  if (p.id === 'spotlight' || !ok) {
    writeFileSync(join(outDir, `${p.id}-node.png`), nc.toBuffer('image/png'));
  }
}
await browser.close();
if (failed) {
  console.error(`${failed} preset(s) differ by 1% or more`);
  process.exit(1);
}
console.log('All presets match between browser and Node (< 1% pixel difference).');

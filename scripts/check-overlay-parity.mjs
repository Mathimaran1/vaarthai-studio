// Preview = export check: loads a project into the real editor (fresh browser, dev server),
// pauses at several times, reads the preview canvas, and compares it with the exported MP4.
// Usage: node scripts/check-overlay-parity.mjs <project.json> <export.mp4> <out-dir> <any-small.mp4>
// Writes side-by-side PNGs (preview | export | difference) and exits 1 if a frame differs too much.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [projectFile, exportFile, outDir, starter] = process.argv.slice(2);
const project = JSON.parse(readFileSync(projectFile, 'utf8'));
const TIMES = (process.env.TIMES || '1.2,2.6,5.0,8.7').split(',').map(Number);
const CW = 270;
const CH = 480;

const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', starter);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForFunction(() => window.__vs && document.querySelector('canvas[aria-label="Video preview"]'));
await page.evaluate((p) => {
  const cur = window.__vs.project.getState().project;
  window.__vs.project.getState().load({ ...p, id: cur.id, name: p.name });
  window.__vs.editor.getState().set({ playing: false, selection: null });
}, project);
await page.waitForTimeout(1500);

let worst = 0;
const results = [];
for (const t of TIMES) {
  await page.evaluate((tt) => window.__vs.editor.getState().seek(tt), t);
  // Wait until every <video> has seeked and the canvas stops changing.
  let prev = '';
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(250);
    const h = await page.evaluate(() => {
      const c = document.querySelector('canvas[aria-label="Video preview"]');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let s = 0;
      for (let k = 0; k < d.length; k += 97) s = (s * 31 + d[k]) >>> 0;
      return `${c.width}x${c.height}:${s}`;
    });
    if (h === prev && i > 3) break;
    prev = h;
  }
  const preview = await page.evaluate(([w, h]) => {
    const src = document.querySelector('canvas[aria-label="Video preview"]');
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return { px: Array.from(ctx.getImageData(0, 0, w, h).data), size: `${src.width}x${src.height}` };
  }, [CW, CH]);
  const exp = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', exportFile, '-frames:v', '1', '-vf', `scale=${CW}:${CH}:flags=area`,
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 << 20 });
  let sum = 0;
  let bad = 0;
  const diff = Buffer.alloc(CW * CH * 4);
  for (let i = 0; i < CW * CH; i++) {
    let m = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(preview.px[i * 4 + c] - exp[i * 4 + c]);
      sum += d;
      m = Math.max(m, d);
    }
    if (m > 48) bad++;
    diff[i * 4] = diff[i * 4 + 1] = diff[i * 4 + 2] = Math.min(255, m * 3);
    diff[i * 4 + 3] = 255;
  }
  const mean = sum / (CW * CH * 3);
  const pct = (100 * bad) / (CW * CH);
  worst = Math.max(worst, pct);
  results.push({ t, mean: +mean.toFixed(2), pctOver48: +pct.toFixed(2), previewCanvas: preview.size });
  // Side-by-side PNG: preview | export | difference ×3.
  const prevBuf = Buffer.from(Uint8ClampedArray.from(preview.px));
  writeFileSync(`${outDir}/p.raw`, prevBuf);
  writeFileSync(`${outDir}/e.raw`, exp);
  writeFileSync(`${outDir}/d.raw`, diff);
  execFileSync('ffmpeg', ['-v', 'error', '-y',
    ...['p', 'e', 'd'].flatMap((n) => ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${CW}x${CH}`, '-i', `${outDir}/${n}.raw`]),
    '-filter_complex', 'hstack=inputs=3', '-frames:v', '1', `${outDir}/parity_${t}.png`]);
}
console.log(JSON.stringify(results, null, 1));
console.log(errors.length ? `PAGE ERRORS:\n${errors.join('\n')}` : 'no page errors');
const LIMIT = Number(process.env.LIMIT || 2.5);
console.log(worst <= LIMIT ? `PASS: preview matches export (worst ${worst.toFixed(2)}% of pixels differ by > 48/255)` : `FAIL: worst ${worst.toFixed(2)}% > ${LIMIT}%`);
await b.close();
process.exit(worst <= LIMIT && !errors.length ? 0 : 1);

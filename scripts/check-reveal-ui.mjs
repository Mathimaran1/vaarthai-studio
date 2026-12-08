// Reveal entrances: apply Split top with each of Wipe / Circle / Open / Blur in, read the preview canvas 0.15 s in and 1 s in.
// Usage: node scripts/check-reveal-ui.mjs <dir> <clip.mp4> <photo.png>   (needs npm run dev)
import { chromium } from 'playwright';
const [S, sample, photo] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Media', exact: true }).click();
await page.locator('input[type=file][accept*="image"]').first().setInputFiles(photo);
await page.waitForTimeout(2500);
await page.getByRole('button', { name: 'Layouts', exact: true }).click();
const topShare = () => page.evaluate(() => { // share of the top 30% of the preview that is the (blue/purple) photo rather than the white backdrop
  const c = document.querySelector('canvas[aria-label="Video preview"]'); const x = c.getContext('2d');
  const d = x.getImageData(0, 0, c.width, Math.floor(c.height * 0.3)).data; let n = 0, t = 0;
  for (let i = 0; i < d.length; i += 16) { t++; if (d[i + 2] > d[i] + 25 || d[i] > d[i + 2] + 25) n++; } return n / t; });
let first = true;
for (const [label, value] of [['Wipe', 'wipeleft'], ['Circle', 'circle'], ['Open', 'open'], ['Blur in', 'blurin']]) {
  await page.getByRole('radio', { name: label, exact: true }).click();
  if (first) {
    await page.getByRole('button', { name: 'Split top', exact: true }).click();
    await page.locator('button[title$=".png"], button[title$=".jpg"]').first().click();
    await page.waitForTimeout(1000); first = false;
  }
  await page.getByRole('button', { name: /^Overlay 1:/ }).click();
  const seek = async (x) => { await page.mouse.click(x, 624); await page.waitForTimeout(500); };
  await seek(168); const early = await topShare(); await page.screenshot({ path: `${S}/reveal-${value}-early.png` });
  await seek(438); const late = await topShare();
  const ok = late > 0.3 && (label === 'Blur in' ? early <= late : early < late - 0.1);
  console.log(ok ? 'ok  ' : 'FAIL', label, `photo share early ${early.toFixed(2)} → settled ${late.toFixed(2)}`);
  if (!ok) errors.push(label);
  await page.getByRole('button', { name: 'Layouts', exact: true }).click();
}
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

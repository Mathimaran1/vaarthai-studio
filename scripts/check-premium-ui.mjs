// End-to-end check of premium captions in a fresh browser (does not touch your projects):
// upload -> paste captions -> apply Spotlight -> Duplicate and edit Neon -> Best-quality export.
// Usage: node scripts/check-premium-ui.mjs <screenshot-dir> <sample.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
const S = process.argv[2];
const sample = process.argv[3];
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1366, height: 625 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1200);
await page.getByRole('tab', { name: 'Paste text' }).click();
await page.locator('textarea').first().fill('Naan content sales-la work panren\n\nIndha video-la oru tip solren');
await page.getByRole('button', { name: 'Add captions' }).click();
// Plain text: choose how to time it (Spread evenly keeps the script non-interactive).
await page.getByRole('dialog', { name: 'Time your captions' }).getByText('Spread evenly').click();
await page.getByRole('dialog', { name: 'Time your captions' }).getByRole('button', { name: 'Add captions' }).click();
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
await page.getByRole('button', { name: 'Styles', exact: true }).click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: /^Spotlight: click to apply/ }).click();
// move playhead into the caption so it's visible mid-way
await page.keyboard.press('Escape');
await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight').catch(() => {});
await page.waitForTimeout(800);
const ink = await page.evaluate(() => {
  const c = [...document.querySelectorAll('canvas')].find((x) => x.className.includes('pointer-events-none') && x.width > 100 && x.closest('[class*="relative overflow-hidden"]'));
  if (!c) return -1;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n;
});
await page.screenshot({ path: `${S}/ui-premium.png` });
// Duplicate and edit Neon
await page.getByRole('button', { name: 'More options for Neon' }).click();
await page.getByRole('menuitem', { name: 'Duplicate and edit' }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: `${S}/ui-premium-edit.png` });
const editor = await page.getByText('Save as my style').count() + await page.getByText('Save style').count();
// Export best quality
await page.keyboard.press('Control+e');
await page.getByRole('button', { name: 'Export video' }).click();
await page.getByText(/Your video is ready/).waitFor({ timeout: 180000 });
const href = await page.getByRole('link', { name: /Download video/ }).getAttribute('href');
console.log(JSON.stringify({ canvasInkPixels: ink, premiumEditorShown: editor > 0, exported: href, errors }));
await b.close();

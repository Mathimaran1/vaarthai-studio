// Screenshot the editor at laptop and desktop sizes (Playwright + local Chrome).
// Usage: node scripts/screens.mjs <label>   (app must be running: npm run dev)
// Saves docs/screens/<label>-<size>-<view>.png
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'screens');
mkdirSync(out, { recursive: true });
const label = process.argv[2] || 'shot';
const sample = join(out, '.sample-9x16.mp4');
if (!existsSync(sample)) {
  execSync(`ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1080x1920:rate=30:duration=12" -f lavfi -i "sine=frequency=220:duration=12" -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac "${sample}"`);
}
const SCRIPT = 'Vanakkam friends\n\nNaan content sales-la\nwork panren\n\nIndha video-la oru tip solren\n\nFollow pannunga, share pannunga';

// Viewports of a browser window with tabs + bookmarks bar.
const sizes = [['1366x768', 1366, 625], ['1920x1080', 1920, 940]];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto('http://localhost:5173/new');
  await page.setInputFiles('input[type=file]', sample);
  const open = page.getByRole('button', { name: 'Open editor' });
  await open.waitFor({ timeout: 60000 });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Open editor' && !b.disabled), null, { timeout: 60000 });
  await open.click();
  await page.waitForURL(/\/editor\//, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.getByRole('tab', { name: 'Paste text' }).click();
  await page.locator('textarea').first().fill(SCRIPT);
  await page.getByRole('button', { name: 'Add captions' }).click();
  // Plain text: choose how to time it (Spread evenly keeps the script non-interactive).
  await page.getByRole('dialog', { name: 'Time your captions' }).getByText('Spread evenly').click();
  await page.getByRole('dialog', { name: 'Time your captions' }).getByRole('button', { name: 'Add captions' }).click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(out, `${label}-${name}-editor.png`) });
  await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${label}-${name}-caption-selected.png`) });
  const styles = page.getByRole('button', { name: 'Styles', exact: true });
  if (await styles.count()) {
    await styles.first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${label}-${name}-styles.png`) });
  }
  await page.close();
}
await browser.close();
console.log('saved to', out);

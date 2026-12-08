// Colour grade reaches the exported file: apply Moody 100 % (darker, flatter) to the clip, export 720p, compare mean brightness with the source.
// Usage: node scripts/check-grade-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const [S, sample] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(name); } };
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
await step('Moody + Contrast tiles apply to the selected clip, strength slider shows 100 % after raising it', async () => {
  await page.getByRole('button', { name: /^Clip clip3/ }).click();
  await page.locator('button[data-tab="effects"]').click();
  await page.getByRole('button', { name: 'Moody', exact: true }).click();
  await page.getByText('Effect: Moody 60 %').waitFor({ timeout: 3000 });
  const s = page.getByLabel('Moody amount').first();
  await s.focus(); await page.keyboard.press('End'); await page.waitForTimeout(300);
  await page.getByText('Effect: Moody 100 %').waitFor({ timeout: 3000 });
});
await step('undo removes it, redo brings it back', async () => {
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  if (await page.getByText(/Effect: Moody/).count()) throw new Error('still applied after undo');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByText(/Effect: Moody/).waitFor({ timeout: 3000 });
});
await step('export 720p, exported frame is darker than the source', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 180000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  const mean = (f) => Number(execSync(`ffmpeg -v error -ss 1 -i "${f}" -frames:v 1 -vf "scale=64:-1,format=gray" -f rawvideo - | python3 -c "import sys;d=sys.stdin.buffer.read();print(sum(d)/len(d))"`).toString());
  const src = mean(sample), out = mean(`${newest}/${mp4}`);
  execSync(`ffmpeg -v error -y -ss 1 -i "${newest}/${mp4}" -frames:v 1 "${S}/grade-export.png"`);
  console.log(`     mean brightness source ${src.toFixed(1)} → export ${out.toFixed(1)}`);
  if (!(out < src - 6)) throw new Error('export is not darker: the grade did not reach the file');
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

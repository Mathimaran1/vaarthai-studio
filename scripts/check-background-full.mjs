// Full-length check: the whole video, AI cutout (Detailed), timed, then a 720p export read back at 6 points.
// Usage: node scripts/check-background-full.mjs <dir> <long-clip.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const [S, sample] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(`${name}: ${e}`); } };

await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 120000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Effects', exact: true }).click();
await page.getByRole('tab', { name: 'Backdrop', exact: true }).click();

await step('AI cutout, Detailed, whole video: timed', async () => {
  await page.waitForTimeout(6000); // let screen detection finish first: it must not override the choice below
  await page.getByRole('button', { name: 'AI cutout', exact: true }).click();
  await page.waitForTimeout(1500);
  if ((await page.getByRole('button', { name: 'AI cutout', exact: true }).getAttribute('aria-pressed')) !== 'true') throw new Error('AI cutout was overridden');
  const t0 = Date.now();
  await page.getByRole('button', { name: /Replace background/ }).click();
  await page.getByRole('button', { name: /^Backdrop 00:00/ }).waitFor({ timeout: 900000 });
  console.log('     AI cutout, whole video:', Math.round((Date.now() - t0) / 1000), 's');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/full-done.png` });
});
await step('export 720p and read frames back', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 600000 });
  console.log('     export took', Math.round((Date.now() - t0) / 1000), 's');
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  execSync(`ffmpeg -v error -y -i "${newest}/${mp4}" -vf "fps=1/8,scale=180:-1,tile=6x1" -frames:v 1 "${S}/full-export.png"`);
  console.log('     exported', `${newest}/${mp4}`);
});
await b.close();
if (errors.length) { console.log('ERRORS', errors.slice(0, 5)); process.exit(1); }

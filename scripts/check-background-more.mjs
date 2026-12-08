// Second end-to-end check of Backdrop: Time range, a coloured backdrop, an uploaded photo, Fast/Detailed switch,
// and a real export whose frames are read back. Usage: node scripts/check-background-more.mjs <dir> <green-screen-clip.mp4> <backdrop.png>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const [S, sample, photo] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(`${name}: ${e}`); } };
const layerBtn = (re) => page.getByRole('button', { name: re });

await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Effects', exact: true }).click();
await page.getByRole('tab', { name: 'Backdrop', exact: true }).click();

await step('Fast / Detailed switch shows for AI cutout only', async () => {
  await page.getByRole('button', { name: 'AI cutout', exact: true }).click();
  await page.getByRole('button', { name: /^Detailed/ }).waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: /^Fast/ }).waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Green screen', exact: true }).click();
  if (await page.getByRole('button', { name: /^Detailed/ }).count()) throw new Error('quality switch visible for Green screen');
});
await step('Time range 0.5 to 2.5 s with the Red backdrop (green screen)', async () => {
  await page.getByRole('button', { name: 'Time range', exact: true }).click();
  await page.getByLabel('From (seconds)').fill('0.5');
  await page.getByLabel('To (seconds)').fill('2.5');
  await page.getByRole('option', { name: 'Red' }).click();
  await page.getByRole('button', { name: /Replace background/ }).click();
  await layerBtn(/^Backdrop 00:00\.5–00:02\.5/).waitFor({ timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/more-range.png` });
});
await step('upload a photo as backdrop, pick it, replace elsewhere (undo first)', async () => {
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Whole video', exact: true }).click();
  await page.locator('input[type=file][accept*="video"]').last().setInputFiles(photo);
  await page.getByRole('option', { name: /bg_blue/ }).waitFor({ timeout: 20000 });
  await page.getByRole('option', { name: /bg_blue/ }).click();
  await page.getByRole('button', { name: /Replace background/ }).click();
  await layerBtn(/^Backdrop 00:00\.0–00:04\.0/).waitFor({ timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/more-photo.png` });
});
await step('export 720p and read the file back', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 120000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  execSync(`ffmpeg -v error -y -i "${newest}/${mp4}" -vf "fps=1,scale=200:-1,tile=4x1" -frames:v 1 "${S}/more-export.png"`);
  console.log('     exported', `${newest}/${mp4}`);
});
await b.close();
if (errors.length) { console.log('ERRORS', errors.slice(0, 5)); process.exit(1); }

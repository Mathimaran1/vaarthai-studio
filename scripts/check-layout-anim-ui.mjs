// Layout animation picker: apply Split top with "Slide up", look at a frame 0.1 s in (preview and export), switch to None / Fade.
// Usage: node scripts/check-layout-anim-ui.mjs <dir> <clip.mp4> <photo.png>   (needs npm run dev)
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

await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Media', exact: true }).click();
await page.locator('input[type=file][accept*="image"]').first().setInputFiles(photo);
await page.waitForTimeout(2500);
const tr = async () => {
  const sel = page.getByLabel('Transition In');
  if (!(await sel.count())) await page.getByRole('button', { name: 'Transitions', exact: true }).click(); // the section starts collapsed
  return sel.inputValue();
};

await step('Animation picker lists 8 choices, Zoom is the default', async () => {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click();
  const n = await page.getByRole('radiogroup', { name: 'Layout animation' }).getByRole('radio').count();
  if (n !== 8) throw new Error(`expected 8 choices, got ${n}`);
  if ((await page.getByRole('radio', { name: 'Zoom', exact: true }).getAttribute('aria-checked')) !== 'true') throw new Error('Zoom is not the default');
});
await step('Slide up + Split top: the layout clip gets a Slide up entrance', async () => {
  await page.getByRole('radio', { name: 'Slide up', exact: true }).click();
  await page.getByRole('button', { name: 'Split top', exact: true }).click();
  await page.locator('button[title$=".png"], button[title$=".jpg"]').first().click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /^Overlay 1:/ }).click();
  if ((await tr()) !== 'slideup') throw new Error(`transition is "${await tr()}"`);
});
await step('preview frame 0.1 s in (mid-slide) and 1 s in (settled)', async () => {
  await page.keyboard.press('Escape');
  await page.mouse.click(168, 624);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${S}/anim-t01.png` });
  await page.mouse.click(438, 624);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${S}/anim-t1.png` });
});
await step('picking None / Fade changes the selected layout clip', async () => {
  await page.getByRole('button', { name: /^Overlay 1:/ }).click();
  await page.getByRole('button', { name: 'Layouts', exact: true }).click();
  await page.getByRole('radio', { name: 'None', exact: true }).click();
  if ((await tr()) !== '') throw new Error(`None left "${await tr()}"`);
  await page.getByRole('radio', { name: 'Fade', exact: true }).click();
  if ((await tr()) !== 'dissolve') throw new Error(`Fade gave "${await tr()}"`);
  await page.getByRole('radio', { name: 'Slide up', exact: true }).click();
  if ((await tr()) !== 'slideup') throw new Error(`Slide up gave "${await tr()}"`);
});
await step('the choice is remembered after a reload', async () => {
  await page.reload();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Layouts', exact: true }).click();
  const saved = await page.evaluate(() => localStorage.getItem('vs-layout-anim'));
  if ((await page.getByRole('radio', { name: 'Slide up', exact: true }).getAttribute('aria-checked')) !== 'true') throw new Error(`not remembered (stored: ${saved})`);
});
await step('export 720p: frame 0.1 s in the file', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 180000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  execSync(`ffmpeg -v error -y -i "${newest}/${mp4}" -vf "select='eq(n,3)+eq(n,30)',scale=200:-1,tile=2x1" -frames:v 1 -vsync 0 "${S}/anim-export.png"`);
});
await b.close();
if (errors.length) { console.log('ERRORS', errors.slice(0, 6)); process.exit(1); }

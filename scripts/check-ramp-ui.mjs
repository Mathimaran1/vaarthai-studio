// Speed ramp: Properties > Speed > "Slow-mo dip" -> clip becomes several pieces, project gets longer -> export has the same length -> Straighten + undo.
// Usage: node scripts/check-ramp-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const [S, sample] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(name); } };
const total = async () => { const t = await page.getByText(/^\d\d:\d\d:\d\d\.\d\d \/ \d\d:\d\d:\d\d\.\d\d$/).first().innerText(); const m = t.split('/')[1].trim().match(/(\d\d):(\d\d):(\d\d\.\d\d)/); return +m[1] * 3600 + +m[2] * 60 + +m[3]; };
const pieces = () => page.getByRole('button', { name: /^Clip clip3/ }).count();
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
let t0, t1;
await step('Slow-mo dip cuts the clip into pieces and makes the video longer', async () => {
  t0 = await total();
  await page.getByRole('button', { name: /^Clip clip3/ }).first().click();
  const sec = page.getByRole('button', { name: /^Speed/ }); if (await sec.count()) await sec.first().click();
  await page.getByRole('button', { name: 'Speed ramp: Slow-mo dip' }).click();
  await page.waitForTimeout(600);
  t1 = await total();
  const n = await pieces();
  console.log(`     length ${t0.toFixed(2)} s -> ${t1.toFixed(2)} s, ${n} pieces`);
  if (!(n >= 3 && t1 > t0 + 0.8)) throw new Error('no ramp');
});
await page.screenshot({ path: `${S}/ramp-timeline.png` });
await step('export length equals the editor length', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 240000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  const dur = Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${newest}/${mp4}"`).toString());
  console.log(`     export ${dur.toFixed(2)} s (editor ${t1.toFixed(2)} s)`);
  if (Math.abs(dur - t1) > 0.35) throw new Error('export length differs');
});
await step('Straighten returns one clip of the original length; undo brings the ramp back', async () => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Close' }).first().click({ timeout: 1500 }).catch(() => {});
  await page.getByRole('button', { name: /^Clip clip3/ }).first().click();
  const sec = page.getByRole('button', { name: /^Speed/ }); if (await sec.count() && !(await page.getByRole('button', { name: /^Straighten/ }).count())) await sec.first().click();
  await page.getByRole('button', { name: /^Straighten/ }).click(); await page.waitForTimeout(500);
  if ((await pieces()) !== 1 || Math.abs((await total()) - t0) > 0.05) throw new Error('not one clip again');
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await page.waitForTimeout(400);
  if ((await pieces()) < 3) throw new Error('undo did not restore the ramp');
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

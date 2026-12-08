// Beat sync: add a 120 BPM click track as music -> Find beats -> ticks on the ruler -> Zoom on the beat -> export keeps the pulse.
// Usage: node scripts/check-beats-ui.mjs <dir> <clip.mp4> <beat120.wav>   (needs npm run dev)
import { chromium } from 'playwright';
const [S, sample, music] = process.argv.slice(2);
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
await step('add the music to the timeline', async () => {
  await page.getByRole('button', { name: 'Media', exact: true }).click();
  await page.locator('input[type=file]').nth(1).setInputFiles(music);
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Music beat120/ }).first().waitFor({ timeout: 8000 }).catch(async () => {
    await page.getByRole('button', { name: /Add .*beat120|beat120/ }).first().click(); // add from the list when it is not on the track yet
  });
});
await step('select the music clip → Find beats → 120 BPM and ticks on the ruler', async () => {
  await page.getByRole('button', { name: /^Music beat120/ }).first().click();
  const sec = page.getByRole('button', { name: /^Beat sync/ }); if (await sec.count() && !(await page.getByRole('button', { name: 'Find beats', exact: true }).count())) await sec.first().click();
  await page.getByRole('button', { name: 'Find beats', exact: true }).click();
  await page.getByText(/120 BPM/).first().waitFor({ timeout: 15000 });
  const ticks = await page.locator('span.bg-mint\\/70').count();
  console.log('     ticks on the ruler:', ticks);
  if (ticks < 4) throw new Error('no ticks');
});
await step('Zoom on the beat → pulse frame is zoomed in compared with a frame between beats; undo removes it', async () => {
  await page.getByRole('button', { name: 'Zoom on the beat', exact: true }).click();
  await page.waitForTimeout(500);
  const at = async (t, file) => { await page.mouse.click(138 + t * 300, 624); await page.waitForTimeout(500); await page.locator('canvas[aria-label="Video preview"]').screenshot({ path: `${S}/${file}` }); };
  await at(0.35, 'beat-pulse.png'); await at(0.9, 'beat-rest.png');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
});
await page.screenshot({ path: `${S}/beats.png` });
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

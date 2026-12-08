// End-to-end check of "Replace background" in a fresh browser (does not touch your projects):
// upload a short talking clip on a green screen, split it in two -> Effects > Backdrop -> Green screen (instant) and AI cutout -> undo each.
// Usage: node scripts/check-background-ui.mjs <screenshot-dir> <short-talking-clip.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
const [S, sample] = process.argv.slice(2);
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

await step('split the main clip in two (Whole video must cover both)', async () => {
  await page.mouse.click(582, 624); // ruler, about 1.5 s
  await page.getByRole('button', { name: /^Split/ }).first().click();
  await page.waitForTimeout(400);
});
await step('open Effects > Backdrop', async () => {
  await page.getByRole('button', { name: 'Effects', exact: true }).click();
  await page.getByRole('tab', { name: 'Backdrop', exact: true }).click();
  await page.getByRole('button', { name: /Replace background/ }).waitFor({ timeout: 3000 });
  await page.screenshot({ path: `${S}/bg-panel.png` });
});
const undo = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(800); };
const backdrops = () => page.getByRole('button', { name: /^Backdrop 00:0/ }).count();

await step('green screen is found and chosen by default', async () => {
  await page.getByText(/Screen colour found/).waitFor({ timeout: 15000 });
  if ((await page.getByRole('button', { name: 'Green screen', exact: true }).getAttribute('aria-pressed')) !== 'true') throw new Error('Green screen not selected');
});
await step('Green screen: instant, both clips, undo', async () => {
  await page.getByRole('option', { name: 'Studio white' }).click();
  const t0 = Date.now();
  await page.getByRole('button', { name: /Replace background/ }).click();
  await page.getByText(/Background replaced/).waitFor({ timeout: 10000 });
  console.log('     green screen took', Date.now() - t0, 'ms');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/bg-green.png` });
  if ((await backdrops()) !== 2) throw new Error('expected a backdrop per clip');
  await undo();
  if (await backdrops()) throw new Error('backdrop still listed after undo');
});
await step('AI cutout: both clips, undo', async () => {
  await page.getByRole('button', { name: 'AI cutout', exact: true }).click();
  const t0 = Date.now();
  await page.getByRole('button', { name: /Replace background/ }).click();
  for (let i = 0; i < 560 && (await backdrops()) !== 2; i++) await page.waitForTimeout(500); // the success toast of the green step may still be on screen
  console.log('     AI cutout took', Math.round((Date.now() - t0) / 1000), 's');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${S}/bg-ai.png` });
  if ((await backdrops()) !== 2) throw new Error('expected a backdrop per clip');
  await undo();
  if (await backdrops()) throw new Error('backdrop still listed after undo');
  await page.screenshot({ path: `${S}/bg-undone.png` });
});
await b.close();
if (errors.length) { console.log('ERRORS', errors.slice(0, 5)); process.exit(1); }

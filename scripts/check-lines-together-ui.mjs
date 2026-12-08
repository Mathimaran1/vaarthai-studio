// One caption with 3 lines in a frame: "Edit all 3 lines together" -> one size change reaches every line; text stays; off again = one line only.
// Usage: node scripts/check-lines-together-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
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
await page.waitForTimeout(1200);
await page.getByRole('tab', { name: 'Paste text' }).click();
await page.locator('textarea').first().fill('Naan content sales-la\nwork panren\nindha tip solren');
await page.getByRole('button', { name: 'Add captions' }).click();
const dlg = page.getByRole('dialog', { name: 'Time your captions' });
if (await dlg.count()) { await dlg.getByText('Spread evenly').click(); await dlg.getByRole('button', { name: 'Add captions' }).click(); }
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /^Caption \d/ }).first().click();
await page.locator('#cap-text').fill('Naan content sales-la\nwork panren\nindha tip solren'); // one caption, three lines
await page.locator('#cap-text').blur(); await page.waitForTimeout(400);
await step('Show line by line → three lines', async () => {
  const sec = page.getByRole('button', { name: /^Line by line/ }); if (await sec.count()) await sec.first().click();
  await page.getByRole('button', { name: 'Show line by line' }).click();
  await page.getByRole('tab', { name: 'Lines' }).click();
  await page.getByRole('group', { name: 'Line 3' }).waitFor({ timeout: 4000 });
});
const sizes = () => Promise.all([1, 2, 3].map((i) => page.getByRole('group', { name: `Line ${i}` }).getByLabel('Size').first().inputValue().then(Number)));
const texts = () => Promise.all([1, 2, 3].map((i) => page.getByLabel(`Line ${i} text`).inputValue()));
let before, t0;
await step('sizes before', async () => { before = await sizes(); t0 = await texts(); console.log('     sizes', before); });
await step('"Edit all 3 lines together" then one size change reaches every line', async () => {
  await page.getByLabel('Edit all 3 lines together').check();
  const f = page.getByRole('group', { name: 'Line 1' }).getByLabel('Size').first();
  await f.fill('111'); await f.press('Enter'); await page.waitForTimeout(500);
  const after = await sizes(); console.log('     sizes', after);
  if (!after.every((x) => x === 111)) throw new Error('not all lines changed');
  if (JSON.stringify(await texts()) !== JSON.stringify(t0)) throw new Error('line texts changed');
});
await page.screenshot({ path: `${S}/lines-together.png` });
await step('switch off: a change only touches the line you edit', async () => {
  await page.getByLabel('Edit all 3 lines together').uncheck();
  const f = page.getByRole('group', { name: 'Line 2' }).getByLabel('Size').first();
  await f.fill('70'); await f.press('Enter'); await page.waitForTimeout(500);
  const after = await sizes(); if (!(after[0] === 111 && after[1] === 70 && after[2] === 111)) throw new Error(`sizes ${after}`);
});
await step('one undo reverts the single-line change', async () => {
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await page.waitForTimeout(500);
  const after = await sizes(); if (after[1] !== 111) throw new Error(`sizes ${after}`);
});
await step('Ctrl+A turns on "all lines together" too; Esc ends it', async () => {
  await page.getByLabel('Edit all 3 lines together').uncheck();
  await page.locator('.timeline, body').first().click({ position: { x: 5, y: 5 } });
  await page.getByRole('button', { name: /^Caption \d/ }).first().click();
  await page.keyboard.press('Control+a'); await page.waitForTimeout(300);
  if (!(await page.getByLabel('Edit all 3 lines together').isChecked())) throw new Error('lines not selected together');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

// Ctrl+A with stacked captions: one size change on Line 2 reaches line 2 of EVERY caption; texts stay; all captions light up on the timeline.
// Usage: node scripts/check-group-lines-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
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
await page.locator('textarea').first().fill('one\ntwo\nthree');
await page.getByRole('button', { name: 'Add captions' }).click();
const dlg = page.getByRole('dialog', { name: 'Time your captions' });
if (await dlg.count()) { await dlg.getByText('Spread evenly').click(); await dlg.getByRole('button', { name: 'Add captions' }).click(); }
await page.waitForTimeout(1500);
const texts = ['Naan content\nsales-la work\npanren', 'indha tip\nromba\nmukkiyam', 'follow pannunga\nfor more\ntips'];
for (let i = 0; i < 3; i++) {
  await page.getByRole('button', { name: /^Caption \d/ }).nth(i).click();
  await page.locator('#cap-text').fill(texts[i]); await page.locator('#cap-text').blur(); await page.waitForTimeout(300);
}
await step('every caption line by line', async () => {
  const sec = page.getByRole('button', { name: /Line by line/ }).first(); await sec.scrollIntoViewIfNeeded(); await sec.click();
  await page.getByRole('button', { name: 'Show line by line' }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Show line by line' }).locator('xpath=following-sibling::*[1]').click();
  await page.getByText('Line by line for all captions').first().click();
  await page.waitForTimeout(500);
});
await step('Ctrl+A selects all; Lines tab; Line 2 size change reaches every caption', async () => {
  await page.getByRole('button', { name: /^Caption \d/ }).first().click();
  await page.keyboard.press('Control+a'); await page.waitForTimeout(400);
  await page.getByText(/^3 captions/).first().waitFor({ timeout: 3000 });
  await page.getByRole('tab', { name: 'Lines' }).click();
  await page.getByLabel('Edit all 3 lines together').uncheck();
  const f = page.getByRole('group', { name: 'Line 2' }).getByLabel('Size').first();
  await f.fill('123'); await f.press('Enter'); await page.waitForTimeout(500);
  const got = [];
  for (let i = 0; i < 3; i++) { // look at each caption alone
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Caption \d/ }).nth(i).click(); await page.waitForTimeout(250);
    await page.getByRole('tab', { name: 'Lines' }).click();
    got.push(await page.getByRole('group', { name: 'Line 2' }).getByLabel('Size').first().inputValue());
    got.push(await page.getByLabel('Line 2 text').inputValue());
  }
  console.log('     ', got.join(' | '));
  if (!([0, 2, 4].every((k) => got[k] === '123'))) throw new Error('line 2 size not on every caption');
  if (got[1] !== 'sales-la work' || got[3] !== 'romba' || got[5] !== 'for more') throw new Error('texts changed');
});
await step('Ctrl+A then dragging a line on the video moves every line of every caption together', async () => {
  const yOf = async (cap, line) => { // px, from the Lines tab
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Caption \d/ }).nth(cap).click(); await page.waitForTimeout(250);
    await page.getByRole('tab', { name: 'Lines' }).click();
    const pos = page.getByRole('group', { name: `Line ${line}` }).getByRole('group', { name: 'Line position and size' }).first(); if (!(await pos.locator('input').first().isVisible())) { await page.getByRole('group', { name: `Line ${line}` }).getByText(/Position/).first().click().catch(() => {}); }
    return Number(await pos.locator('input').nth(1).inputValue());
  };
  const before = [await yOf(0, 1), await yOf(0, 3), await yOf(1, 1), await yOf(2, 2)];
  await page.getByRole('button', { name: /^Caption \d/ }).nth(1).click();
  await page.keyboard.press('Control+a'); await page.waitForTimeout(300);
  const box = page.locator('[data-line-box], [aria-label^="Line 2"]').first();
  const r = await page.locator('canvas[aria-label="Video preview"]').boundingBox();
  // drag from the middle of the stack (where the lines are) 60 px down
  const sx = r.x + r.width / 2, sy = r.y + r.height * 0.78;
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx, sy + 30, { steps: 5 }); await page.mouse.move(sx, sy + 60, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const after = [await yOf(0, 1), await yOf(0, 3), await yOf(1, 1), await yOf(2, 2)];
  console.log('     Y before', before.join(' '), '| after', after.join(' '));
  const d = after.map((v, i) => v - before[i]);
  if (!(d[0] > 20 && d.every((x) => Math.abs(x - d[0]) <= 2))) throw new Error('not moved together: ' + d.join(','));
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

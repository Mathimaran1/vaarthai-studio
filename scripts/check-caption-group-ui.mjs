// Select several captions and change them together: paste 3 captions -> "Select all 3" -> set Font size once -> every caption changed -> one undo.
// Usage: node scripts/check-caption-group-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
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
await page.locator('textarea').first().fill('Naan content sales-la work panren\n\nIndha video-la oru tip solren\n\nKadaisiya mukkiyamana vishayam');
await page.getByRole('button', { name: 'Add captions' }).click();
await page.getByRole('dialog', { name: 'Time your captions' }).getByText('Spread evenly').click();
await page.getByRole('dialog', { name: 'Time your captions' }).getByRole('button', { name: 'Add captions' }).click();
await page.waitForTimeout(1500);
const sizeAt = async (re) => { // click a caption on the timeline, read its Font size in Properties
  await page.getByRole('button', { name: re }).first().click(); await page.waitForTimeout(400);
  return Number(await page.getByLabel('Font size').first().inputValue());
};
let before;
await step('three captions, each its own size at first', async () => {
  before = [await sizeAt(/^Caption \d.*Naan/), await sizeAt(/^Caption \d.*Indha/), await sizeAt(/^Caption \d.*Kadaisiya/)];
});
await step('Select all 3 → panel says "3 captions"', async () => {
  await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
  await page.getByRole('button', { name: 'Select all 3' }).click();
  await page.getByText('3 captions', { exact: true }).waitFor({ timeout: 3000 });
});
await step('one font-size change reaches all three', async () => {
  const f = page.getByLabel('Font size').first();
  await f.fill('120'); await f.press('Enter'); await page.waitForTimeout(500);
  const after = [await sizeAt(/^Caption \d.*Naan/), await sizeAt(/^Caption \d.*Indha/), await sizeAt(/^Caption \d.*Kadaisiya/)];
  console.log('     sizes', before.map((x) => x.toFixed(0)), '→', after.map((x) => x.toFixed(0)));
  if (!(after[0] === after[1] && after[1] === after[2] && after[0] > before[0])) throw new Error('not all changed');
});
await step('Only this one → back to a single caption; Ctrl+A selects all again', async () => {
  await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click(); // still in the group: picking a member keeps it
  await page.getByText('3 captions', { exact: true }).waitFor({ timeout: 3000 });
  await page.getByRole('button', { name: 'Only this one' }).click();
  await page.getByText('Select all 3').waitFor({ timeout: 3000 });
  await page.locator('body').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('Control+a');
  await page.getByText('3 captions', { exact: true }).waitFor({ timeout: 3000 });
});
await step('Delete removes all three in one go, one undo brings them back', async () => {
  await page.keyboard.press('Delete'); await page.waitForTimeout(400);
  if (await page.getByRole('button', { name: /^Caption \d/ }).count()) throw new Error('captions still listed');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  if ((await page.getByRole('button', { name: /^Caption \d/ }).count()) < 3) throw new Error('undo did not restore them');
});
await page.screenshot({ path: `${S}/caption-group.png` });
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

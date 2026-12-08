// Looks: Effects > Looks > "Neon night" -> every caption restyled + grade on the clip -> one undo -> Soft Tamil swaps it.
// Usage: node scripts/check-looks-ui.mjs <dir> <clip.mp4>   (needs npm run dev)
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
await page.locator('textarea').first().fill('Naan content sales-la work panren\n\nIndha video-la oru tip solren');
await page.getByRole('button', { name: 'Add captions' }).click();
const dlg = page.getByRole('dialog', { name: 'Time your captions' });
if (await dlg.count()) { await dlg.getByText('Spread evenly').click(); await dlg.getByRole('button', { name: 'Add captions' }).click(); }
await page.waitForTimeout(1200);
await page.locator('button[data-tab="effects"]').click();
await step('Looks pill shows 7 looks', async () => {
  await page.getByRole('tab', { name: 'Looks' }).click();
  const n = await page.getByRole('button', { name: /^Apply the .* look$/ }).count();
  if (n !== 7) throw new Error(`${n} looks`);
});
await page.screenshot({ path: `${S}/looks-panel.png` });
await step('Neon night: captions restyled and the grade is on the clip', async () => {
  await page.getByRole('button', { name: 'Apply the Neon night look' }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Clip clip3/ }).first().click();
  await page.getByText(/Effect: Moody 50 %/).waitFor({ timeout: 4000 });
  await page.getByText(/Effect: Cool 50 %/).waitFor({ timeout: 4000 });
  await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
  await page.getByText(/Neon/).first().waitFor({ timeout: 4000 });
});
await page.mouse.click(300, 624); await page.waitForTimeout(500);
await page.screenshot({ path: `${S}/looks-neon.png` });
await step('one undo takes the whole look back', async () => {
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click(); await page.waitForTimeout(400);
  await page.getByRole('button', { name: /^Clip clip3/ }).first().click();
  if (await page.getByText(/Effect: (Moody|Cool)/).count()) throw new Error('grade still there');
});
await step('Soft Tamil uses the Tamil-friendly font', async () => {
  await page.getByRole('button', { name: 'Apply the Soft Tamil look' }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^Caption \d.*Naan/ }).first().click();
  await page.getByText('Mukta Malar').first().waitFor({ timeout: 4000 });
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

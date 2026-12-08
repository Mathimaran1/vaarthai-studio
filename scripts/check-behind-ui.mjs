// Text behind person on the new cut-out engine: text layer -> Effects > Behind person -> Cut out person -> preview screenshot -> undo.
// Usage: node scripts/check-behind-ui.mjs <dir> <short-talking-clip.mp4>   (needs npm run dev)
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

await step('add a keyword text layer', async () => {
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: 'Highlight title', exact: true }).click();
  await page.waitForTimeout(500);
});
await step('Behind person: cut out the text span', async () => {
  await page.locator('button[data-tab="effects"]').click();
  await page.getByRole('tab', { name: 'Behind person', exact: true }).click();
  await page.getByRole('button', { name: /^Cut out person/ }).click();
  await page.getByText(/Person cut out/).waitFor({ timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/behind-done.png` });
});
await step('cut-out is listed, undo removes it', async () => {
  await page.getByText(/^Person 00:/).waitFor({ timeout: 3000 });
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
  if (await page.getByText(/^Person 00:/).count()) throw new Error('cut-out still listed after undo');
});
await b.close();
if (errors.length) { console.log('ERRORS', errors.slice(0, 5)); process.exit(1); }

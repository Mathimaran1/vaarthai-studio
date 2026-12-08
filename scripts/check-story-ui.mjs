// End-to-end check of the storytelling editor in a fresh browser (does not touch your projects):
// upload video + photo -> hook template -> split-top layout with the photo -> transition -> auto SFX
// -> keyframe diamond -> screenshots + preview pixels + Best-quality export.
// Usage: node scripts/check-story-ui.mjs <screenshot-dir> <sample.mp4> <photo.jpg>   (needs npm run dev)
import { chromium } from 'playwright';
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

await step('import photo to library', async () => {
  await page.getByRole('button', { name: 'Media', exact: true }).click();
  await page.locator('input[type=file][accept*="image"]').first().setInputFiles(photo);
  await page.waitForTimeout(2500);
});
await step('hook template from Text tab', async () => {
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: 'Hook stack', exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /^Text 1: Hook stack/ }).waitFor({ timeout: 3000 });
});
await step('preview shows the hook', async () => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${S}/story-hook.png` });
});
await step('split top layout with photo', async () => {
  await page.keyboard.press('Escape');
  // move playhead to 1.5 s via the ruler
  await page.evaluate(() => { window.__vs.editor.getState().seek(1.5); });
  await page.getByRole('button', { name: 'Layouts', exact: true }).click().catch(async () => {
    await page.getByRole('button', { name: /More/ }).click();
    await page.getByRole('menuitem', { name: 'Layouts' }).click();
  });
  await page.getByRole('button', { name: 'Split top', exact: true }).click();
  await page.locator('button[title$=".jpg"], button[title$=".png"]').first().click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^Overlay 1:/ }).waitFor({ timeout: 3000 });
  await page.screenshot({ path: `${S}/story-split.png` });
});
await step('keyframe diamond + motion', async () => {
  await page.getByRole('button', { name: /^Position & size/ }).click().catch(() => {}); await page.getByRole('button', { name: /Add Scale keyframe/ }).click();
  await page.getByRole('button', { name: /^Motion/ }).first().click(); // collapsed section
  await page.getByRole('button', { name: 'Ken Burns in' }).first().click();
  await page.waitForTimeout(300);
});
await step('effects tab: transition on overlay + auto SFX', async () => {
  await page.getByRole('button', { name: /^Overlay 1:/ }).click();
  const fx = page.locator('button[data-tab="effects"]');
  if (await fx.count()) await fx.click(); else { await page.getByRole('button', { name: /More/ }).click(); await page.getByRole('menuitem', { name: 'Effects' }).click(); }
  await page.getByRole('tab', { name: 'Effects' }).click();
  await page.getByRole('button', { name: /Light leak/ }).first().click();
  await page.locator('button[data-tab="media"]').click();
  await page.getByRole('tab', { name: 'Sounds' }).click();
  await page.getByRole('button', { name: 'Add auto SFX' }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Sound effects:/ }).first().waitFor({ timeout: 3000 });
});
let px = null;
await step('preview canvas draws overlay', async () => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  px = await page.evaluate(() => {
    const c = document.querySelector('canvas[aria-label="Video preview"]');
    const ctx = c.getContext('2d');
    const top = ctx.getImageData(c.width / 2, c.height * 0.1, 1, 1).data;
    const mid = ctx.getImageData(c.width / 2, c.height * 0.7, 1, 1).data;
    return { w: c.width, top: [...top], mid: [...mid] };
  });
  console.log('     preview pixels', JSON.stringify(px));
  await page.screenshot({ path: `${S}/story-ui.png` });
});
await step('export best quality', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole('dialog').getByRole('button', { name: /^Export/ }).last().click();
  await page.getByText(/Download|ready|Saved/i).first().waitFor({ timeout: 120000 });
  await page.screenshot({ path: `${S}/story-export.png` });
});
console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no page errors');
await b.close();

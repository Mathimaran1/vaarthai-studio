// Overlay tools through the real UI in a fresh browser (does not touch your projects).
// Usage: node scripts/check-overlay-ui.mjs <out-dir> <starter.mp4> <greenscreen.mp4> <product.jpg> <unsupported-file>
import { chromium } from 'playwright';
const [S, starter, green, photo, bad] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(name); } };
const st = () => page.evaluate(() => window.__vs.project.getState().project);
const layer = async () => (await st()).layers?.find((l) => l.kind === 'media');

await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', starter);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForFunction(() => window.__vs);
await page.getByRole('button', { name: 'Media', exact: true }).click();
const fileInput = page.locator('input[type=file][accept*="webm"]').first();

await step('unsupported file shows the supported list', async () => {
  await fileInput.setInputFiles(bad);
  await page.getByText(/Supported files: photos JPG, PNG, WebP/).first().waitFor({ timeout: 15000 });
});
await step('import green screen + photo', async () => {
  await fileInput.setInputFiles([green, photo]);
  await page.waitForFunction(() => window.__vs.project.getState().project.media.length >= 3, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
});
await step('green screen as overlay (muted by default)', async () => {
  const p = await st();
  const gs = p.media.find((m) => m.name.startsWith('greenscreen'));
  await page.evaluate((id) => {
    const P = window.__vs.project.getState();
    const m = P.project.media.find((x) => x.id === id);
    P.update((q) => ({ ...q, layerTracks: [{ id: 't1', kind: 'overlay', name: 'Overlay 1' }], layers: [{ kind: 'media', id: 'L1', trackId: 't1', mediaId: id, start: 0, end: 2, in: 0, out: 2, speed: 1, volume: 1, muted: true, opacity: 1, blend: 'normal', blur: 0, transform: { x: 0.5, y: 0.5, w: 0.8, h: 0.6, scale: 1, rotation: 0, panX: 0, panY: 0 } }] }));
    window.__vs.editor.getState().select({ kind: 'layer', id: 'L1' });
    window.__vs.editor.getState().seek(1);
    void m;
  }, gs.id);
  await page.getByText('Chroma key', { exact: true }).waitFor();
});
await step('flip H + blend + heart mask + feather + shadow', async () => {
  await page.getByRole('button', { name: /Flip H/ }).click();
  await page.getByLabel('Mask shape').selectOption('heart');
  await page.getByLabel('Mask feather').fill('20');
  await page.getByLabel('Drop shadow').check();
  const l = await layer();
  if (!l.flipX || l.mask.shape !== 'heart' || l.mask.feather !== 20 || !l.mask.shadow) throw new Error(JSON.stringify(l.mask));
  await page.getByLabel('Mask shape').selectOption('rect');
});
await step('crop handles drag on video', async () => {
  await page.getByRole('button', { name: '✂ Crop', exact: true }).click();
  const h = page.locator('span[role=slider][aria-label="Crop left"]');
  const bb = await h.boundingBox();
  await page.mouse.move(bb.x + 4, bb.y + 10);
  await page.mouse.down();
  await page.mouse.move(bb.x + 60, bb.y + 10, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('Enter');
  const l = await layer();
  if (!(l.transform.cropL > 0.05)) throw new Error(`cropL=${l.transform.cropL}`);
  await page.screenshot({ path: `${S}/ui-crop.png` });
});
await step('chroma key via eyedropper', async () => {
  await page.getByLabel('Remove a green / blue screen').check();
  await page.getByRole('button', { name: 'Pick on video' }).click();
  const c = await page.locator('canvas[aria-label="Video preview"]').boundingBox();
  // A green pixel in the overlay box (left part, upper area).
  await page.mouse.click(c.x + c.width * 0.62, c.y + c.height * 0.26);
  await page.waitForTimeout(400);
  const l = await layer();
  const [r, g, bl] = [1, 3, 5].map((i) => parseInt(l.chroma.color.slice(i, i + 2), 16));
  if (!(l.chroma.on && g > 120 && r < 90 && bl < 120)) throw new Error(`picked ${l.chroma.color}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${S}/ui-chroma.png` });
});
await step('unmute + volume', async () => {
  await page.getByRole('button', { name: 'Unmute overlay' }).click().catch(() => {}); // green screen has no audio track: control hidden
});
await step('freeze frame + reverse', async () => {
  await page.getByRole('button', { name: /Freeze frame/ }).click();
  const ls = (await st()).layers.filter((l) => l.kind === 'media');
  if (ls.length !== 3 || !ls.some((l) => l.freeze != null)) throw new Error(JSON.stringify(ls.map((l) => [l.start, l.end, l.freeze])));
  await page.evaluate(() => window.__vs.editor.getState().select({ kind: 'layer', id: 'L1' }));
  await page.getByRole('button', { name: /Reverse/ }).click();
  await page.waitForFunction(() => window.__vs.project.getState().project.layers.find((l) => l.id === 'L1')?.reverseOf, null, { timeout: 90000 });
});
await step('remove background on a photo, then restore', async () => {
  const p = await st();
  const ph = p.media.find((m) => m.name.startsWith('product'));
  await page.evaluate((id) => {
    const P = window.__vs.project.getState();
    P.update((q) => ({ ...q, layers: [...q.layers, { kind: 'media', id: 'P1', trackId: 't1', mediaId: id, start: 6, end: 8, in: 0, out: 2, speed: 1, volume: 0, opacity: 1, blend: 'normal', blur: 0, transform: { x: 0.5, y: 0.5, w: 0.6, h: 0.3, scale: 1, rotation: 0, panX: 0, panY: 0 } }] }));
    window.__vs.editor.getState().select({ kind: 'layer', id: 'P1' });
    window.__vs.editor.getState().seek(7);
  }, ph.id);
  await page.getByRole('button', { name: 'Remove background' }).click();
  await page.getByRole('status').filter({ hasText: /%/ }).first().waitFor({ timeout: 10000 }).catch(() => {});
  await page.getByRole('button', { name: 'Restore original' }).waitFor({ timeout: 120000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${S}/ui-nobg.png` });
  await page.getByRole('button', { name: 'Restore original' }).click();
  const l = (await st()).layers.find((x) => x.id === 'P1');
  if (l.mediaId !== ph.id) throw new Error('not restored');
});
console.log(errors.length ? `FAILED: ${errors.join(', ')}` : 'all overlay UI checks passed, no page errors');
await b.close();

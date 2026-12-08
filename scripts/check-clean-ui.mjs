// Clean-UI check at 1366x768: throwaway project (plain + stacked captions + a text overlay),
// 6 screenshots of the editor panels + a probe for horizontal scroll / cut-off text.
// Usage: node scripts/check-clean-ui.mjs <screenshot-dir>   (needs npm run dev)
import { chromium } from 'playwright';
const out = process.argv[2] || '.';
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.goto('http://localhost:5173/');
const id = await page.evaluate(async () => {
  const ops = await import('/src/lib/projectOps.ts');
  const db = await import('/src/lib/db.ts');
  const st = await import('/src/store/settingsStore.ts');
  const so = await import('/src/lib/stackOps.ts');
  const lo = await import('/src/lib/layerOps.ts');
  let p = ops.emptyProject('uicheck-clean', 'Clean UI check', '9:16');
  const words = ['Vanakkam nanbargale', 'Inniki oru chinna story\nromba interesting', 'Kadaisi varaikkum paarunga', 'Nandri'];
  let t = 0;
  p.captions = words.map((text) => { const c = ops.newCaption(t, '9:16', st.defaultCaptionStyle('9:16'), text, 2); t += 2; return c; });
  p.captions[1] = so.applyStoryStack(so.makeStacked(p.captions[1], '9:16'), '9:16');
  p = lo.addLayer(p, lo.newTextLayer('hook', 4.5), 'text');
  await db.saveProject(p);
  return p.id;
});
await page.goto(`http://localhost:5173/editor/${id}`);
await page.waitForTimeout(2000);
const probe = () => page.evaluate(() => {
  const issues = [];
  const scope = '[aria-label=Properties], [aria-label="Tools panel"]';
  for (const el of document.querySelectorAll(`${scope}, [aria-label=Properties] section, [aria-label="Tools panel"] section, [role=tabpanel]`)) {
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && !['hidden', 'visible', 'clip'].includes(cs.overflowX) && !el.classList.contains('no-scrollbar') && !el.closest('[aria-label=Timeline]'))
      issues.push(`hscroll: ${el.tagName} ${el.getAttribute('aria-label') || String(el.className).slice(0, 60)}`);
  }
  for (const el of document.querySelectorAll('button, span, label, h3, p')) {
    if (!el.offsetParent || el.children.length || !el.closest(scope)) continue;
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflow === 'hidden' && !el.closest('[title]')) issues.push(`cut: "${el.textContent.trim().slice(0, 40)}"`);
    if (parseFloat(cs.fontSize) < 11 && el.textContent.trim()) issues.push(`small ${cs.fontSize}: "${el.textContent.trim().slice(0, 30)}"`);
  }
  return [...new Set(issues)].slice(0, 15);
});
const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, await probe()); };
const step = async (name, fn) => { try { await fn(); await shot(name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); } };
await step('a-nothing-selected', async () => { await page.keyboard.press('Escape'); });
await step('b-stacked-style', async () => {
  await page.evaluate(() => { const v = window.__vs; v.editor.getState().select({ kind: 'caption', id: v.project.getState().project.captions[1].id }); });
  await page.getByRole('tab', { name: 'Style' }).click();
});
await step('c-lines', async () => { await page.getByRole('tab', { name: 'Lines' }).click(); });
await step('d-animate', async () => { await page.getByRole('tab', { name: 'Animate' }).click(); });
await step('e-overlay', async () => { await page.keyboard.press('Escape'); await page.getByRole('button', { name: /^Text 1:/ }).first().click(); });
await step('f-captions-panel', async () => { await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Captions', exact: true }).first().click(); });
console.log('errors:', errors.slice(0, 10));
await b.close();

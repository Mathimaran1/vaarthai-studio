// Screenshots of a project in the editor at given times. Usage: node shots.mjs <projectId> <outDir> <prefix> t1 t2 ...
// The project is (re)loaded from data/projects into this browser profile's IndexedDB first.
import { chromium } from 'playwright';
const [id, out, prefix, ...times] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext('/tmp/vs-ref-edit-profile', { channel: 'chrome', viewport: { width: 1366, height: 768 } });
const page = ctx.pages()[0] || await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5173/');
await page.evaluate(async (id) => {
  const db = await import('/src/lib/db.ts');
  if (await db.loadProject(id)) return;
  const all = await (await fetch('/api/projects')).json();
  const p = all.find((x) => x.id === id);
  await db.saveProject(p);
}, id);
await page.goto(`http://localhost:5173/editor/${id}`);
await page.waitForTimeout(3000);
for (const t of times) {
  await page.evaluate((t) => { const v = window.__vs; v.editor.getState().select(null); v.editor.getState().seek(Number(t)); }, t);
  await page.waitForTimeout(1800);
  const name = `${out}/${prefix}-${String(t).replace('.', '_')}.png`;
  const mon = page.locator('canvas').first();
  await page.screenshot({ path: name });
  console.log(name);
}
console.log('errors', errors.slice(0, 5));
await ctx.close();

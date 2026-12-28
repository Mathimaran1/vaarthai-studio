// Duplicate a backed-up project (data/projects) into a new id + name via the app's db module. Never touches the source.
// Usage: node copy.mjs <sourceId> <newId> "<new name>"
import { chromium } from 'playwright';
const [src, nid, name] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext('/tmp/vs-ref-edit-profile', { channel: 'chrome', viewport: { width: 1366, height: 768 } });
const page = ctx.pages()[0] || await ctx.newPage();
await page.goto('http://localhost:5173/');
console.log(await page.evaluate(async ({ src, nid, name }) => {
  const db = await import('/src/lib/db.ts');
  const all = await (await fetch('/api/projects')).json();
  const p = structuredClone(all.find((x) => x.id === src));
  p.id = nid; p.name = name; p.updatedAt = new Date().toISOString();
  await db.saveProject(p);
  return `${p.id} ${p.name} captions=${p.captions.length}`;
}, { src, nid, name }));
await page.waitForTimeout(500);
await ctx.close();

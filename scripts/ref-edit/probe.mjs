// Run a JS snippet file inside the app page (modules available via import('/src/...')). Usage: node probe.mjs snippet.js
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const code = readFileSync(process.argv[2], 'utf8');
const ctx = await chromium.launchPersistentContext('/tmp/vs-ref-edit-profile', { channel: 'chrome', viewport: { width: 1366, height: 768 } });
const page = ctx.pages()[0] || await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', String(e)));
await page.goto('http://localhost:5173/');
const res = await page.evaluate(`(async () => { ${code} })()`);
console.log(typeof res === 'string' ? res : JSON.stringify(res, null, 1));
await page.waitForTimeout(500);
await ctx.close();

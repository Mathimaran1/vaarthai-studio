// Auto-reframe: a 16:9 clip switched to 9:16 has black bars; the toast / "Fill the frame" makes it cover the frame; export keeps it.
// Usage: node scripts/check-reframe-ui.mjs <dir> <wide.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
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
await page.waitForTimeout(1500);
// share of near-black pixels in the preview canvas (the empty bars)
const black = () => page.evaluate(() => { const c = document.querySelector('canvas[aria-label="Video preview"]'); const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, t = 0; for (let i = 0; i < d.length; i += 40) { t++; if (d[i] < 12 && d[i + 1] < 12 && d[i + 2] < 12) n++; } return n / t; });
await step('16:9 clip in a 9:16 frame has black bars; the toast offers Fill the frame', async () => {
  await page.locator('#ratio-select').selectOption('9:16'); await page.waitForTimeout(800);
  const bars = await black(); console.log('     black share before', bars.toFixed(2));
  if (bars < 0.3) throw new Error('expected bars');
  await page.getByRole('button', { name: 'Fill the frame' }).first().click();
  await page.waitForFunction(() => { const c = document.querySelector('canvas[aria-label="Video preview"]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, t = 0; for (let i = 0; i < d.length; i += 40) { t++; if (d[i] < 12 && d[i + 1] < 12 && d[i + 2] < 12) n++; } return n / t < 0.1; }, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(500);
});
await step('after Fill the frame there are no bars', async () => {
  const bars = await black(); console.log('     black share after', bars.toFixed(2));
  if (bars > 0.03) throw new Error('bars remain');
});
await page.screenshot({ path: `${S}/reframe.png` });
await step('undo brings the bars back (one step)', async () => {
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click(); await page.waitForTimeout(600);
  if ((await black()) < 0.3) throw new Error('undo did not restore');
  await page.getByRole('button', { name: 'Redo', exact: true }).first().click(); await page.waitForTimeout(600);
});
await step('export 9:16 720p has no black bars', async () => {
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 240000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  const dims = execSync(`ffprobe -v error -show_entries stream=width,height -of csv=p=0 "${newest}/${mp4}" | head -1`).toString().trim();
  const share = Number(execSync(`ffmpeg -v error -ss 1 -i "${newest}/${mp4}" -frames:v 1 -vf "scale=90:-1,format=gray" -f rawvideo - | python3 -c "import sys;d=sys.stdin.buffer.read();print(sum(1 for v in d if v<12)/len(d))"`).toString());
  execSync(`ffmpeg -v error -y -ss 1 -i "${newest}/${mp4}" -frames:v 1 "${S}/reframe-export.png"`);
  console.log(`     export ${dims}, black share ${share.toFixed(3)}`);
  if (share > 0.03) throw new Error('export has bars');
  if (process.env.CHECK_SUBJECT) { // the person must now sit in the middle of the exported frame
    const out = execSync(`cd backend && .venv/bin/python -c "import sys,json;sys.path.insert(0,'.');from pathlib import Path;from services import anim;print(json.dumps(anim.find_subject(Path('../${newest}/${mp4}'),3.0)))"`).toString().trim();
    const sub = JSON.parse(out); console.log('     person in export', JSON.stringify(sub));
    if (!sub || Math.abs(sub.x - 0.5) > 0.1) throw new Error('person not centred');
  }
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

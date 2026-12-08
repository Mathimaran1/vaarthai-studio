// Voice clean-up in the export dialog: Light / Strong choice appears, and Strong lowers the noise floor of the exported file.
// Usage: node scripts/check-voice-clean-ui.mjs <dir> <noisy.mp4>   (needs npm run dev)
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const [S, sample] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e).split('\n')[0]); errors.push(name); } };
// noise floor = loudness of the quietest 10 % of 50 ms windows (where only the hiss is left)
const floor = (f) => Number(execSync(`ffmpeg -v error -i "${f}" -vn -ac 1 -ar 16000 -f s16le - | python3 -c "
import sys,array,math
a=array.array('h');a.frombytes(sys.stdin.buffer.read())
w=800;r=sorted(math.sqrt(sum(x*x for x in a[i:i+w])/w) for i in range(0,len(a)-w,w))
print(r[max(0,len(r)//10)]/32768)"`).toString());
await page.goto('http://localhost:5173/new');
await page.setInputFiles('input[type=file]', sample);
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => x.textContent === 'Open editor' && !x.disabled), null, { timeout: 60000 });
await page.getByRole('button', { name: 'Open editor' }).click();
await page.waitForURL(/editor/);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /^Export/ }).first().click();
await step('turning clean-up on shows Light / Strong', async () => {
  const norm = page.getByText(/^Normalise loudness/); await norm.click(); // off, so levels are comparable
  await page.getByText(/^Clean up the voice/).click();
  await page.getByRole('radiogroup', { name: 'Clean-up strength' }).waitFor({ timeout: 3000 });
  await page.getByRole('radio', { name: 'Strong' }).click();
  if ((await page.getByRole('radio', { name: 'Strong' }).getAttribute('aria-checked')) !== 'true') throw new Error('Strong not selected');
});
await step('export: the hiss floor is much lower than in the source', async () => {
  await page.getByRole('button', { name: '720p' }).click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByText(/Your video is ready/).waitFor({ timeout: 240000 });
  const dir = 'data/exports';
  const newest = readdirSync(dir).map((d) => `${dir}/${d}`).filter((d) => statSync(d).isDirectory()).sort((a, c) => statSync(c).mtimeMs - statSync(a).mtimeMs)[0];
  const mp4 = readdirSync(newest).find((f) => f.endsWith('.mp4'));
  const src = floor(sample), out = floor(`${newest}/${mp4}`);
  console.log(`     noise floor source ${src.toFixed(4)} -> export ${out.toFixed(4)}`);
  if (!(out < src * 0.4)) throw new Error('noise not reduced enough');
});
await b.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }

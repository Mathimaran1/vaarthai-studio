// Parallel export == serial export, byte for byte.
// A short synthetic job (3 s, 360×640, 30 fps: video clip with a push-in, image clip with a transition,
// blurred letter-by-letter glow caption, stacked caption, follow-video) is rendered
//   (a) by the original algorithm in a child process (one thread, no clip speed-up, no frame reuse),
//   (b) serially with the speed-ups, (c) by 3 worker threads, (d) by 3 workers with one crashing mid-way.
// Every frame must be identical, in order, with the right count. Same for an overlay-only job.
// Usage: node render/parallel.test.ts   (exit code 1 on failure)
import { createCanvas } from '@napi-rs/canvas';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SourceFeed, composeFrames, frameCount, type ComposeJob } from './compose.ts';
import { overlayFrames, type OverlayJob } from './overlayCore.ts';
import { renderOrdered } from './parallel.ts';

const sha = (b: Uint8Array) => createHash('sha1').update(b).digest('hex');
const [mode, kindArg, fileArg] = process.argv.slice(2);

// Child mode: per-frame hashes of the serial renderer (run with VAARTHAI_RENDER_CLIP=0 VAARTHAI_RENDER_SKIP=0).
if (mode === '--hashes') {
  const job = JSON.parse((await import('node:fs')).readFileSync(fileArg, 'utf8'));
  const out: string[] = [];
  if (kindArg === 'compose') for await (const b of composeFrames(job as ComposeJob)) out.push(sha(b));
  else for (const b of overlayFrames(job as OverlayJob)) out.push(sha(b));
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

const W = 360, H = 640, FPS = 30;
const dir = mkdtempSync(join(tmpdir(), 'vaarthai-par-'));
const video = join(dir, 'v.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=30:duration=2`, '-pix_fmt', 'yuv420p', video]);
const png = join(dir, 'i.png');
{
  const c = createCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#203060'); g.addColorStop(1, '#e08030');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  writeFileSync(png, c.toBuffer('image/png'));
}

const glow = {
  id: 'g', text: 'Winter-la\njoint', start: 0.1, end: 2.9, x: 0.5, y: 0.7, maxWidth: 0.8, align: 'center', followVideo: true,
  words: [{ text: 'Winter-la', start: 0.1, end: 0.9 }, { text: 'joint', start: 0.9, end: 2.9 }],
  preset: {
    id: 'hookline', name: 'Hook line', font: 'Montserrat', weight: 900, sizePctOfWidth: 9, case: 'none', tracking: 0,
    fill: { type: 'solid', color: '#b6ff1a' }, active: {}, entrance: { type: 'letters', staggerMs: 70, durationMs: 320, overshoot: 1.7, spread: true },
    stroke: { widthEm: 0.045, color: 'rgba(0,0,0,0.85)' }, shadows: [{ x: 0, y: 0.05, blur: 0.22, color: 'rgba(0,0,0,0.75)' }],
    italic: true, glow: { color: 'rgba(90,255,0,0.65)', layers: [0.15, 0.45] },
  },
};
const stacked = {
  id: 's', text: 'Oru\nchinna', start: 1.2, end: 3, x: 0.5, y: 0.2, maxWidth: 0.8, align: 'center', preset: {},
  lines: [
    { text: 'Oru', fontFamily: 'Inter', weight: 700, size: 72, letterSpacing: 0, color: '#FAF8F8', stroke: { width: 3, color: '#111' },
      shadow: { blur: 14, x: 0, y: 4, opacity: 0.85, color: '#000' }, width: 0.86, align: 'center', anim: { in: { type: 'blurRise', duration: 0.3 } }, x: 0.5, y: 0.2 },
    { text: 'chinna', fontFamily: 'Playfair Display', weight: 700, italic: true, size: 112, letterSpacing: 0, color: '#F2D012', width: 0.86, align: 'center', x: 0.5, y: 0.3 },
  ],
};
const compose = {
  width: W, height: H, fps: FPS, duration: 3,
  files: { v: { path: video, kind: 'video', width: W, height: H }, i: { path: png, kind: 'image', width: W, height: H } },
  scene: {
    background: '#000000',
    media: [{ id: 'v', kind: 'video', width: W, height: H }, { id: 'i', kind: 'image', width: W, height: H }],
    videoTrack: [
      { id: 'a', mediaId: 'v', trackStart: 0, in: 0, out: 1.6, speed: 1, frames: [{ start: 0.2, end: 1.6, ease: 0.8, frame: { scale: 1.2, panX: 0, panY: -0.3 } }] },
      { id: 'b', mediaId: 'i', trackStart: 1.6, in: 0, out: 1.4, speed: 1, transitionIn: { type: 'pixelate', duration: 0.4 } },
    ],
    layers: [], tracks: [], captions: [glow, stacked],
  },
};
const overlay = { width: W, height: H, fps: 60, duration: 3, captions: [glow] };
const composeFile = join(dir, 'compose.json');
const overlayFile = join(dir, 'overlay.json');
writeFileSync(composeFile, JSON.stringify(compose));
writeFileSync(overlayFile, JSON.stringify(overlay));

let fail = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

async function run(kind: 'compose' | 'overlay', file: string, workers: number, crash?: string) {
  if (crash) process.env.VAARTHAI_TEST_CRASH_FRAME = crash;
  const out: string[] = [];
  try {
    await renderOrdered(kind, file, { workers }, (b) => { out.push(sha(b)); });
  } finally {
    delete process.env.VAARTHAI_TEST_CRASH_FRAME;
  }
  return out;
}

// A slow reader must still get a clip's last frames after FFmpeg has exited (they were dropped before).
{
  const toEnd = { ...compose, duration: 2, scene: { ...compose.scene, videoTrack: [{ id: 'a', mediaId: 'v', trackStart: 0, in: 0, out: 2, speed: 1 }], captions: [] } };
  const lastFrames = async (pause: number) => {
    const feed = new SourceFeed(toEnd as unknown as ComposeJob);
    let last = '';
    for (let f = 0; f < 60; f++) {
      if (f === 59 && pause) await new Promise((r) => setTimeout(r, pause)); // FFmpeg finishes meanwhile
      const s = await feed.advance();
      last = s.map((x) => `${x.ver}:${x.buf ? sha(x.buf) : '-'}`).join(' ');
    }
    feed.close();
    return last;
  };
  const fast = await lastFrames(0);
  check((await lastFrames(800)) === fast, `decoder: last frame after FFmpeg exits == read without pause (${fast.slice(0, 10)})`);
}

for (const [kind, file, job] of [['compose', composeFile, compose], ['overlay', overlayFile, overlay]] as const) {
  const total = frameCount(job);
  const original: string[] = JSON.parse(execFileSync(process.execPath, [new URL(import.meta.url).pathname, '--hashes', kind, file], {
    env: { ...process.env, VAARTHAI_RENDER_CLIP: '0', VAARTHAI_RENDER_SKIP: '0' }, maxBuffer: 1 << 24,
  }).toString());
  const serial = await run(kind, file, 1);
  const par = await run(kind, file, 3);
  const crashed = await run(kind, file, 3, String(Math.floor(total / 2)));
  const same = (a: string[]) => a.length === original.length && a.every((h, i) => h === original[i]);
  const firstDiff = (a: string[]) => a.findIndex((h, i) => h !== original[i]);
  check(original.length === total, `${kind}: ${total} frames`);
  check(new Set(original).size > total / 4, `${kind}: frames actually change over time (${new Set(original).size} distinct)`);
  check(same(serial), `${kind}: serial with speed-ups == original (first diff ${firstDiff(serial)})`);
  check(same(par), `${kind}: 3 workers == original, in order (first diff ${firstDiff(par)})`);
  check(same(crashed), `${kind}: worker crash at frame ${Math.floor(total / 2)} falls back, output unchanged (first diff ${firstDiff(crashed)})`);
}
if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
process.exit(0);

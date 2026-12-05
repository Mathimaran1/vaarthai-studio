// Render a 4-second 1080×1920 sample of every premium preset to
// docs/style-samples/<id>.mp4, through the same Node → FFmpeg pipe as the export.
// Usage: node render/samples.ts
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PREMIUM_PRESETS, type Preset } from '../shared/premiumPresets.ts';
import { needsMask, ROOT, writeFrames, type OverlayJob } from './overlayCore.ts';

const W = 1080, H = 1920, FPS = 30, DUR = 4;
const out = join(ROOT, 'docs', 'style-samples');
mkdirSync(out, { recursive: true });

/** FFmpeg filter: base video + caption overlay (+ frosted blur under glass boxes). */
export function overlayFilter(base: string, ov: string, W: number, H: number, mask: boolean, outLabel = 'out'): string {
  if (!mask) return `${ov}format=rgba[ovr];${base}[ovr]overlay=0:0:format=auto[${outLabel}]`;
  return [
    `${ov}format=rgba,split[ova][ovb]`,
    `[ova]crop=${W}:${H}:0:0[ovtop]`,
    `[ovb]crop=${W}:${H}:0:${H},format=gray[mask]`,
    `${base}split[bg1][bg2]`,
    `[bg2]gblur=sigma=${Math.round(W * 0.012)}[blur]`,
    `[blur][mask]alphamerge[frost]`,
    `[bg1][frost]overlay=0:0:format=auto[frosted]`,
    `[frosted][ovtop]overlay=0:0:format=auto[${outLabel}]`,
  ].join(';');
}

async function render(p: Preset) {
  const words = 'Naan content sales-la work panren'.split(' ').map((t, k) => ({ text: t, start: 0.25 + k * 0.6, end: 0.25 + k * 0.6 + 0.6, emphasis: k === 2 }));
  const job: OverlayJob = { width: W, height: H, fps: FPS, duration: DUR, captions: [{ id: p.id, text: words.map((w) => w.text).join(' '), start: 0.2, end: 3.9, x: 0.5, y: 0.62, maxWidth: 0.86, words, preset: p }] };
  const mask = needsMask(job);
  const bg = (p.tileBg || '#222222').replace('#', '0x');
  // Colourful, softly blurred backdrop so readability (and the glass frost) is visible.
  const base = `[0:v]format=yuv420p,gblur=sigma=30,eq=brightness=-0.12:saturation=0.7[b0];color=c=${bg}:s=${W}x${H}:r=${FPS}:d=${DUR}[tint];[b0][tint]blend=all_mode=normal:all_opacity=0.55[base]`;
  const args = ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=${FPS}:duration=${DUR}`,
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${mask ? H * 2 : H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-filter_complex', `${base};${overlayFilter('[base]', '[1:v]', W, H, mask, 'out')}`,
    '-map', '[out]', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-t', String(DUR), join(out, `${p.id}.mp4`)];
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise<void>((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  await writeFrames(job, ff.stdin);
  ff.stdin.end();
  await done;
  console.log('wrote', `docs/style-samples/${p.id}.mp4`);
}

if (process.argv[1]?.endsWith('samples.ts')) {
  for (const p of PREMIUM_PRESETS) await render(p);
}

// Node side of the premium renderer: registers the shared fonts and streams
// raw RGBA frames (drawn by shared/captionRenderer.ts) for FFmpeg.

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawCaptions, drawFrostMask, isVisible, type RenderCaption } from '../shared/captionRenderer.ts';
import { SYSTEM_FONTS, addSystemFonts, systemFamilyName } from '../shared/systemFonts.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FONTS_DIR = join(ROOT, 'assets', 'fonts');

let fontsReady = false;
export function registerFonts(dir = FONTS_DIR): void {
  if (fontsReady) return;
  const manifest: { family: string; file: string }[] = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  for (const f of manifest) {
    if (!GlobalFonts.registerFromPath(join(dir, f.file), f.family)) throw new Error(`Could not load font ${f.file}`);
  }
  registerSystemFonts();
  fontsReady = true;
}

/** System fonts installed here (Times New Roman, Impact): read in place, never copied. Same lookup as backend/services/system_fonts.py. */
export function registerSystemFonts(): string[] {
  let out = '';
  try {
    out = execFileSync('fc-list', ['--format', '%{family[0]}|%{style[0]}|%{file}\n'], { encoding: 'utf8', timeout: 20000 });
  } catch { return []; }
  const keys: string[] = [];
  for (const line of out.split('\n')) {
    const [fam, style, file] = line.split('|');
    const f = SYSTEM_FONTS.find((x) => x.family === fam && x.style === style && !keys.includes(x.key));
    if (f && file && GlobalFonts.registerFromPath(file, systemFamilyName(f.key))) keys.push(f.key);
  }
  addSystemFonts(keys);
  return keys;
}

export type OverlayJob = {
  width: number;
  height: number;
  fps: number;
  duration: number; // seconds
  captions: RenderCaption[];
};

/** Does any caption use a frosted glass box? (then a mask is stacked under each frame) */
export const needsMask = (job: OverlayJob) => job.captions.some((c) => c.preset.box?.frost);

/**
 * Yields one Buffer per frame: W×H RGBA, or W×2H (overlay on top, frost mask below)
 * when needsMask(job). Frames without a visible caption reuse a cached transparent buffer.
 */
export function* overlayFrames(job: OverlayJob): Generator<Buffer> {
  registerFonts();
  const { width: W, height: H, fps } = job;
  const mask = needsMask(job);
  const total = Math.ceil(job.duration * fps);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  const mcanvas = mask ? createCanvas(W, H) : null;
  const mctx = mcanvas ? (mcanvas.getContext('2d') as unknown as CanvasRenderingContext2D) : null;
  const blank = Buffer.alloc(W * H * 4 * (mask ? 2 : 1));
  for (let f = 0; f < total; f++) {
    const t = f / fps;
    const visible = job.captions.filter((c) => isVisible(c, t));
    if (!visible.length) {
      yield blank;
      continue;
    }
    ctx.clearRect(0, 0, W, H);
    drawCaptions(ctx, visible, t, W, H);
    const top = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
    if (!mctx) {
      yield top;
      continue;
    }
    mctx.clearRect(0, 0, W, H);
    drawFrostMask(mctx, visible, t, W, H);
    yield Buffer.concat([top, Buffer.from(mctx.getImageData(0, 0, W, H).data.buffer)]);
  }
}

/** Write all frames to a stream with backpressure; reports progress via callback. */
export async function writeFrames(job: OverlayJob, out: NodeJS.WritableStream, onProgress?: (done: number, total: number) => void) {
  const total = Math.ceil(job.duration * job.fps);
  let i = 0;
  for (const buf of overlayFrames(job)) {
    if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
    i++;
    if (onProgress && (i % 15 === 0 || i === total)) onProgress(i, total);
  }
}

// Node side of the premium renderer: registers the shared fonts and streams
// raw RGBA frames (drawn by shared/captionRenderer.ts) for FFmpeg.

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawCaptions, drawFrostMask, isVisible, type RenderCaption } from '../shared/captionRenderer.ts';
import { SYSTEM_FONTS, addSystemFonts, systemFamilyName } from '../shared/systemFonts.ts';
import { FrameRecorder } from './frameRecorder.ts';
import { installBoundedFilters } from './boundedFilter.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const FONTS_DIR = join(ROOT, 'assets', 'fonts');

let fontsReady = false;
export function registerFonts(dir = FONTS_DIR): void {
  if (fontsReady) return;
  if (process.env.VAARTHAI_RENDER_CLIP !== '0') installBoundedFilters();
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
export function* overlayFrames(job: OverlayJob, opts: RangeOpts = {}): Generator<Buffer> {
  const r = new OverlayRenderer(job, opts.stats);
  const total = Math.ceil(job.duration * job.fps);
  const to = Math.min(total, opts.to ?? total);
  for (let f = Math.max(0, opts.from ?? 0); f < to; f++) yield r.frame(f);
}

/** Frame range [from, to) and optional timing counters (ms). */
export type RangeOpts = { from?: number; to?: number; stats?: Record<string, number> };

/** Skip redrawing frames that draw exactly the same calls as the previous one (VAARTHAI_RENDER_SKIP=0 turns it off). */
const SKIP = process.env.VAARTHAI_RENDER_SKIP !== '0';

/**
 * Draws overlay frames at any frame number (each frame depends only on its time, so frames can be
 * drawn out of order / in parallel). When a frame records the same canvas calls as the previous frame
 * this renderer drew, the previous pixels are returned instead of drawing again (`reused`).
 */
export class OverlayRenderer {
  private W: number;
  private H: number;
  private ctx: CanvasRenderingContext2D;
  private mctx: CanvasRenderingContext2D | null;
  private rec: FrameRecorder;
  private mrec: FrameRecorder | null;
  private prevSig: string | null = null;
  private prevBuf: Buffer | null = null;
  readonly blank: Buffer;
  /** Was the last frame a copy of the previous one / fully transparent? */
  reused = false;
  wasBlank = false;

  private job: OverlayJob;
  private stats?: Record<string, number>;

  constructor(job: OverlayJob, stats?: Record<string, number>) {
    this.job = job;
    this.stats = stats;
    registerFonts();
    const { width: W, height: H } = job;
    this.W = W;
    this.H = H;
    const mask = needsMask(job);
    const shadow = () => createCanvas(1, 1).getContext('2d') as unknown as CanvasRenderingContext2D;
    this.ctx = createCanvas(W, H).getContext('2d') as unknown as CanvasRenderingContext2D;
    this.mctx = mask ? (createCanvas(W, H).getContext('2d') as unknown as CanvasRenderingContext2D) : null;
    this.rec = new FrameRecorder(shadow());
    this.mrec = mask ? new FrameRecorder(shadow()) : null;
    this.blank = Buffer.alloc(W * H * 4 * (mask ? 2 : 1));
  }

  private add(k: string, t0: number) {
    if (this.stats) this.stats[k] = (this.stats[k] ?? 0) + performance.now() - t0;
  }

  frame(f: number): Buffer {
    const { W, H, ctx, mctx } = this;
    const t = f / this.job.fps;
    this.reused = false;
    this.wasBlank = false;
    const visible = this.job.captions.filter((c) => isVisible(c, t));
    if (!visible.length) {
      this.wasBlank = true;
      return this.blank;
    }
    let t0 = performance.now();
    let sig: string | null = null;
    if (SKIP) {
      this.rec.reset();
      drawCaptions(this.rec.ctx, visible, t, W, H);
      sig = this.rec.signature();
      if (sig !== null && this.mrec) {
        this.mrec.reset();
        drawFrostMask(this.mrec.ctx, visible, t, W, H);
        const m = this.mrec.signature();
        sig = m === null ? null : `${sig}\n${m}`;
      }
      this.add('record', t0);
      if (sig !== null && sig === this.prevSig && this.prevBuf) {
        this.reused = true;
        return this.prevBuf;
      }
    }
    t0 = performance.now();
    ctx.clearRect(0, 0, W, H);
    if (sig !== null) this.rec.replay(ctx);
    else drawCaptions(ctx, visible, t, W, H);
    this.add('captions draw', t0);
    t0 = performance.now();
    let buf = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
    this.add('readback', t0);
    if (mctx) {
      mctx.clearRect(0, 0, W, H);
      if (sig !== null) this.mrec!.replay(mctx);
      else drawFrostMask(mctx, visible, t, W, H);
      buf = Buffer.concat([buf, Buffer.from(mctx.getImageData(0, 0, W, H).data.buffer)]);
    }
    this.prevSig = sig;
    this.prevBuf = buf;
    return buf;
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

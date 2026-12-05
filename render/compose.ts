// Node compositor for the storytelling export:
//   node render/compose.ts job.json  > raw RGBA frames on stdout
// Each video item is decoded by its own FFmpeg process (at export fps × speed),
// read with backpressure, and drawn by the shared compositor — the same code
// the browser preview uses.

import { createCanvas, ImageData, loadImage } from '@napi-rs/canvas';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { activeSources, drawFrame, type CompositorEnv, type Scene } from '../shared/compositor.ts';
import { registerFonts } from './overlayCore.ts';

export type ComposeJob = {
  width: number;
  height: number;
  fps: number;
  duration: number;
  scene: Scene;
  /** mediaId -> file on disk + probe info */
  files: Record<string, {
    path: string; kind: 'video' | 'image' | 'audio'; width?: number; height?: number;
    /** FFmpeg input options, e.g. ['-c:v', 'libvpx-vp9'] so WebM keeps its alpha channel. */
    inputArgs?: string[];
    duration?: number;
  }>;
};

type AnyCanvas = ReturnType<typeof createCanvas>;

class VideoDecoder {
  private proc: ChildProcessWithoutNullStreams;
  private out: Readable;
  private frameBytes: number;
  private index = -1;
  private ended = false;
  // Looping sources: FFmpeg keeps producing frames (-stream_loop -1); we unwrap the timeline's wrapped source time.
  private loopSpan = 0;
  private wraps = 0;
  private lastSrc = -1;
  readonly canvas: AnyCanvas;
  private ctx: ReturnType<AnyCanvas['getContext']>;

  readonly start: number;
  readonly rate: number;
  readonly w: number;
  readonly h: number;

  constructor(path: string, start: number, rate: number, w: number, h: number, inputArgs: string[] = [], loopSpan = 0) {
    this.start = start;
    this.rate = rate;
    this.w = w;
    this.h = h;
    this.frameBytes = w * h * 4;
    this.canvas = createCanvas(w, h);
    this.ctx = this.canvas.getContext('2d');
    this.loopSpan = loopSpan;
    this.proc = spawn('ffmpeg', ['-v', 'error', ...(loopSpan > 0 ? ['-stream_loop', '-1'] : []), ...inputArgs, '-ss', start.toFixed(3), '-i', path, '-an',
      '-vf', `fps=${rate.toFixed(4)},scale=${w}:${h}:flags=bicubic`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
    this.out = this.proc.stdout;
    this.out.on('end', () => { this.ended = true; });
    this.proc.stderr.on('data', () => undefined);
  }

  private readFrame(): Promise<Buffer | null> {
    return new Promise((resolve) => {
      const tryRead = () => {
        const b = this.out.read(this.frameBytes) as Buffer | null;
        if (b) return resolve(b);
        if (this.ended || this.out.readableEnded) return resolve(null);
        const onR = () => { cleanup(); tryRead(); };
        const onE = () => { cleanup(); resolve(this.out.read(this.frameBytes) as Buffer | null); };
        const cleanup = () => { this.out.off('readable', onR); this.out.off('end', onE); };
        this.out.once('readable', onR);
        this.out.once('end', onE);
      };
      tryRead();
    });
  }

  /** Make the canvas show the frame for source time `src` (holds the last frame at the end). */
  async advanceTo(srcIn: number): Promise<void> {
    let src = srcIn;
    if (this.loopSpan > 0) {
      if (this.lastSrc >= 0 && srcIn < this.lastSrc - this.loopSpan / 2) this.wraps++;
      this.lastSrc = srcIn;
      src = srcIn + this.wraps * this.loopSpan;
    }
    const want = Math.max(0, Math.floor((src - this.start) * this.rate + 1e-6));
    let last: Buffer | null = null;
    while (this.index < want) {
      const b = await this.readFrame();
      if (!b) break;
      this.index++;
      last = b;
    }
    if (last) this.ctx.putImageData(new ImageData(new Uint8ClampedArray(last.buffer, last.byteOffset, last.length), this.w, this.h), 0, 0);
  }

  close() {
    if (this.proc.exitCode === null) this.proc.kill('SIGKILL');
  }
}

/** Decode size: keep aspect, longest side ≤ max(export W,H), even numbers. */
function decodeSize(w: number, h: number, maxSide: number): [number, number] {
  const s = Math.min(1, maxSide / Math.max(w, h));
  const even = (v: number) => Math.max(2, Math.round((v * s) / 2) * 2);
  return [even(w), even(h)];
}

export async function* composeFrames(job: ComposeJob): AsyncGenerator<Buffer> {
  registerFonts();
  const { width: W, height: H, fps, scene } = job;
  const images = new Map<string, Awaited<ReturnType<typeof loadImage>>>();
  for (const [id, f] of Object.entries(job.files)) if (f.kind === 'image') images.set(id, await loadImage(f.path));

  const decoders = new Map<string, VideoDecoder>();
  const speedOf = (key: string) => {
    const [kind, id] = key.split(':');
    if (kind === 'clip') return scene.videoTrack.find((c) => c.id === id)?.speed || 1;
    const l = scene.layers.find((x) => x.id === id);
    return l && l.kind === 'media' ? l.speed || 1 : 1;
  };
  const env: CompositorEnv = {
    createCanvas: (w, h) => createCanvas(w, h) as unknown as ReturnType<CompositorEnv['createCanvas']>,
    frame: (key, mediaId) => {
      const img = images.get(mediaId);
      if (img) return img as unknown as CanvasImageSource;
      return (decoders.get(key)?.canvas as unknown as CanvasImageSource) ?? null;
    },
  };

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const total = Math.ceil(job.duration * fps);
  try {
    for (let f = 0; f < total; f++) {
      const t = f / fps;
      // Start, advance and retire decoders for the media visible around t.
      const need = activeSources(scene, t, 0.5);
      const keys = new Set(need.map((n) => n.key));
      for (const [k, d] of decoders) if (!keys.has(k)) { d.close(); decoders.delete(k); }
      for (const n of need) {
        const file = job.files[n.mediaId];
        if (!file || file.kind !== 'video') continue;
        let d = decoders.get(n.key);
        if (!d) {
          const [dw, dh] = decodeSize(file.width || W, file.height || H, Math.max(W, H));
          const item = n.key.startsWith('clip:') ? scene.videoTrack.find((c) => `clip:${c.id}` === n.key) : scene.layers.find((l) => `layer:${l.id}` === n.key);
          const lay = item && 'kind' in item && item.kind === 'media' ? item : null;
          const start = lay?.freeze != null ? lay.freeze : item && 'in' in item ? (item as { in: number }).in : n.srcTime;
          const loopSpan = lay?.loop && lay.freeze == null ? Math.max(0.04, lay.out - lay.in) : 0;
          d = new VideoDecoder(file.path, start, fps * speedOf(n.key), dw, dh, file.inputArgs ?? [], loopSpan);
          decoders.set(n.key, d);
        }
        await d.advanceTo(n.srcTime);
      }
      drawFrame(canvas as unknown as ReturnType<CompositorEnv['createCanvas']>, scene, t, W, H, env);
      yield Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
    }
  } finally {
    for (const d of decoders.values()) d.close();
  }
}

if (process.argv[1]?.endsWith('compose.ts')) {
  const job: ComposeJob = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
  const total = Math.ceil(job.duration * job.fps);
  let i = 0;
  for await (const buf of composeFrames(job)) {
    if (!process.stdout.write(buf)) await new Promise((r) => process.stdout.once('drain', r));
    if (++i % 15 === 0 || i === total) process.stderr.write(`PROGRESS ${i}/${total}\n`);
  }
}

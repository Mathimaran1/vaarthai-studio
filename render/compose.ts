// Node compositor for the storytelling export:
//   node render/compose.ts job.json  > raw RGBA frames on stdout
// Each video item is decoded by its own FFmpeg process (at export fps × speed),
// read with backpressure, and drawn by the shared compositor — the same code
// the browser preview uses. The CLI renders frame chunks in parallel workers
// (render/parallel.ts) and writes them in order.

import { createCanvas, ImageData, loadImage } from '@napi-rs/canvas';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { isMainThread } from 'node:worker_threads';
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

/** Frame range [from, to) and optional timing counters (ms) for render/bench.ts. */
export type RangeOpts = { from?: number; to?: number; stats?: Record<string, number> };

export const frameCount = (job: { duration: number; fps: number }) => Math.ceil(job.duration * job.fps);

type AnyCanvas = ReturnType<typeof createCanvas>;

class VideoDecoder {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private out: Readable | null = null;
  private frameBytes: number;
  private index = -1;
  /** Highest frame index asked for so far (frames are read lazily up to it). */
  private want = -1;
  private ended = false;
  // Looping sources: FFmpeg keeps producing frames (-stream_loop -1); we unwrap the timeline's wrapped source time.
  private loopSpan = 0;
  private wraps = 0;
  private lastSrc = -1;
  /** Last frame read (RGBA, w×h) and its index: what this source shows now. */
  frame: Buffer | null = null;
  get version() { return this.index; }
  static count = 0;
  readonly id = ++VideoDecoder.count;

  private path: string;
  private inputArgs: string[];
  readonly start: number;
  readonly rate: number;
  readonly w: number;
  readonly h: number;

  constructor(path: string, start: number, rate: number, w: number, h: number, inputArgs: string[] = [], loopSpan = 0) {
    this.path = path;
    this.start = start;
    this.rate = rate;
    this.w = w;
    this.h = h;
    this.inputArgs = inputArgs;
    this.frameBytes = w * h * 4;
    this.loopSpan = loopSpan;
  }

  private spawn() {
    const p = spawn('ffmpeg', ['-v', 'error', ...(this.loopSpan > 0 ? ['-stream_loop', '-1'] : []), ...this.inputArgs, '-ss', this.start.toFixed(3), '-i', this.path, '-an',
      '-vf', `fps=${this.rate.toFixed(4)},scale=${this.w}:${this.h}:flags=bicubic`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
    this.proc = p;
    this.out = p.stdout;
    this.out.on('end', () => { this.ended = true; });
    // Keep a 'readable' listener for the decoder's whole life: when FFmpeg exits, Node calls resume() on its
    // stdout, and without one the stream starts flowing and drops the frames not read yet (the last frames of
    // a clip went missing whenever the reader was slower than the decoder, e.g. a busy parallel export).
    this.out.on('readable', () => undefined);
    p.stderr.on('data', () => undefined);
  }

  private readFrame(): Promise<Buffer | null> {
    const out = this.out!;
    return new Promise((resolve) => {
      const tryRead = () => {
        const b = out.read(this.frameBytes) as Buffer | null;
        if (b) return resolve(b);
        if (this.ended || out.readableEnded) return resolve(null);
        const onR = () => { cleanup(); tryRead(); };
        const onE = () => { cleanup(); resolve(out.read(this.frameBytes) as Buffer | null); };
        const cleanup = () => { out.off('readable', onR); out.off('end', onE); };
        out.once('readable', onR);
        out.once('end', onE);
      };
      tryRead();
    });
  }

  /** Record the source time wanted on this frame (unwraps loops). Cheap: no decoding. */
  track(srcIn: number): void {
    let src = srcIn;
    if (this.loopSpan > 0) {
      if (this.lastSrc >= 0 && srcIn < this.lastSrc - this.loopSpan / 2) this.wraps++;
      this.lastSrc = srcIn;
      src = srcIn + this.wraps * this.loopSpan;
    }
    this.want = Math.max(this.want, Math.floor((src - this.start) * this.rate + 1e-6), 0);
  }

  /**
   * Make `frame` the frame for source time `src` (holds the last frame at the end).
   * Reading frames up to the highest index wanted so far gives the same picture whether the
   * decoder was advanced every frame or only tracked (a worker starting mid-way).
   */
  async advanceTo(src: number): Promise<void> {
    this.track(src);
    if (this.index >= this.want) return;
    if (!this.proc) this.spawn();
    let last: Buffer | null = null;
    while (this.index < this.want) {
      const b = await this.readFrame();
      if (!b) break;
      this.index++;
      last = b;
    }
    if (last) this.frame = last;
  }

  close() {
    if (this.proc && this.proc.exitCode === null) this.proc.kill('SIGKILL');
  }
}

/** Decode size: keep aspect, longest side ≤ max(export W,H), even numbers. */
function decodeSize(w: number, h: number, maxSide: number): [number, number] {
  const s = Math.min(1, maxSide / Math.max(w, h));
  const even = (v: number) => Math.max(2, Math.round((v * s) / 2) * 2);
  return [even(w), even(h)];
}

const now = () => performance.now();

/** What one video source shows on a frame: decoder instance + frame index + pixels (null = nothing decoded yet). */
export type SourceFrame = { key: string; inst: number; ver: number; w: number; h: number; buf: Uint8Array | null };

/**
 * Decodes the video sources frame by frame (one FFmpeg per item, sequential reads), exactly as the
 * serial renderer always did. The parallel renderer runs this once in the main thread and hands the
 * pixels to the drawing workers, so every worker sees the same frames.
 */
export class SourceFeed {
  private decoders = new Map<string, VideoDecoder>();
  private next: number;
  private job: ComposeJob;
  constructor(job: ComposeJob, from = 0) {
    this.job = job;
    // Starting mid-way: replay the decoder bookkeeping of the earlier frames (which decoders exist,
    // loop wraps, frame wanted) without decoding, so reads continue exactly as in a full run.
    for (let f = 0; f < from; f++) for (const [, d, src] of this.manage(f / job.fps)) d.track(src);
    this.next = from;
  }

  /** Start / retire decoders for the media around t; returns the ones to advance. */
  private manage(t: number) {
    const { scene, width: W, height: H, fps } = this.job;
    const need = activeSources(scene, t, 0.5);
    const keys = new Set(need.map((n) => n.key));
    for (const [k, d] of this.decoders) if (!keys.has(k)) { d.close(); this.decoders.delete(k); }
    const out: [string, VideoDecoder, number][] = [];
    for (const n of need) {
      const file = this.job.files[n.mediaId];
      if (!file || file.kind !== 'video') continue;
      let d = this.decoders.get(n.key);
      if (!d) {
        const [dw, dh] = decodeSize(file.width || W, file.height || H, Math.max(W, H));
        const item = n.key.startsWith('clip:') ? scene.videoTrack.find((c) => `clip:${c.id}` === n.key) : scene.layers.find((l) => `layer:${l.id}` === n.key);
        const lay = item && 'kind' in item && item.kind === 'media' ? item : null;
        const start = lay?.freeze != null ? lay.freeze : item && 'in' in item ? (item as { in: number }).in : n.srcTime;
        const loopSpan = lay?.loop && lay.freeze == null ? Math.max(0.04, lay.out - lay.in) : 0;
        const speed = n.key.startsWith('clip:') ? (item as { speed?: number } | undefined)?.speed || 1 : lay?.speed || 1;
        d = new VideoDecoder(file.path, start, fps * speed, dw, dh, file.inputArgs ?? [], loopSpan);
        this.decoders.set(n.key, d);
      }
      out.push([n.key, d, n.srcTime]);
    }
    return out;
  }

  /** Sources for the next frame (call once per frame, in order). */
  async advance(): Promise<SourceFrame[]> {
    const t = this.next++ / this.job.fps;
    const out: SourceFrame[] = [];
    for (const [key, d, src] of this.manage(t)) {
      await d.advanceTo(src);
      out.push({ key, inst: d.id, ver: d.version, w: d.w, h: d.h, buf: d.frame });
    }
    return out;
  }

  close() {
    for (const d of this.decoders.values()) d.close();
  }
}

/** Draws compose frames from given source pixels (main thread or a worker). */
export class ComposeDrawer {
  private canvas: AnyCanvas;
  private ctx: ReturnType<AnyCanvas['getContext']>;
  private env: CompositorEnv;
  private sources = new Map<string, { inst: number; ver: number; canvas: AnyCanvas }>();
  private images = new Map<string, Awaited<ReturnType<typeof loadImage>>>();

  private job: ComposeJob;
  private stats?: Record<string, number>;

  private constructor(job: ComposeJob, stats?: Record<string, number>) {
    this.job = job;
    this.stats = stats;
    registerFonts();
    this.canvas = createCanvas(job.width, job.height);
    this.ctx = this.canvas.getContext('2d');
    this.env = {
      createCanvas: (w, h) => createCanvas(w, h) as unknown as ReturnType<CompositorEnv['createCanvas']>,
      frame: (key, mediaId) => {
        const img = this.images.get(mediaId);
        if (img) return img as unknown as CanvasImageSource;
        return (this.sources.get(key)?.canvas as unknown as CanvasImageSource) ?? null;
      },
    };
  }

  static async create(job: ComposeJob, stats?: Record<string, number>) {
    const d = new ComposeDrawer(job, stats);
    for (const [id, f] of Object.entries(job.files)) if (f.kind === 'image') d.images.set(id, await loadImage(f.path));
    return d;
  }

  private add(k: string, t0: number) {
    if (this.stats) this.stats[k] = (this.stats[k] ?? 0) + now() - t0;
  }

  /** Same source state as the given one? (then the caller may skip sending pixels) */
  has(s: SourceFrame) {
    const c = this.sources.get(s.key);
    return !!c && c.inst === s.inst && c.ver === s.ver;
  }

  /** Frame f as raw RGBA. `srcs` with buf undefined/omitted reuse the pixels already held for that source. */
  draw(f: number, srcs: SourceFrame[]): Buffer {
    const { width: W, height: H, fps, scene } = this.job;
    let t0 = now();
    const keys = new Set(srcs.map((s) => s.key));
    for (const k of this.sources.keys()) if (!keys.has(k)) this.sources.delete(k);
    for (const s of srcs) {
      let c = this.sources.get(s.key);
      if (!c || c.inst !== s.inst) {
        c = { inst: s.inst, ver: -1, canvas: createCanvas(s.w, s.h) };
        this.sources.set(s.key, c);
      }
      if (c.ver !== s.ver && s.buf) {
        const b = s.buf;
        c.canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(b.buffer, b.byteOffset, b.length), s.w, s.h), 0, 0);
        c.ver = s.ver;
      }
    }
    this.add('upload video frames', t0);
    t0 = now();
    this.ctx.clearRect(0, 0, W, H); // frames are drawn out of order in workers: never keep the previous one
    drawFrame(this.canvas as unknown as ReturnType<CompositorEnv['createCanvas']>, scene, f / fps, W, H, this.env);
    this.add('draw', t0);
    t0 = now();
    const buf = Buffer.from(this.ctx.getImageData(0, 0, W, H).data.buffer);
    this.add('readback', t0);
    return buf;
  }
}

/** Serial renderer: frames [from, to) as raw RGBA buffers. */
export async function* composeFrames(job: ComposeJob, opts: RangeOpts = {}): AsyncGenerator<Buffer> {
  const total = frameCount(job);
  const from = Math.max(0, opts.from ?? 0);
  const to = Math.min(total, opts.to ?? total);
  const st = opts.stats;
  const drawer = await ComposeDrawer.create(job, st);
  const feed = new SourceFeed(job, from);
  try {
    for (let f = from; f < to; f++) {
      const t0 = now();
      const srcs = await feed.advance();
      if (st) st.decode = (st.decode ?? 0) + now() - t0;
      yield drawer.draw(f, srcs);
    }
  } finally {
    feed.close();
  }
}

if (isMainThread && process.argv[1]?.endsWith('compose.ts')) {
  // No top-level await: parallel.ts imports this module, so awaiting it here would deadlock the module graph
  // (Node exits with "unsettled top-level await" and no frames).
  void import('./parallel.ts').then(({ runCli }) => runCli('compose', process.argv[2])).catch((e) => {
    process.stderr.write(`${(e as Error)?.stack ?? e}\n`);
    process.exit(1);
  });
}

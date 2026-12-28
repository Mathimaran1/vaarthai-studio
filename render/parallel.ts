// Parallel frame rendering for the export CLIs (render/overlay.ts, render/compose.ts).
//
// The main thread hands frames out in order to K worker threads (each holds its own canvases and
// fonts) and writes the finished frames to stdout strictly in frame order. At most 2 frames per
// worker are in flight, so memory stays bounded. For compose jobs the main thread also runs the
// video decoders (one sequential FFmpeg read per item, the same as the serial path) and sends each
// worker the decoded pixels it does not hold yet, so every frame is drawn from identical inputs.
// Every frame depends only on its time + those inputs, hence the output is byte-identical to the
// serial renderer. If a worker dies, the main thread draws its frames itself.

import { cpus, freemem } from 'node:os';
import { readFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ComposeDrawer, SourceFeed, frameCount, type ComposeJob, type SourceFrame } from './compose.ts';
import { OverlayRenderer, needsMask, overlayFrames, type OverlayJob } from './overlayCore.ts';

export type Kind = 'compose' | 'overlay';
const GB = 1024 ** 3;

/** Worker threads to use: VAARTHAI_RENDER_WORKERS, else min(cores-1, 6), fewer when memory is low. */
export function workerCount(): number {
  const env = Number(process.env.VAARTHAI_RENDER_WORKERS);
  if (Number.isFinite(env) && env >= 1) return Math.floor(env);
  let k = Math.max(1, Math.min(cpus().length - 1, 6));
  const free = freemem();
  if (free < 1.5 * GB) k = Math.min(k, 2);
  else k = Math.min(k, Math.max(2, Math.floor(free / (0.6 * GB)))); // ≈ 0.6 GB per 1080p worker + its frames in flight
  return k;
}

type Opts = { from?: number; to?: number; workers?: number };
type Pending = { f: number; srcs: SourceFrame[] | null };
type Reply = { f: number; buf?: ArrayBuffer; same?: boolean; blank?: boolean; error?: string };

/** Frames [from, to) of the job in `jobFile`, passed to `write` in order. */
export async function renderOrdered(kind: Kind, jobFile: string, opts: Opts, write: (buf: Buffer) => unknown) {
  const job = JSON.parse(readFileSync(jobFile, 'utf8')) as ComposeJob | OverlayJob;
  const total = frameCount(job);
  const from = Math.max(0, opts.from ?? 0);
  const to = Math.min(total, opts.to ?? total);
  const k = Math.max(1, Math.min(opts.workers ?? workerCount(), Math.ceil((to - from) / 8)));
  if (k <= 1) return serial(kind, job, from, to, write);

  const feed = kind === 'compose' ? new SourceFeed(job as ComposeJob, from) : null;
  type Slot = { w: Worker; alive: boolean; pending: Map<number, Pending>; held: Map<string, string>; last: Buffer | null };
  const slots: Slot[] = [];
  const done = new Map<number, Buffer>();
  let wake: (() => void) | null = null;
  const poke = () => { const w = wake; wake = null; w?.(); };

  // Main-thread drawer for frames of a worker that died (created on first need).
  let fallback: { draw: (p: Pending) => Buffer } | null = null;
  const fallbackDraw = async (p: Pending) => {
    if (!fallback) {
      if (kind === 'compose') {
        const d = await ComposeDrawer.create(job as ComposeJob);
        fallback = { draw: (q) => d.draw(q.f, q.srcs!) };
      } else {
        const r = new OverlayRenderer(job as OverlayJob);
        fallback = { draw: (q) => r.frame(q.f) };
      }
    }
    done.set(p.f, fallback.draw(p));
  };
  const blank = Buffer.alloc(kind === 'overlay' ? job.width * job.height * 4 * (needsMask(job as OverlayJob) ? 2 : 1) : 0);

  const orphaned: Pending[] = [];
  const kill = (s: Slot) => {
    if (!s.alive) return;
    s.alive = false;
    orphaned.push(...s.pending.values());
    s.pending.clear();
    void s.w.terminate();
    poke();
  };

  for (let i = 0; i < k; i++) {
    const w = new Worker(new URL(import.meta.url), { workerData: { vaarthaiRender: { kind, jobFile } } });
    const s: Slot = { w, alive: true, pending: new Map(), held: new Map(), last: null };
    w.on('message', (m: Reply) => {
      if (!s.alive) return;
      if (m.error) { process.stderr.write(`render worker ${i} failed: ${m.error}\n`); kill(s); return; }
      if (!s.pending.delete(m.f)) return;
      if (m.blank) done.set(m.f, blank);
      else if (m.same) done.set(m.f, s.last!);
      else { s.last = Buffer.from(m.buf!); done.set(m.f, s.last); }
      poke();
    });
    w.on('error', (e) => { process.stderr.write(`render worker ${i} crashed: ${e?.message ?? e}\n`); kill(s); });
    w.on('exit', () => kill(s));
    slots.push(s);
  }

  let next = from;
  let out = from;
  try {
    while (out < to) {
      // Hand out frames: ≤ 2 per worker, ≤ 2K not yet written.
      while (next < to && next - out < 2 * k) {
        const live = slots.filter((s) => s.alive && s.pending.size < 2);
        if (!live.length && slots.some((s) => s.alive)) break;
        const p: Pending = { f: next++, srcs: feed ? await feed.advance() : null };
        // Pick the worker after decoding: one may have died meanwhile.
        const ok = slots.filter((x) => x.alive && x.pending.size < 2);
        if (!ok.length) { await fallbackDraw(p); continue; } // no worker free / left: draw it in this thread
        const s = ok.reduce((a, b) => (b.pending.size < a.pending.size ? b : a));
        s.pending.set(p.f, p);
        let msg: { f: number; srcs?: SourceFrame[] } = { f: p.f };
        const transfer: ArrayBuffer[] = [];
        if (p.srcs) {
          msg = {
            f: p.f, srcs: p.srcs.map((x) => {
              const have = s.held.get(x.key) === `${x.inst}:${x.ver}`;
              if (have || !x.buf) return { ...x, buf: null };
              const copy = new Uint8Array(x.buf); // own buffer, moved to the worker
              transfer.push(copy.buffer);
              return { ...x, buf: copy };
            }),
          };
          s.held = new Map(p.srcs.map((x) => [x.key, `${x.inst}:${x.ver}`]));
        }
        s.w.postMessage(msg, transfer);
      }
      while (orphaned.length) await fallbackDraw(orphaned.shift()!);
      const buf = done.get(out);
      if (buf) {
        done.delete(out);
        await write(buf);
        out++;
        continue;
      }
      await new Promise<void>((r) => { wake = r; });
    }
  } finally {
    feed?.close();
    for (const s of slots) { s.alive = false; void s.w.terminate(); }
  }
}

async function serial(kind: Kind, job: ComposeJob | OverlayJob, from: number, to: number, write: (buf: Buffer) => unknown) {
  if (kind === 'overlay') {
    for (const buf of overlayFrames(job as OverlayJob, { from, to })) await write(buf);
    return;
  }
  const { composeFrames } = await import('./compose.ts');
  for await (const buf of composeFrames(job as ComposeJob, { from, to })) await write(buf);
}

/** CLI body: frames to stdout (raw RGBA, in order), "PROGRESS done/total" on stderr. */
export async function runCli(kind: Kind, jobFile: string) {
  process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
  const job = JSON.parse(readFileSync(jobFile, 'utf8')) as { duration: number; fps: number };
  const total = frameCount(job);
  let i = 0;
  await renderOrdered(kind, jobFile, {}, async (buf) => {
    if (!process.stdout.write(buf)) await new Promise((r) => process.stdout.once('drain', r));
    if (++i % 15 === 0 || i === total) process.stderr.write(`PROGRESS ${i}/${total}\n`);
  });
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Worker thread
// ---------------------------------------------------------------------------

if (!isMainThread && workerData?.vaarthaiRender) {
  const { kind, jobFile } = workerData.vaarthaiRender as { kind: Kind; jobFile: string };
  const job = JSON.parse(readFileSync(jobFile, 'utf8'));
  const port = parentPort!;
  const ready = kind === 'compose' ? ComposeDrawer.create(job as ComposeJob) : Promise.resolve(new OverlayRenderer(job as OverlayJob));
  let chain: Promise<unknown> = Promise.resolve();
  port.on('message', (m: { f: number; srcs?: SourceFrame[] }) => {
    chain = chain.then(async () => {
      try {
        if ([String(m.f), '*'].includes(process.env.VAARTHAI_TEST_CRASH_FRAME ?? '')) process.exit(3); // test hook: a worker dies mid-export
        const r = await ready;
        let buf: Buffer;
        if (r instanceof OverlayRenderer) {
          buf = r.frame(m.f);
          if (r.wasBlank) return port.postMessage({ f: m.f, blank: true });
          if (r.reused) return port.postMessage({ f: m.f, same: true });
        } else buf = r.draw(m.f, m.srcs ?? []);
        // canvas pixels live in native memory (not transferable): copy once into a movable buffer
        const own = new Uint8Array(buf.length);
        own.set(buf);
        port.postMessage({ f: m.f, buf: own.buffer }, [own.buffer]);
      } catch (e) {
        port.postMessage({ f: m.f, error: (e as Error)?.stack ?? String(e) });
      }
    });
  });
}

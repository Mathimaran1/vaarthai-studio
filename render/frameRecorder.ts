// Records the 2D-canvas calls of one frame instead of drawing them, so the renderer can tell
// whether a frame draws exactly what the previous one drew (then the previous pixels are reused)
// and otherwise replay the calls on the real context. Replaying the same calls in the same order
// gives the same pixels as drawing directly.
//
// State calls (save/restore/transform/font/...) and measureText run on a small "shadow" context so
// layout code gets real measurements; raster calls (fill, fillText, ...) are only recorded.

type Ctx = CanvasRenderingContext2D;
type Op = unknown[];

const RASTER = new Set(['fill', 'stroke', 'fillText', 'strokeText', 'fillRect', 'strokeRect', 'clearRect', 'drawImage', 'putImageData']);
const MAKERS = new Set(['createLinearGradient', 'createRadialGradient', 'createConicGradient']);

class GradToken {
  readonly id: number;
  readonly real: CanvasGradient;
  private rec: FrameRecorder;
  constructor(id: number, real: CanvasGradient, rec: FrameRecorder) {
    this.id = id;
    this.real = real;
    this.rec = rec;
  }
  addColorStop(o: number, c: string) {
    this.rec.ops.push(['stop', this.id, o, c]);
    this.real.addColorStop(o, c);
  }
}

export class FrameRecorder {
  ops: Op[] = [];
  /** Set when a call used something that cannot be recorded (images, paths, ...): draw directly. */
  unsafe = false;
  private grads = 0;
  private depth = 0;
  readonly ctx: Ctx;

  constructor(shadow: Ctx) {
    const enc = (v: unknown) => {
      if (v instanceof GradToken) return { g: v.id };
      if (v !== null && typeof v === 'object') this.unsafe = true;
      return v;
    };
    const dec = (v: unknown) => (v instanceof GradToken ? v.real : v);
    this.ctx = new Proxy(shadow as object, {
      get: (target, k) => {
        const v = (target as Record<string | symbol, unknown>)[k];
        if (typeof v !== 'function') return v;
        const name = k as string;
        return (...args: unknown[]) => {
          this.ops.push([name, ...args.map(enc)]);
          if (name === 'save') this.depth++;
          if (name === 'restore') this.depth--;
          if (RASTER.has(name)) return undefined;
          const r = (v as (...a: unknown[]) => unknown).apply(target, args.map(dec));
          if (MAKERS.has(name)) return new GradToken(this.grads++, r as CanvasGradient, this);
          if (name === 'measureText' || name === 'getTransform' || name === 'getLineDash') return r;
          if (r !== undefined) this.unsafe = true; // a query we do not model (isPointInPath, getImageData, ...)
          return r;
        };
      },
      set: (target, k, v) => {
        this.ops.push(['=', k, enc(v)]);
        (target as Record<string | symbol, unknown>)[k] = dec(v);
        return true;
      },
    }) as Ctx;
  }

  /** Start a new frame. */
  reset() {
    this.ops = [];
    this.unsafe = false;
    this.grads = 0;
    this.depth = 0;
  }

  /** Same calls as the previous frame's signature? (also false when unsafe / unbalanced) */
  signature(): string | null {
    if (this.unsafe || this.depth !== 0) return null;
    return JSON.stringify(this.ops);
  }

  /** Run the recorded calls on the real context. */
  replay(ctx: Ctx) {
    const grads: CanvasGradient[] = [];
    const real = (v: unknown) => (v !== null && typeof v === 'object' && 'g' in (v as object) ? grads[(v as { g: number }).g] : v);
    const c = ctx as unknown as Record<string, unknown>;
    for (const op of this.ops) {
      const name = op[0] as string;
      if (name === '=') c[op[1] as string] = real(op[2]);
      else if (name === 'stop') grads[op[1] as number].addColorStop(op[2] as number, op[3] as string);
      else {
        const r = (c[name] as (...a: unknown[]) => unknown).apply(ctx, op.slice(1).map(real));
        if (MAKERS.has(name)) grads.push(r as CanvasGradient);
      }
    }
  }
}

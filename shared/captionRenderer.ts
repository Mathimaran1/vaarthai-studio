// Premium caption renderer — Canvas 2D only, so the SAME code draws the
// browser preview (HTMLCanvasElement) and the export (Node + @napi-rs/canvas).
//
// Only deterministic inputs are used (no DOM, no Date): given the same
// captions, time and frame size it produces the same pixels everywhere.

import { TAMIL_FAMILY, familyFor, type Fill, type Preset } from './premiumPresets.ts';
import { drawStack, stackBounds, type CaptionLine, type LineIn, type LineTiming } from './stack.ts';

export type RenderWord = { text: string; start: number; end: number; emphasis?: boolean };
export type RenderCaption = {
  id: string;
  text: string;
  start: number;
  end: number;
  x: number; // 0–1 centre
  y: number;
  maxWidth: number; // 0–1 of frame width
  align?: 'left' | 'center' | 'right'; // lines align inside the maxWidth area (default centre)
  words?: RenderWord[];
  preset: Preset;
  /** Stacked caption: each line drawn with its own font and position (shared/stack.ts); the preset is ignored. */
  lines?: CaptionLine[];
  lineTiming?: LineTiming;
  lineIn?: LineIn;
  numberPop?: CaptionLine;
};
const isStack = (c: RenderCaption): c is RenderCaption & { lines: CaptionLine[] } => !!c.lines?.length;

type Ctx = CanvasRenderingContext2D;

export type LaidWord = {
  index: number; // word index (for timing)
  text: string;
  x: number; // left of the word box (frame px, before rotation)
  baseline: number;
  width: number;
  size: number; // px
  family: string;
  tracking: number; // px
  color?: string; // per-word override (keyword / duo label)
  keyword: boolean;
  label: boolean; // duo top line
};
export type Layout = { words: LaidWord[]; box: { x: number; y: number; w: number; h: number }; size: number; cx: number; cy: number };

export const EXIT_MS = 120;
const LINE_HEIGHT = 1.18;
const ASCENT = 0.74; // fixed fraction of size — identical in every environment
const DESCENT = 0.24;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
/** Spring-like pop: 0.8 → overshoot → 1.0 */
function springScale(p: number, overshoot: number): number {
  if (p >= 1) return 1;
  const c1 = overshoot;
  const c3 = c1 + 1;
  const q = p - 1;
  const back = 1 + c3 * q * q * q + c1 * q * q;
  return 0.8 + 0.2 * back;
}

function fontString(size: number, family: string): string {
  return `${size.toFixed(3)}px "${family}", "${TAMIL_FAMILY}"`;
}

function caseOf(t: string, p: Preset) {
  return p.case === 'upper' ? t.toUpperCase() : t;
}

/** Word list with timings; evenly spread when the caption has none. */
export function timedWords(c: RenderCaption): RenderWord[] {
  const toks = c.text.split(/\s+/).filter(Boolean);
  // Word timings outside the caption's own time range are stale (caption re-timed): ignore them, so a highlight pill
  // can never sit on a word outside its caption or stick on the wrong word.
  const inRange = (w: RenderWord) => w.start >= c.start - 0.05 && w.start <= c.end + 0.05;
  if (c.words && c.words.length === toks.length && c.words.every(inRange)) return c.words.map((w, i) => ({ ...w, text: toks[i] }));
  const span = Math.max(0.01, c.end - c.start);
  return toks.map((t, i) => ({ text: t, start: c.start + (span * i) / toks.length, end: c.start + (span * (i + 1)) / toks.length, emphasis: c.words?.[i]?.emphasis }));
}

function measure(ctx: Ctx, text: string, size: number, family: string, tracking: number): number {
  ctx.font = fontString(size, family);
  ctx.letterSpacing = `${tracking}px`;
  const w = ctx.measureText(text).width;
  ctx.letterSpacing = '0px';
  return w;
}

// ---------------------------------------------------------------------------
// Layout: balanced wrapping (max 2 lines), never cuts a word, shrinks to fit
// ---------------------------------------------------------------------------

type Tok = { index: number; text: string; size: number; family: string; tracking: number; keyword: boolean; color?: string; label: boolean; w: number };

export function layoutCaption(ctx: Ctx, c: RenderCaption, W: number, H: number): Layout {
  const p = c.preset;
  const size = (p.sizePctOfWidth / 100) * W;
  const maxW = Math.max(0.1, c.maxWidth) * W;
  const words = timedWords(c);
  let kwIndex = -1;
  if (p.keyword) {
    kwIndex = words.findIndex((w) => w.emphasis);
    if (kwIndex < 0 && words.length > 1) {
      // No LLM keyword: emphasise the longest word (deterministic).
      kwIndex = words.reduce((best, w, i) => (w.text.length > words[best].text.length ? i : best), 0);
    }
  }
  const manual = c.text.split('\n').map((l) => l.split(/\s+/).filter(Boolean).length);
  const duo = p.layout === 'duo' && p.duo;
  const labelCount = duo ? (manual.length > 1 ? manual[0] : Math.ceil(words.length * 0.6)) : 0;

  const makeTok = (w: RenderWord, i: number, scale: number): Tok => {
    if (duo && i < labelCount) {
      const d = p.duo!;
      const s = size * d.sizeMul * scale;
      const fam = familyFor(d.font, d.weight, !!d.italic);
      const text = w.text.toUpperCase();
      return { index: i, text, size: s, family: fam, tracking: d.tracking * s, keyword: false, color: d.color, label: true, w: measure(ctx, text, s, fam, d.tracking * s) };
    }
    const kw = i === kwIndex && p.keyword;
    const s = size * (kw ? p.keyword!.sizeMul ?? 1 : 1) * scale;
    const fam = kw ? familyFor(p.keyword!.font ?? p.font, p.keyword!.weight ?? p.weight, p.keyword!.italic ?? !!p.italic) : familyFor(p.font, p.weight, !!p.italic);
    const text = caseOf(w.text, p);
    const tr = p.tracking * s;
    return { index: i, text, size: s, family: fam, tracking: tr, keyword: !!kw, color: kw ? p.keyword!.color : undefined, label: false, w: measure(ctx, text, s, fam, tr) };
  };

  // Gap leaves room for the active word's scale and pill so neighbours never touch.
  const gapEm = 0.28 + 1.5 * Math.max(0, (p.active.scale ?? 1) - 1) + (p.active.pill ? 0.14 : 0);
  const space = (t: Tok) => t.size * (t.label ? 0.28 : gapEm);
  const lineWidth = (ts: Tok[]) => ts.reduce((a, t, i) => a + t.w + (i ? space(t) : 0), 0);

  const build = (scale: number): Tok[][] => {
    const toks = words.map((w, i) => makeTok(w, i, scale));
    if (duo) return [toks.slice(0, labelCount), toks.slice(labelCount)].filter((l) => l.length);
    if (manual.length > 1) {
      const out: Tok[][] = [];
      let k = 0;
      for (const n of manual) {
        out.push(toks.slice(k, k + n));
        k += n;
      }
      return out.filter((l) => l.length);
    }
    if (lineWidth(toks) <= maxW || toks.length < 2) return [toks];
    // Balanced two-line split: minimise the wider line.
    let best = 1;
    let bestW = Infinity;
    for (let k = 1; k < toks.length; k++) {
      const m = Math.max(lineWidth(toks.slice(0, k)), lineWidth(toks.slice(k)));
      if (m < bestW) {
        bestW = m;
        best = k;
      }
    }
    return [toks.slice(0, best), toks.slice(best)];
  };

  let lines = build(1);
  const widest = Math.max(...lines.map(lineWidth));
  if (widest > maxW) lines = build(maxW / widest); // shrink to fit; never cut a word

  const lineSizes = lines.map((l) => Math.max(...l.map((t) => t.size)));
  const heights = lineSizes.map((s) => s * LINE_HEIGHT);
  const totalH = heights.reduce((a, b) => a + b, 0);
  const cx = c.x * W;
  const cy = c.y * H;
  let top = cy - totalH / 2;
  const laid: LaidWord[] = [];
  // Lines align inside the caption's width area: left edge / centre / right edge. Cards and glow follow the lines (bounding box).
  const align = c.align ?? 'center';
  const areaL = cx - maxW / 2;
  const areaR = cx + maxW / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  lines.forEach((line, li) => {
    const lw = lineWidth(line);
    const baseline = top + (heights[li] - lineSizes[li] * LINE_HEIGHT) / 2 + lineSizes[li] * (ASCENT + (LINE_HEIGHT - ASCENT - DESCENT) / 2);
    let x = align === 'left' ? areaL : align === 'right' ? areaR - lw : cx - lw / 2;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + lw);
    for (const t of line) {
      laid.push({ index: t.index, text: t.text, x, baseline, width: t.w, size: t.size, family: t.family, tracking: t.tracking, color: t.color, keyword: t.keyword, label: t.label });
      x += t.w + space(t);
    }
    top += heights[li];
  });
  return { words: laid, box: { x: minX, y: cy - totalH / 2, w: maxX - minX, h: totalH }, size, cx, cy };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function fillStyleFor(ctx: Ctx, fill: Fill, w: LaidWord): string | CanvasGradient {
  if (fill.type === 'solid') return fill.color;
  const g = ctx.createLinearGradient(0, w.baseline - w.size * ASCENT, 0, w.baseline + w.size * 0.05);
  for (const [o, col] of fill.stops) g.addColorStop(o, col);
  return g;
}

export type DrawOptions = {
  /** Draw the (blurred) video inside `rect` — used for the frosted glass card in the preview. */
  backdrop?: (ctx: Ctx, rect: { x: number; y: number; w: number; h: number; r: number }) => void;
  /** Stacked captions: show every line fully (paused preview while editing). Export / playback: unset. */
  allLines?: boolean;
};

/** Rounded box around a caption (glass card); null if the preset has none. */
export function boxRect(c: RenderCaption, L: Layout) {
  const b = c.preset.box;
  if (!b) return null;
  const s = L.size;
  return { x: L.box.x - b.padEm[0] * s, y: L.box.y - b.padEm[1] * s, w: L.box.w + 2 * b.padEm[0] * s, h: L.box.h + 2 * b.padEm[1] * s, r: b.radiusEm * s };
}

/** Is the caption visible at time t (including its exit fade)? */
export const isVisible = (c: RenderCaption, t: number) => t >= c.start && t < c.end;

export function drawCaption(ctx: Ctx, c: RenderCaption, t: number, W: number, H: number, opts: DrawOptions = {}): void {
  if (!isVisible(c, t)) return;
  if (isStack(c)) return drawStack(ctx, c, t, W, H, { allLines: opts.allLines });
  const p = c.preset;
  const L = layoutCaption(ctx, c, W, H);
  const words = timedWords(c);
  let activeIdx = -1;
  for (let i = 0; i < words.length; i++) if (words[i].start <= t) activeIdx = i;
  const exitAlpha = clamp((c.end - t) / (EXIT_MS / 1000));

  ctx.save();
  if (p.rotateDeg) {
    ctx.translate(L.cx, L.cy);
    ctx.rotate((p.rotateDeg * Math.PI) / 180);
    ctx.translate(-L.cx, -L.cy);
  }
  ctx.globalAlpha = exitAlpha;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';

  // Card (glass) behind the text.
  const br = boxRect(c, L);
  if (br && p.box) {
    const boxIn = clamp((t - c.start) / 0.18);
    ctx.save();
    ctx.globalAlpha = exitAlpha * easeOut(boxIn);
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, br.w, br.h, br.r);
    if (p.box.frost && opts.backdrop) {
      ctx.save();
      ctx.clip();
      opts.backdrop(ctx, br);
      ctx.restore();
    }
    ctx.fillStyle = p.box.color;
    ctx.fill();
    if (p.box.borderColor) {
      ctx.lineWidth = Math.max(1, W / 1080);
      ctx.strokeStyle = p.box.borderColor;
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const w of L.words) {
    const tw = words[w.index];
    const appear = c.start + (w.index * p.entrance.staggerMs) / 1000;
    const prog = p.entrance.type === 'none' || p.entrance.durationMs <= 0 ? 1 : clamp((t - appear) / (p.entrance.durationMs / 1000));
    let scale = 1;
    let alpha = 1;
    let dy = 0;
    if (p.entrance.type === 'spring-pop') {
      scale = springScale(prog, p.entrance.overshoot);
      alpha = clamp(prog * 2.5);
    } else if (p.entrance.type === 'fade-up') {
      alpha = easeOut(prog);
      dy = (1 - easeOut(prog)) * 0.35 * w.size;
    } else if (p.entrance.type === 'blur-in') {
      alpha = clamp(prog * 1.6);
      scale = 1.14 - 0.14 * easeOut(prog);
    }
    const entranceBlur = p.entrance.type === 'blur-in' ? (1 - easeOut(prog)) * 0.22 * w.size : 0;
    const isActive = w.index === activeIdx && !w.label;
    const spoken = t >= tw.start;
    if (!spoken && p.upcomingOpacity != null) alpha *= p.upcomingOpacity;
    if (isActive) {
      const k = easeOut(clamp((t - tw.start) / 0.09));
      scale *= 1 + ((p.active.scale ?? 1) - 1) * k;
      dy -= (p.active.liftEm ?? 0) * w.size * k;
    }
    if (alpha <= 0.001) continue;

    // Scale around the word's own centre so the line never jumps.
    const cxw = w.x + w.width / 2;
    const cyw = w.baseline - w.size * 0.36;
    ctx.save();
    ctx.globalAlpha = exitAlpha * alpha;
    ctx.translate(cxw, cyw + dy);
    ctx.scale(scale, scale);
    ctx.translate(-cxw, -cyw);
    ctx.font = fontString(w.size, w.family);
    ctx.letterSpacing = `${w.tracking}px`;
    if (entranceBlur > 0.3) ctx.filter = `blur(${entranceBlur.toFixed(1)}px)`;

    const pill = isActive ? p.active.pill : undefined;
    if (pill) {
      const px = 0.18 * w.size;
      const py = 0.08 * w.size;
      ctx.beginPath();
      ctx.roundRect(w.x - px, w.baseline - w.size * ASCENT - py, w.width + 2 * px, w.size * (ASCENT + DESCENT) + 2 * py, pill.radiusEm * w.size);
      ctx.fillStyle = pill.color;
      ctx.fill();
    }

    const fill: string | CanvasGradient = pill ? pill.text
      : isActive && p.active.color ? p.active.color
        : w.color ? w.color
          : fillStyleFor(ctx, p.fill, w);

    if (!pill) {
      // Glow layers (behind everything). Duo labels (small top line) don't glow.
      if (p.glow && !w.label) {
        for (const r of p.glow.layers) {
          ctx.shadowColor = p.glow.color;
          ctx.shadowBlur = r * w.size;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = fill;
          ctx.fillText(w.text, w.x, w.baseline);
        }
      }
      // Shadows.
      const fullShadow = p.upcomingShadowFull && !spoken && alpha > 0;
      for (const s of p.shadows ?? []) {
        ctx.shadowColor = s.color;
        ctx.shadowBlur = s.blur * w.size;
        if (fullShadow) {
          // Dimmed text, full-strength shadow: draw the glyph far off-screen so only its shadow lands here, at the caption's own alpha.
          const OFF = 20000;
          ctx.globalAlpha = exitAlpha;
          ctx.shadowOffsetX = s.x * w.size + OFF;
          ctx.shadowOffsetY = s.y * w.size;
          ctx.fillStyle = s.color;
          ctx.fillText(w.text, w.x - OFF, w.baseline);
          ctx.globalAlpha = exitAlpha * alpha;
          continue;
        }
        ctx.shadowOffsetX = s.x * w.size;
        ctx.shadowOffsetY = s.y * w.size;
        ctx.fillStyle = s.blur === 0 ? s.color : fill;
        ctx.fillText(w.text, w.x, w.baseline);
      }
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      // Stroke under the fill.
      const stroke = w.keyword && p.keyword?.stroke ? p.keyword.stroke : p.stroke;
      if (stroke && stroke.widthEm > 0) {
        ctx.lineWidth = stroke.widthEm * w.size * 2;
        ctx.strokeStyle = stroke.color;
        ctx.strokeText(w.text, w.x, w.baseline);
      }
    }
    ctx.fillStyle = fill;
    ctx.fillText(w.text, w.x, w.baseline);
    ctx.letterSpacing = '0px';
    ctx.restore();
  }
  ctx.restore();
}

/** Draw every visible caption at time t. */
export function drawCaptions(ctx: Ctx, captions: RenderCaption[], t: number, W: number, H: number, opts: DrawOptions = {}): void {
  for (const c of captions) drawCaption(ctx, c, t, W, H, opts);
}

/** White rounded boxes where frosted glass should appear (export mask). */
export function drawFrostMask(ctx: Ctx, captions: RenderCaption[], t: number, W: number, H: number): boolean {
  let any = false;
  for (const c of captions) {
    if (!isVisible(c, t) || isStack(c) || !c.preset?.box?.frost) continue;
    const L = layoutCaption(ctx, c, W, H);
    const br = boxRect(c, L)!;
    ctx.save();
    if (c.preset.rotateDeg) {
      ctx.translate(L.cx, L.cy);
      ctx.rotate((c.preset.rotateDeg * Math.PI) / 180);
      ctx.translate(-L.cx, -L.cy);
    }
    ctx.globalAlpha = clamp((c.end - t) / (EXIT_MS / 1000)) * easeOut(clamp((t - c.start) / 0.18));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, br.w, br.h, br.r);
    ctx.fill();
    ctx.restore();
    any = true;
  }
  return any;
}

/** Caption bounds in frame px (for selection handles in the editor). */
export function captionBounds(ctx: Ctx, c: RenderCaption, W: number, H: number) {
  if (isStack(c)) return { ...stackBounds(ctx, c.lines, W, H), r: 0 };
  const L = layoutCaption(ctx, c, W, H);
  return boxRect(c, L) ?? { ...L.box, r: 0 };
}

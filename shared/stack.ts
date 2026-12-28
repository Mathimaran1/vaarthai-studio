// Stacked captions: up to 3 lines per caption, each line its own "layer" with its own
// font, size, colour, shadow and position. Pure Canvas 2D (shared by the browser preview
// and the Node export), deterministic: same input -> same pixels.
//
// Units: size / letterSpacing / stroke / shadow are px on a frame whose SHORT side is
// 1080 px (same as CaptionStyle.size). x, y = centre of the line box (0–1 of the frame),
// width = wrap area (0–1 of frame width); a line that is too long shrinks to fit.

import { FONT_FILES, TAMIL_FAMILY, familyFor } from './premiumPresets.ts';
import { LINE_FADE, inDelay, letterFrame, lineFrame, type LineAnim, type LineFrame } from './lineAnim.ts';
export { LINE_FADE };

export type LineShadow = { blur: number; x: number; y: number; opacity: number; color?: string };
/** Gradient text fill (premium looks). angle in degrees: 90 = top to bottom over the glyph height (default). */
export type LineFill = { type: 'gradient'; stops: [number, string][]; angle?: number };
/** Glow halo: one blurred pass of the fill per layer (blur radii in px, line units). */
export type LineGlow = { color: string; layers: number[] };
export type CaptionLine = {
  text: string;
  fontFamily: string; // family key, e.g. 'Tinos' (see FONT_FILES)
  size: number;
  weight: number;
  italic?: boolean;
  uppercase?: boolean;
  letterSpacing: number;
  color: string;
  stroke?: { width: number; color: string };
  shadow?: LineShadow;
  /** Several shadows (premium looks), drawn instead of `shadow` when set. */
  shadows?: LineShadow[];
  /** Gradient fill; `color` stays the line's main colour (UI, fallback). Marked words keep their own colour. */
  fill?: LineFill;
  glow?: LineGlow;
  /** Degrees, around the line box centre. */
  rotation?: number;
  /** 0–1 (unset = 1). */
  opacity?: number;
  x: number;
  y: number;
  width: number;
  align: 'left' | 'center' | 'right';
  /** Seconds after the caption start. Unset = automatic (0, or the line's first word with "one by one"). */
  appearDelay?: number;
  /** Fixed size: never shrink to fit the width (Story looks split the caption instead). */
  noShrink?: boolean;
  /** Story look role (lead / emphasis / tail), kept so a look can be re-applied. */
  role?: 'lead' | 'emphasis' | 'tail';
  /** Word marks inside this line (word indices of the drawn line): text colour and / or a box behind the words. */
  marks?: WordMark[];
  /** Spoken-word highlight (karaoke): the caption's current word, when it is in this line, gets this box + text colour (color '' = no box). */
  activeBox?: { color: string; text: string };
  /** Own In / Out / Loop animation. Unset In = the caption's lineIn (fallback). */
  anim?: LineAnim;
};
export type WordMark = { from: number; to: number; color?: string; box?: string };
/** Line entrance: fade (default, 0.12 s) or pop (scale from scaleFrom to 100 % + fade). */
export type LineIn = { type: 'fade' | 'pop'; duration: number; scaleFrom?: number };
export type LineTiming = 'together' | 'onebyone';
export type StackCaption = {
  start: number; end: number; lines: CaptionLine[]; lineTiming?: LineTiming; lineIn?: LineIn;
  /** Big number shown with the caption (digits / currency), drawn like a line, appears at the caption start. */
  numberPop?: CaptionLine;
  words?: { start: number; end: number }[];
};

type Ctx = CanvasRenderingContext2D;
export const MAX_LINES = 3;
const ASCENT = 0.74;
const DESCENT = 0.24;
export const BOX_H = 1.08; // line box height in em (tight stack)

/** Families available to stacked lines (every family with at least one bundled file, plus installed system fonts). */
export const stackFamilies = () => [...new Set(Object.keys(FONT_FILES).map((k) => k.replace(/ \d+i?$/, '')))];
/** Weights / italic files bundled for a family. */
export function familyStyles(fam: string): { weight: number; italic: boolean }[] {
  return Object.keys(FONT_FILES).filter((k) => k.replace(/ \d+i?$/, '') === fam)
    .map((k) => { const m = / (\d+)(i?)$/.exec(k)!; return { weight: +m[1], italic: !!m[2] }; });
}

/** Frame size with the short side = 1080 (the units of every line value). */
export function unitFrame(W: number, H: number) {
  const k = 1080 / Math.min(W, H);
  return { W: W * k, H: H * k, k };
}

export type LaidLine = { text: string; family: string; size: number; tracking: number; x: number; baseline: number; box: { x: number; y: number; w: number; h: number } };

/** Line text as drawn (ALL CAPS applied). */
export const lineText = (l: CaptionLine) => (l.uppercase ? l.text.toUpperCase() : l.text).replace(/\s+/g, ' ').trim();

export function layoutLine(ctx: Ctx, l: CaptionLine, W: number, H: number): LaidLine {
  const px = Math.min(W, H) / 1080;
  const family = familyFor(l.fontFamily, l.weight, !!l.italic);
  const text = lineText(l);
  let size = l.size * px;
  let tracking = l.letterSpacing * px;
  const maxW = Math.max(0.05, l.width) * W;
  ctx.font = `${size.toFixed(3)}px "${family}", "${TAMIL_FAMILY}"`;
  ctx.letterSpacing = `${tracking}px`;
  let w = ctx.measureText(text).width;
  if (w > maxW && w > 0 && !l.noShrink) { // shrink to fit, never cut
    const s = maxW / w;
    size *= s; tracking *= s; w = maxW;
  }
  ctx.letterSpacing = '0px';
  const h = size * BOX_H;
  const cx = l.x * W;
  const cy = l.y * H;
  const x = l.align === 'left' ? cx - maxW / 2 : l.align === 'right' ? cx + maxW / 2 - w : cx - w / 2;
  const top = cy - h / 2;
  const baseline = top + (h - size * (ASCENT + DESCENT)) / 2 + size * ASCENT;
  return { text, family, size, tracking, x, baseline, box: { x, y: top, w, h } };
}

/** Shortest time every one-by-one line stays on screen before the caption ends. */
export const minLineShow = (c: StackCaption) =>
  Math.min(0.4, Math.max(0.01, c.end - c.start) / (2 * Math.max(1, c.lines.length)));

/** Automatic one-by-one delays: first word start of each line, else equal parts; clamped and in order. */
function autoDelays(c: StackCaption): number[] {
  const n = c.lines.length;
  const dur = Math.max(0.01, c.end - c.start);
  const counts = c.lines.map((x) => x.text.split(/\s+/).filter(Boolean).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const ws = c.words;
  const firsts = counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0));
  // Words are usable when they match the text, sit inside the caption, and none is a zero-length word stuck at the end.
  const ok = !!ws && ws.length === total && total > 0
    && firsts.every((f, i) => counts[i] === 0 || (ws[f].start >= c.start - 0.05 && ws[f].start < c.end - 0.01))
    && !ws.some((w) => w.end - w.start <= 0.001 && w.start >= c.end - 0.01);
  const raw = c.lines.map((_, i) => (i === 0 ? 0
    : ok && counts[i] > 0 ? Math.max(0, ws![firsts[i]].start - c.start)
    : (dur * i) / n)); // no usable word timings: equal parts of the caption
  const latest = dur - minLineShow(c);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i === 0 ? 0 : Math.max(out[i - 1], Math.min(raw[i], latest)));
  return out;
}

/** Seconds after the caption start when line i appears. */
export function lineDelay(c: StackCaption, i: number): number {
  const l = c.lines[i];
  if (l.appearDelay != null) return Math.max(0, l.appearDelay);
  if (c.lineTiming !== 'onebyone' || i === 0) return 0;
  return autoDelays(c)[i];
}

/** Seconds after the caption start when line i starts its entrance: appear time + its In delay (kept on screen at least minLineShow). */
export function lineAppear(c: StackCaption, i: number): number {
  const base = lineDelay(c, i);
  const extra = inDelay(c.lines[i]?.anim);
  if (!extra) return base;
  return Math.max(base, Math.min(base + extra, Math.max(0, c.end - c.start) - minLineShow(c)));
}

function rgba(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || '#000000');
  const n = parseInt(m ? m[1] : '000000', 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

/**
 * Draw a stacked caption at time t. Each line: its own In / Out / Loop (line.anim), else the caption's lineIn and
 * no exit (the next caption replaces it instantly).
 * allLines (paused preview / editing): every line fully shown, no timing, no animation.
 */
export function drawStack(ctx: Ctx, c: StackCaption, t: number, W: number, H: number, opts: { allLines?: boolean } = {}): void {
  if (t < c.start || t >= c.end) return;
  const items = c.lines.map((l, i) => ({ l, delay: lineAppear(c, i) }));
  if (c.numberPop?.text.trim()) items.push({ l: c.numberPop, delay: 0 });
  const active = activeWordIndex(c, t);
  let first = 0;
  for (const [i, { l, delay }] of items.entries()) {
    const n = i < c.lines.length ? lineText(l).split(' ').filter(Boolean).length : 0;
    const act = i < c.lines.length && active >= first && active < first + n ? active - first : -1;
    if (i < c.lines.length) first += n;
    if (opts.allLines) drawLine(ctx, l, 1e6, undefined, W, H, Infinity, act);
    else drawLine(ctx, l, t - c.start - delay, c.lineIn, W, H, c.end - c.start - delay, act, t - c.start);
  }
}

/** Index (over all lines' words) of the word being spoken at t: word timings when they match the lines, else equal parts. */
export function activeWordIndex(c: StackCaption, t: number): number {
  const total = c.lines.reduce((a, l) => a + lineText(l).split(' ').filter(Boolean).length, 0);
  if (!total || !c.lines.some((l) => l.activeBox)) return -1;
  const ws = c.words;
  if (ws && ws.length === total) {
    let k = -1;
    for (let i = 0; i < ws.length; i++) if (ws[i].start <= t) k = i;
    return k;
  }
  const span = Math.max(0.01, c.end - c.start);
  return Math.min(total - 1, Math.floor(((t - c.start) / span) * total));
}

/** Word boxes of a laid-out line (frame px; ctx font / letterSpacing must be the line's). */
function wordBoxes(ctx: Ctx, L: LaidLine): { text: string; x: number; w: number }[] {
  const toks = L.text.split(' ');
  const out: { text: string; x: number; w: number }[] = [];
  let prefix = '';
  for (const tok of toks) {
    const x = L.x + (prefix ? ctx.measureText(prefix + ' ').width : 0);
    out.push({ text: tok, x, w: ctx.measureText(tok).width });
    prefix = prefix ? `${prefix} ${tok}` : tok;
  }
  return out;
}

type Seg = { segment(s: string): Iterable<{ segment: string }> };
const SegCtor = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => Seg }).Segmenter;
const segmenter = SegCtor ? new SegCtor(undefined, { granularity: 'grapheme' }) : null;
/** Letters as the eye sees them (Tamil vowel signs stay with their consonant). */
const graphemes = (s: string) => (segmenter ? [...segmenter.segment(s)].map((x) => x.segment) : Array.from(s));

function drawLine(ctx: Ctx, l: CaptionLine, lt: number, lineIn: LineIn | undefined, W: number, H: number, left = Infinity, active = -1, ct = lt): void {
  if (!l.text.trim() || lt < 0) return;
  const px = Math.min(W, H) / 1080;
  const L = layoutLine(ctx, l, W, H);
  const k = L.size / Math.max(0.001, l.size * px); // shrink-to-fit factor
  // Fully shown (paused preview): lt = 1e6 with left = Infinity -> every animation finished, no loop motion.
  const still = !Number.isFinite(left);
  const f: LineFrame = still ? { alpha: 1, scale: 1, dx: 0, dy: 0, blur: 0, reveal: undefined }
    : lineFrame(l.anim, lineIn, lt, left, { em: L.size, H, px, ct, ox: L.box.x + L.box.w / 2 - W / 2, oy: L.box.y + L.box.h / 2 - H / 2 });
  if (f.alpha <= 0 || (f.reveal && f.reveal.f <= 0)) return;
  const scale = f.scale;
  ctx.save();
  if (l.rotation) {
    const cx = L.box.x + L.box.w / 2, cy = L.box.y + L.box.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate((l.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  if (f.dx || f.dy) ctx.translate(f.dx, f.dy);
  if (scale !== 1) {
    const cx = L.box.x + L.box.w / 2, cy = L.box.y + L.box.h / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
  ctx.globalAlpha = f.alpha * Math.max(0, Math.min(1, l.opacity ?? 1));
  if (f.blur > 0.05) ctx.filter = `blur(${f.blur.toFixed(2)}px)`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.font = `${L.size.toFixed(3)}px "${L.family}", "${TAMIL_FAMILY}"`;
  ctx.letterSpacing = `${L.tracking}px`;
  if (f.reveal && f.reveal.f < 1) {
    // Left-to-right reveal: wipe = fraction of the width, typewriter = whole letters (grapheme clusters).
    let w: number;
    if (f.reveal.kind === 'wipe') w = L.box.w * f.reveal.f;
    else {
      const gs = graphemes(L.text);
      const n = Math.ceil(f.reveal.f * gs.length);
      w = n >= gs.length ? Infinity : ctx.measureText(gs.slice(0, n).join('')).width;
    }
    if (Number.isFinite(w)) {
      const pad = L.size; // room for stroke / shadow / boxes around the line
      ctx.beginPath();
      ctx.rect(L.box.x - pad, L.box.y - pad, w + pad, L.box.h + 2 * pad);
      ctx.clip();
    }
  }
  const shs = (l.shadows?.length ? l.shadows : l.shadow ? [l.shadow] : []).filter((s) => s.opacity > 0);
  const stroke = l.stroke && l.stroke.width > 0 ? l.stroke : null;
  const mainFill: string | CanvasGradient = l.fill?.type === 'gradient' && l.fill.stops?.length ? lineGradient(ctx, l.fill, L) : l.color;
  // Per-word styling (keyword colours, highlight boxes, spoken-word box): the line is drawn word by word.
  const marks = l.marks?.length ? l.marks : null;
  const act = active >= 0 && l.activeBox ? active : -1;
  const words = marks || act >= 0 ? wordBoxes(ctx, L).map((w, i) => {
    const m = marks?.find((x) => i >= x.from && i <= x.to);
    // activeBox.color '' = spoken word changes colour only (no box).
    if (i === act) return { ...w, color: l.activeBox!.text as string | CanvasGradient, box: l.activeBox!.color || undefined, plain: !!l.activeBox!.color };
    return { ...w, color: (m?.color ?? mainFill) as string | CanvasGradient, box: m?.box, plain: !!m?.box };
  }) : null;
  // pass: 'glow' = fill only (no outline), 'shadow' = shadow copy, 'main' = the text itself.
  const paint = (pass: 'glow' | 'shadow' | 'main') => {
    const strokeOn = pass !== 'glow' ? stroke : null;
    if (!words) {
      if (strokeOn) {
        ctx.lineWidth = strokeOn.width * px * k * 2;
        ctx.strokeStyle = strokeOn.color;
        ctx.strokeText(L.text, L.x, L.baseline);
      }
      ctx.fillStyle = mainFill;
      ctx.fillText(L.text, L.x, L.baseline);
      return;
    }
    for (const w of words) {
      if (w.plain && pass !== 'main') continue; // boxed words: no shadow / outline / glow (like the normal caption's pill)
      if (strokeOn && !w.plain) {
        ctx.lineWidth = strokeOn.width * px * k * 2;
        ctx.strokeStyle = strokeOn.color;
        ctx.strokeText(w.text, w.x, L.baseline);
      }
      ctx.fillStyle = w.color;
      ctx.fillText(w.text, w.x, L.baseline);
    }
  };
  const drawAll = () => {
  if (words) {
    // Boxes first (behind every word): 0.15 em side padding, rounded 0.16 em, glyph height + a little.
    for (const w of words) {
      if (!w.box) continue;
      const padX = 0.15 * L.size, padY = 0.08 * L.size;
      ctx.beginPath();
      ctx.roundRect(w.x - padX, L.baseline - L.size * ASCENT - padY, w.w + 2 * padX, L.size * (ASCENT + DESCENT) + 2 * padY, 0.16 * L.size);
      ctx.fillStyle = w.box;
      ctx.fill();
    }
  }
  // Glow layers (behind everything), then shadows, then the text (same order as the premium renderer).
  for (const r of l.glow?.layers ?? []) {
    if (!(r > 0)) continue;
    ctx.shadowColor = l.glow!.color;
    ctx.shadowBlur = r * px * k * scale;
    ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    paint('glow');
  }
  for (const sh of shs) {
    // Real blurred drop shadow of the whole glyph shape (stroke included).
    ctx.shadowColor = rgba(sh.color ?? '#000000', sh.opacity);
    ctx.shadowBlur = sh.blur * px * k * scale;
    ctx.shadowOffsetX = sh.x * px * k * scale;
    ctx.shadowOffsetY = sh.y * px * k * scale;
    paint('shadow');
  }
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  paint('main');
  };
  if (f.letters != null && f.letters < 1) {
    // Letters rise: the whole line is drawn once per letter, clipped to that letter's slot, with the letter's own
    // rise / scale / blur (so glow, shadows and word colours stay exactly as in the still line).
    const gs = graphemes(L.text);
    const pad = L.size;
    const base = ctx.filter;
    let x0 = 0;
    gs.forEach((g, i) => {
      const x1 = ctx.measureText(gs.slice(0, i + 1).join('')).width;
      const lf = letterFrame(f.letters!, i, gs.length, L.size, px);
      if (lf.alpha > 0 && g.trim()) {
        ctx.save();
        ctx.beginPath();
        const left = i === 0 ? L.box.x - pad : L.x + x0, right = i === gs.length - 1 ? L.x + x1 + pad : L.x + x1;
        ctx.rect(left, L.box.y - pad, right - left, L.box.h + 2 * pad);
        ctx.clip();
        const cx = L.x + (x0 + x1) / 2, cy = L.baseline - L.size * 0.35;
        ctx.translate(cx, cy + lf.dy);
        ctx.scale(lf.scale, lf.scale);
        ctx.translate(-cx, -cy);
        ctx.globalAlpha *= lf.alpha;
        const bl = [base !== 'none' ? base : '', lf.blur > 0.05 ? `blur(${lf.blur.toFixed(2)}px)` : ''].filter(Boolean).join(' ');
        ctx.filter = bl || 'none';
        drawAll();
        ctx.restore();
      }
      x0 = x1;
    });
  } else drawAll();
  ctx.letterSpacing = '0px';
  ctx.restore();
}

/** Gradient across the glyph height (angle 90, like the premium renderer), rotated about the line centre for other angles. */
function lineGradient(ctx: Ctx, fill: LineFill, L: LaidLine): CanvasGradient {
  const top = L.baseline - L.size * ASCENT, bot = L.baseline + L.size * 0.05;
  const cx = L.box.x + L.box.w / 2, cy = (top + bot) / 2;
  const a = (((fill.angle ?? 90) % 360) * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const half = (Math.abs(L.box.w * dx) + Math.abs((bot - top) * dy)) / 2;
  const g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  for (const [o, col] of fill.stops) g.addColorStop(Math.max(0, Math.min(1, o)), col);
  return g;
}

/** Union of the line boxes (frame px). */
export function stackBounds(ctx: Ctx, lines: CaptionLine[], W: number, H: number) {
  const bs = lines.map((l) => layoutLine(ctx, l, W, H).box);
  if (!bs.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
  const x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---- "Story stack" preset -----------------------------------------------------------

export type LineRole = 1 | 2 | 3;
const soft: LineShadow = { blur: 14, x: 0, y: 4, opacity: 0.75, color: '#000000' };
export const STORY_STACK: Record<LineRole, Omit<CaptionLine, 'text' | 'x' | 'y'>> = {
  1: { fontFamily: 'Tinos', weight: 400, italic: true, size: 64, letterSpacing: 0, color: '#ffffff', shadow: { ...soft }, width: 0.9, align: 'center' },
  2: { fontFamily: 'Anton', weight: 400, size: 84, uppercase: true, letterSpacing: -1, color: '#E02020', shadow: { blur: 10, x: 0, y: 3, opacity: 0.45, color: '#000000' }, width: 0.9, align: 'center' },
  3: { fontFamily: 'Tinos', weight: 400, size: 60, letterSpacing: 0, color: '#ffffff', shadow: { ...soft }, width: 0.9, align: 'center' },
};
/** Default centre of a story stack (top third). */
export const STACK_Y = 0.24;

/** Place lines one under another (tight spacing), centred on (cx, cy). Units: frame W×H in px. */
export function stackLines(lines: Omit<CaptionLine, 'x' | 'y'>[], W: number, H: number, cx = 0.5, cy = STACK_Y): CaptionLine[] {
  const u = unitFrame(W, H);
  const hs = lines.map((l) => l.size * BOX_H * 0.94);
  const total = hs.reduce((a, b) => a + b, 0);
  let top = cy * u.H - total / 2;
  return lines.map((l, i) => {
    const y = (top + hs[i] / 2) / u.H;
    top += hs[i];
    return { ...l, x: cx, y: +y.toFixed(4) } as CaptionLine;
  });
}

// ---- Auto-stack ------------------------------------------------------------------------

export const DEFAULT_KEYWORDS = 'diabetes, check, avoid, wait, share, comment, DM, sweets, screening, foot, care';
const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const isShort = (w: string) => clean(w).length <= 3;

/** Split words into 1–3 lines of about 2–3 words; never a line holding one short word alone. */
export function splitWords(words: string[]): string[][] {
  const k = words.length;
  if (k <= 3) return k ? [words] : [];
  const target = Math.min(3, Math.ceil(k / 3));
  let best: string[][] = [words];
  let bestCost = Infinity;
  const consider = (cuts: number[]) => {
    const parts: string[][] = [];
    let a = 0;
    for (const b of [...cuts, k]) { parts.push(words.slice(a, b)); a = b; }
    if (parts.some((p) => p.length === 1 && isShort(p[0]))) return;
    const chars = parts.map((p) => p.join(' ').length);
    const mean = chars.reduce((x, y) => x + y, 0) / parts.length;
    const counts = parts.reduce((s, p) => s + (p.length < 2 ? 2 : p.length > 3 ? (p.length - 3) * 1.5 : 0), 0);
    const cost = 10 * Math.abs(parts.length - target) + counts * 3 + chars.reduce((s, c) => s + Math.abs(c - mean), 0) / Math.max(1, mean);
    if (cost < bestCost) { bestCost = cost; best = parts; }
  };
  for (let n = 1; n <= MAX_LINES; n++) {
    if (n === 1) consider([]);
    else if (n === 2) for (let i = 1; i < k; i++) consider([i]);
    else for (let i = 1; i < k - 1; i++) for (let j = i + 1; j < k; j++) consider([i, j]);
  }
  return best;
}

/** Index of the emphasis line: the first line holding a keyword, else the middle line. */
export function emphasisLine(lines: string[], keywords: string[]): number {
  const kw = new Set(keywords.map(clean).filter(Boolean));
  const hit = lines.findIndex((l) => l.split(/\s+/).some((w) => kw.has(clean(w))));
  return hit >= 0 ? hit : Math.floor(lines.length / 2);
}

/** Story stack roles for lines: emphasis line = 2, the others 1 (before) / 3 (after). */
export function rolesFor(n: number, emph: number): LineRole[] {
  if (n === 1) return [2];
  const roles: LineRole[] = [];
  const others: LineRole[] = n === 3 ? [1, 3] : [emph === 0 ? 3 : 1];
  let o = 0;
  for (let i = 0; i < n; i++) roles.push(i === emph ? 2 : others[o++]);
  return roles;
}

export const parseKeywords = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

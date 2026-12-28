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
  /** "Move with video": drawn through DrawOptions.follow (the main clip's zoom / pan at t). */
  followVideo?: boolean;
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
  const hero = p.layout === 'hero' && !!p.duo;
  if (p.keyword || hero) {
    kwIndex = words.findIndex((w) => w.emphasis);
    if (kwIndex < 0 && words.length > 1) {
      // No LLM keyword: emphasise the longest word (deterministic).
      kwIndex = words.reduce((best, w, i) => (w.text.length > words[best].text.length ? i : best), 0);
    }
  }
  const manual = c.text.split('\n').map((l) => l.split(/\s+/).filter(Boolean).length);
  const duo = p.layout === 'duo' && p.duo;
  const head = duo ? (manual.length > 1 ? manual[0] : Math.ceil(words.length * (p.duo!.share ?? 0.6))) : 0;

  if (hero && kwIndex < 0) kwIndex = 0;

  const makeTok = (w: RenderWord, i: number, scale: number): Tok => {
    if (duo && (p.duo!.below ? i >= head : i < head)) {
      const d = p.duo!;
      const s = size * d.sizeMul * scale;
      const fam = familyFor(d.font, d.weight, !!d.italic);
      const text = d.keepCase ? w.text : w.text.toUpperCase();
      return { index: i, text, size: s, family: fam, tracking: d.tracking * s, keyword: false, color: d.color, label: true, w: measure(ctx, text, s, fam, d.tracking * s) };
    }
    if (hero && i !== kwIndex) {
      const d = p.duo!;
      const s = size * d.sizeMul * scale;
      const fam = familyFor(d.font, d.weight, !!d.italic);
      const text = caseOf(w.text, p);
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
    if (duo) return [toks.slice(0, head), toks.slice(head)].filter((l) => l.length);
    if (hero) return [toks.slice(0, kwIndex), toks.slice(kwIndex, kwIndex + 1), toks.slice(kwIndex + 1)].filter((l) => l.length);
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
  // A single long word must still fit once the spoken-word zoom and the outline are added.
  const grown = Math.max(...lines.flat().map((t) => t.w * (p.active.scale ?? 1) + 2 * (p.stroke?.widthEm ?? 0) * t.size));
  const over = Math.max(widest, grown);
  if (over > maxW) lines = build(maxW / over); // shrink to fit; never cut a word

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
  // Hero: the small lines sit on the big word's left (above) and right (below) edges.
  const heroW = hero ? Math.max(0, ...lines.filter((l) => !l[0].label).map(lineWidth)) : 0;
  let minX = Infinity;
  let maxX = -Infinity;
  lines.forEach((line, li) => {
    const lw = lineWidth(line);
    const baseline = top + (heights[li] - lineSizes[li] * LINE_HEIGHT) / 2 + lineSizes[li] * (ASCENT + (LINE_HEIGHT - ASCENT - DESCENT) / 2);
    let x = align === 'left' ? areaL : align === 'right' ? areaR - lw : cx - lw / 2;
    if (hero && line[0].label && lw < heroW) {
      const side = line[0].index < kwIndex ? -1 : 1;
      x = cx + (side * (heroW - lw)) / 2 - lw / 2;
    }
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

function fillStyleFor(ctx: Ctx, fill: Fill, w: LaidWord, box: Layout['box']): string | CanvasGradient {
  if (fill.type === 'solid') return fill.color;
  const g = fill.across
    ? ctx.createLinearGradient(box.x, 0, box.x + box.w, 0)
    : ctx.createLinearGradient(0, w.baseline - w.size * ASCENT, 0, w.baseline + w.size * 0.05);
  for (const [o, col] of fill.stops) g.addColorStop(o, col);
  return g;
}

type Segmenter = { segment(s: string): Iterable<{ segment: string }> };
let segmenter: Segmenter | null = null;
/** Visible letters (a Tamil letter with its vowel sign stays together). */
export const graphemes = (s: string): string[] => {
  segmenter ??= new (Intl as unknown as { Segmenter: new () => Segmenter }).Segmenter();
  return Array.from(segmenter.segment(s), (x) => x.segment);
};
/** Repeatable pseudo-random value in -1..1. */
const noise = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};
function bounceOut(p: number): number {
  const n = 7.5625;
  if (p < 1 / 2.75) return n * p * p;
  if (p < 2 / 2.75) return n * (p - 1.5 / 2.75) ** 2 + 0.75;
  if (p < 2.5 / 2.75) return n * (p - 2.25 / 2.75) ** 2 + 0.9375;
  return n * (p - 2.625 / 2.75) ** 2 + 0.984375;
}
const heroIndex = (L: Layout) => L.words.find((w) => !w.label)?.index ?? 0;

/** Huge outlined copy of the big words, behind the caption. */
function drawGhost(ctx: Ctx, L: Layout, g: NonNullable<Preset['ghost']>, alpha: number) {
  const big = L.words.filter((w) => !w.label);
  if (!big.length || alpha <= 0) return;
  const s = big[0].size * g.scale;
  const mid = big[0].baseline - big[0].size * 0.36;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = fontString(s, familyFor('Inter', 500));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = g.color;
  ctx.lineWidth = s * 0.014;
  const text = big.map((w) => w.text.toLowerCase()).join(' ');
  const fit = Math.min(1, (L.box.w * 1.5) / ctx.measureText(text).width);
  ctx.translate(L.cx, mid);
  ctx.scale(fit, fit);
  ctx.strokeText(text, 0, 0);
  ctx.restore();
}

/** Text-selection box with two handles, opening from the middle. */
function drawSelect(ctx: Ctx, L: Layout, color: string, p: number) {
  if (p <= 0) return;
  const s = L.size;
  const w = (L.box.w + s * 0.4) * p;
  const x = L.box.x + L.box.w / 2 - w / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.fillRect(x, L.box.y, w, L.box.h);
  for (const [px, dot] of [[x, L.box.y], [x + w, L.box.y + L.box.h]]) {
    ctx.fillRect(px - s * 0.025, L.box.y - s * 0.08, s * 0.05, L.box.h + s * 0.16);
    ctx.beginPath();
    ctx.arc(px, dot + (dot === L.box.y ? -s * 0.1 : s * 0.1), s * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Pill behind the small words under the big one (hero layout). */
function drawTag(ctx: Ctx, L: Layout, p: Preset, grow: number) {
  const after = L.words.filter((w) => w.label && w.index > heroIndex(L));
  if (!after.length || grow <= 0) return;
  const s = after[0].size;
  const x = after[0].x - s * 0.35;
  const last = after[after.length - 1];
  ctx.save();
  ctx.fillStyle = p.tag!.color;
  ctx.beginPath();
  ctx.roundRect(x, after[0].baseline - s * 0.95, (last.x + last.width + s * 0.35 - x) * grow, s * 1.3, s * 0.22);
  ctx.fill();
  ctx.restore();
}

/** Dashed lines with + marks that open out from the middle to frame the text. */
function drawGuides(ctx: Ctx, L: Layout, color: string, p: number, W: number, H: number) {
  const s = L.size;
  const midX = L.box.x + L.box.w / 2;
  const midY = L.box.y + L.box.h / 2;
  const hw = (L.box.w / 2 + s * 0.35) * p;
  const hh = (L.box.h / 2 + s * 0.2) * p;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, s * 0.025);
  ctx.setLineDash([s * 0.14, s * 0.1]);
  ctx.beginPath();
  for (const y of [midY - hh, midY + hh]) { ctx.moveTo(Math.max(0, midX - hw - s * 1.2), y); ctx.lineTo(Math.min(W, midX + hw + s * 1.2), y); }
  for (const x of [midX - hw, midX + hw]) { ctx.moveTo(x, Math.max(0, midY - hh - s)); ctx.lineTo(x, Math.min(H, midY + hh + s)); }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  for (const [x, y] of [[midX - hw, midY + hh], [midX + hw, midY - hh]]) {
    ctx.moveTo(x - s * 0.18, y); ctx.lineTo(x + s * 0.18, y);
    ctx.moveTo(x, y - s * 0.18); ctx.lineTo(x, y + s * 0.18);
  }
  ctx.stroke();
  ctx.restore();
}

/** Hand-drawn oval around the last word. */
function drawCircle(ctx: Ctx, L: Layout, color: string, p: number) {
  const w = L.words[L.words.length - 1];
  if (!w || p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = w.size * 0.07;
  ctx.beginPath();
  ctx.ellipse(w.x + w.width / 2, w.baseline - w.size * 0.34, w.width / 2 + w.size * 0.28, w.size * 0.72, -0.04, -2.8, -2.8 + p * Math.PI * 2.12);
  ctx.stroke();
  ctx.restore();
}

/** Short rays that shoot out around the text once. */
function drawBurst(ctx: Ctx, L: Layout, color: string, p: number) {
  if (p <= 0 || p >= 1) return;
  const s = L.size;
  const midX = L.box.x + L.box.w / 2;
  const midY = L.box.y + L.box.h / 2;
  ctx.save();
  ctx.globalAlpha *= 1 - p * p;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rx = L.box.w / 2 + s * (0.2 + p * 0.8);
    const ry = L.box.h / 2 + s * (0.1 + p * 0.8);
    ctx.moveTo(midX + Math.cos(a) * rx, midY + Math.sin(a) * ry);
    ctx.lineTo(midX + Math.cos(a) * (rx + s * 0.4), midY + Math.sin(a) * (ry + s * 0.4));
  }
  ctx.stroke();
  ctx.restore();
}

/** Thick wavy ribbon that draws itself behind the text, with an arrow head. */
function drawRibbon(ctx: Ctx, L: Layout, color: string, p: number, W: number) {
  if (p <= 0) return;
  const s = L.size;
  const midY = L.box.y + L.box.h / 2;
  const x0 = Math.max(s * 0.6, L.box.x - s);
  const x1 = Math.min(W - s * 1.2, L.box.x + L.box.w + s * 0.6);
  const at = (u: number) => ({ x: x0 + (x1 - x0) * u, y: midY + Math.sin(u * Math.PI * 2.2 - 1.4) * s * 1.5 });
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.75;
  ctx.beginPath();
  const n = Math.max(1, Math.round(48 * p));
  for (let i = 0; i <= n; i++) {
    const q = at((i / 48));
    if (i) ctx.lineTo(q.x, q.y);
    else ctx.moveTo(q.x, q.y);
  }
  ctx.stroke();
  const tip = at(n / 48);
  const back = at((n - 1) / 48);
  ctx.translate(tip.x, tip.y);
  ctx.rotate(Math.atan2(tip.y - back.y, tip.x - back.x));
  ctx.beginPath();
  ctx.moveTo(s * 1.1, 0);
  ctx.lineTo(0, -s * 0.8);
  ctx.lineTo(0, s * 0.8);
  ctx.fill();
  ctx.restore();
}

/** Two looped eyes with crosses, above the right end of the text. */
function drawEyes(ctx: Ctx, L: Layout, color: string, p: number) {
  if (p <= 0) return;
  const s = L.size;
  const y = L.box.y - s * 0.38;
  const x = L.box.x + L.box.w - s * 1.3;
  ctx.save();
  ctx.globalAlpha *= p;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.06;
  for (const dx of [0, s * 0.8]) {
    ctx.beginPath();
    ctx.ellipse(x + dx, y, s * 0.52 * p, s * 0.3 * p, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    const k = s * 0.1;
    ctx.moveTo(x + dx - k, y - k); ctx.lineTo(x + dx + k, y + k);
    ctx.moveTo(x + dx + k, y - k); ctx.lineTo(x + dx - k, y + k);
    ctx.stroke();
  }
  ctx.restore();
}

/** Hand-drawn underline or strike-through that draws itself from left to right. */
function drawLine(ctx: Ctx, L: Layout, type: 'underline' | 'strike', color: string, p: number) {
  if (p <= 0) return;
  const s = L.size;
  const rows = [...new Set(L.words.map((w) => w.baseline))];
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = s * (type === 'strike' ? 0.09 : 0.07);
  // Underline goes under the big words, not under a small line below them.
  const main = L.words.filter((w) => !w.label).map((w) => w.baseline);
  for (const y of type === 'strike' ? rows : [main.length ? Math.max(...main) : rows[rows.length - 1]]) {
    const row = L.words.filter((w) => w.baseline === y);
    const x0 = row[0].x - s * 0.1;
    const x1 = row[row.length - 1].x + row[row.length - 1].width + s * 0.1;
    const end = x0 + (x1 - x0) * p;
    ctx.beginPath();
    if (type === 'strike') {
      ctx.moveTo(x0, y - s * 0.3);
      ctx.lineTo(end, y - s * 0.34);
    } else {
      ctx.moveTo(x0, y + s * 0.3);
      ctx.quadraticCurveTo((x0 + end) / 2, y + s * 0.14, end, y + s * 0.24);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export type DrawOptions = {
  /** Draw the (blurred) video inside `rect` — used for the frosted glass card in the preview. */
  backdrop?: (ctx: Ctx, rect: { x: number; y: number; w: number; h: number; r: number }) => void;
  /** Stacked captions: show every line fully (paused preview while editing). Export / playback: unset. */
  allLines?: boolean;
  /** Frame-px matrix [a,b,c,d,e,f] of the main clip's framing at t; applied to captions with followVideo. */
  follow?: [number, number, number, number, number, number] | null;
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

  const kind = p.entrance.type;
  const byLetter = kind === 'letters' || kind === 'rise' || kind === 'type';
  const letters = byLetter || p.loop === 'wave' ? L.words.map((w) => graphemes(w.text)) : [];
  const total = letters.reduce((a, l) => a + l.length, 0);
  // Long captions speed the letters up so everything has arrived by 60 % of the caption.
  const step = byLetter && total ? Math.min(p.entrance.staggerMs / 1000, (0.6 * (c.end - c.start)) / total) : 0;
  const durS = p.entrance.durationMs / 1000;
  // Card (glass) behind the text.
  const br = boxRect(c, L);
  if (br && p.box) {
    const boxIn = clamp((t - c.start) / 0.18);
    ctx.save();
    ctx.globalAlpha = exitAlpha * easeOut(boxIn);
    let bw = br.w;
    if (p.box.grow && step) {
      const typed = Math.min(1, Math.max(1, Math.floor((t - c.start) / step) + 1) / total);
      bw = br.w - L.box.w * (1 - typed);
    }
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, bw, br.h, br.r);
    if (p.box.frost && opts.backdrop) {
      ctx.save();
      ctx.clip();
      opts.backdrop(ctx, br);
      ctx.restore();
    }
    ctx.fillStyle = p.box.color;
    ctx.fill();
    if (p.box.tail) {
      const s = Math.min(br.h * 0.5, L.size * 0.7);
      const x = br.x + br.w;
      const y = br.y + br.h;
      ctx.beginPath();
      ctx.moveTo(x - s, y - s * 0.55);
      ctx.quadraticCurveTo(x - s * 0.2, y, x + s * 0.3, y);
      ctx.quadraticCurveTo(x - s * 0.5, y + s * 0.12, x - s * 1.1, y - s * 0.05);
      ctx.fill();
    }
    if (p.box.borderColor) {
      ctx.lineWidth = Math.max(1, W / 1080);
      ctx.strokeStyle = p.box.borderColor;
      ctx.stroke();
    }
    ctx.restore();
  }

  if (p.mark?.type === 'guides') drawGuides(ctx, L, p.mark.color, easeOut(clamp((t - c.start) / 0.55)), W, H);
  if (p.mark?.type === 'ribbon') drawRibbon(ctx, L, p.mark.color, easeOut(clamp((t - c.start) / 0.8)), W);
  if (p.mark?.type === 'select') drawSelect(ctx, L, p.mark.color, easeOut(clamp((t - c.start) / 0.35)));
  if (p.tag) drawTag(ctx, L, p, easeOut(clamp((t - c.start - 0.18) / 0.25)));

  if (p.ghost) drawGhost(ctx, L, p.ghost, exitAlpha * easeOut(clamp((t - c.start - 0.15) / 0.5)));
  let seen = 0;
  let caret: { x: number; w: LaidWord } | null = null;

  for (const [wi, w] of L.words.entries()) {
    const first = seen;
    seen += letters[wi]?.length ?? 0;
    const tw = words[w.index];
    const appear = c.start + (w.index * p.entrance.staggerMs) / 1000;
    const prog = byLetter || kind === 'none' || p.entrance.durationMs <= 0 ? 1 : clamp((t - appear) / (p.entrance.durationMs / 1000));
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
    let dx = 0;
    if (kind === 'slide') {
      alpha = easeOut(prog);
      dx = -(1 - easeOut(prog)) * 1.6 * w.size;
    } else if (kind === 'bounce') {
      alpha = clamp(prog * 4);
      dy = -(1 - bounceOut(prog)) * 1.1 * w.size;
    }
    if (p.loop === 'jitter') {
      const k = Math.floor((t - c.start) * 12);
      dx += noise(k, w.index) * 0.035 * w.size;
      dy += noise(k, w.index + 31) * 0.035 * w.size;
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
    ctx.translate(cxw + dx, cyw + dy);
    ctx.scale(scale, scale);
    ctx.translate(-cxw, -cyw);
    if (p.slant && !w.label) ctx.transform(1, 0, -p.slant, 1, p.slant * cyw, 0);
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
          : fillStyleFor(ctx, p.fill, w, L.box);
    const inTag = !!p.tag && w.label && w.index > heroIndex(L);
    const ink = inTag ? p.tag!.text : fill;

    const paint = (text: string, x: number, a: number) => {
      if (!pill && !inTag) {
        // Glow layers (behind everything). Duo labels (small top line) don't glow.
        if (p.glow && !w.label) {
          for (const r of p.glow.layers) {
            ctx.shadowColor = p.glow.color;
            ctx.shadowBlur = r * w.size;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
            ctx.fillStyle = ink;
            ctx.fillText(text, x, w.baseline);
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
            ctx.fillText(text, x - OFF, w.baseline);
            ctx.globalAlpha = a;
            continue;
          }
          ctx.shadowOffsetX = s.x * w.size;
          ctx.shadowOffsetY = s.y * w.size;
          ctx.fillStyle = s.blur === 0 ? s.color : ink;
          ctx.fillText(text, x, w.baseline);
        }
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        // Stroke under the fill.
        const stroke = w.keyword && p.keyword?.stroke ? p.keyword.stroke : p.stroke;
        if (stroke && stroke.widthEm > 0) {
          // Small lines need a heavier edge to survive on light backgrounds.
          ctx.lineWidth = stroke.widthEm * w.size * (w.label ? 3.8 : 2);
          ctx.strokeStyle = stroke.color;
          ctx.strokeText(text, x, w.baseline);
        }
      }
      ctx.fillStyle = ink;
      ctx.fillText(text, x, w.baseline);
    };

    if (!letters.length) paint(w.text, w.x, exitAlpha * alpha);
    else {
      let before = '';
      for (const [li, ch] of letters[wi].entries()) {
        const x = w.x + (before ? ctx.measureText(before).width : 0);
        before += ch;
        const age = t - c.start - (first + li) * step;
        const q = byLetter && kind !== 'type' ? clamp(age / durS) : 1;
        const a = exitAlpha * alpha * (kind === 'type' ? (age >= 0 ? 1 : 0) : byLetter ? easeOut(q) : 1);
        if (a <= 0.001) continue;
        if (kind === 'type') caret = { x: x + ctx.measureText(ch).width, w };
        ctx.save();
        ctx.globalAlpha = a;
        let ly = p.loop === 'wave' ? Math.sin((t - c.start) * 7 - (first + li) * 0.6) * 0.09 * w.size : 0;
        if (kind === 'rise') ly += (1 - easeOut(q)) * 0.7 * w.size;
        if (kind === 'letters' && q < 1) ctx.filter = `blur(${((1 - easeOut(q)) * 0.18 * w.size).toFixed(1)}px)`;
        let lx = 0;
        if (p.entrance.spread) lx = (li - (letters[wi].length - 1) / 2) * 0.45 * w.size * (1 - easeOut(q));
        ctx.translate(lx, ly);
        if (p.entrance.tilt && age < 0.18) {
          const mid = x + w.size * 0.3;
          ctx.translate(mid, w.baseline - w.size * 0.35);
          ctx.rotate(noise(first + li, 7) * 0.6 * (1 - clamp(age / 0.18)));
          ctx.translate(-mid, -(w.baseline - w.size * 0.35));
        }
        paint(ch, x, a);
        ctx.restore();
      }
    }
    ctx.letterSpacing = '0px';
    ctx.restore();
  }
  if (caret && p.entrance.cursor && Math.floor((t - c.start) * 2.5) % 2 === 0) {
    const w = caret.w;
    ctx.fillStyle = p.entrance.cursor;
    ctx.fillRect(caret.x + w.size * 0.08, w.baseline - w.size * ASCENT, Math.max(1, w.size * 0.07), w.size * (ASCENT + 0.12));
  }
  const m = p.mark;
  const late = easeOut(clamp((t - c.start - 0.35) / 0.4));
  if (m?.type === 'underline' || m?.type === 'strike') drawLine(ctx, L, m.type, m.color, late);
  if (m?.type === 'circle') drawCircle(ctx, L, m.color, late);
  if (m?.type === 'burst') drawBurst(ctx, L, m.color, clamp((t - c.start - 0.15) / 0.5));
  if (m?.type === 'eyes') drawEyes(ctx, L, m.color, late);
  ctx.restore();
}

/** Draw every visible caption at time t. */
export function drawCaptions(ctx: Ctx, captions: RenderCaption[], t: number, W: number, H: number, opts: DrawOptions = {}): void {
  for (const c of captions) {
    const m = c.followVideo ? opts.follow : null;
    if (!m || !isVisible(c, t)) { drawCaption(ctx, c, t, W, H, opts); continue; }
    // Outside the caption's own animation / loops: the whole caption rides the shot's zoom and pan.
    const [a, b, cc, d, e, f] = m;
    const det = a * d - b * cc || 1;
    const inv = [d / det, -b / det, -cc / det, a / det, (cc * f - d * e) / det, (b * e - a * f) / det] as const;
    const bd = opts.backdrop;
    ctx.save();
    ctx.transform(a, b, cc, d, e, f);
    drawCaption(ctx, c, t, W, H, {
      ...opts,
      // The frosted backdrop is the untransformed frame: undo the follow transform while drawing it.
      backdrop: bd && ((x, rect) => { x.save(); x.transform(...inv); bd(x, rect); x.restore(); }),
    });
    ctx.restore();
  }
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

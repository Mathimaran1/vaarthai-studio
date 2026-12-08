// Stacked captions (pure; one `update` call = one undo step).
// Every caption carries `lines` (migrated from text + style, nothing changes visually: plain
// captions keep their old renderer). `stacked: true` switches a caption to per-line drawing.

import {
  BOX_H, MAX_LINES, stackFamilies, STACK_Y, STORY_STACK, emphasisLine, familyStyles, layoutLine, lineText, rolesFor, splitWords, stackLines,
  type CaptionLine,
} from '../../../shared/stack.ts';
import { premiumLines as sharedPremiumLines, splitColor, type PremiumSource } from '../../../shared/premiumLines.ts';
import type { Caption, Project, Ratio } from '../types';
export { splitColor };
import { fontWeight } from './fonts';
import { setCaptionText } from './projectOps';

/** Frame size in line units (short side 1080). */
export function frameOf(ratio: Ratio) {
  return ratio === '9:16' ? { W: 1080, H: 1920 } : ratio === '1:1' ? { W: 1080, H: 1080 } : { W: 1920, H: 1080 };
}

function stackFamily(font: string): string {
  return stackFamilies().filter((f) => font.toLowerCase().startsWith(f.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? 'Inter';
}
function nearestWeight(fam: string, w: number, italic: boolean): number {
  const ws = familyStyles(fam).filter((s) => s.italic === italic);
  const list = ws.length ? ws : familyStyles(fam);
  return list.reduce((b, s) => (Math.abs(s.weight - w) < Math.abs(b - w) ? s.weight : b), list[0]?.weight ?? 700);
}

/** Premium caption -> lines (shared/premiumLines.ts, also used by the export tests). */
export function premiumLines(c: Caption, ratio: Ratio, measure: MeasureLine = defaultMeasure(ratio)): CaptionLine[] {
  const { W, H } = frameOf(ratio);
  return sharedPremiumLines(c as PremiumSource, W, H, measure);
}

/** Lines that reproduce a caption's current text and style (used for migration). Premium styles: premiumLines. */
export function linesFromStyle(c: Caption, ratio: Ratio, measure?: MeasureLine): CaptionLine[] {
  if (c.style?.premium) return premiumLines(c, ratio, measure);
  const { W, H } = frameOf(ratio);
  const st = c.style ?? ({} as Caption['style']);
  const pm = st.premium;
  const fam = pm ? pm.font : stackFamily(st.font ?? 'Inter');
  const italic = pm ? !!pm.italic : !!st.italic;
  const weight = pm ? pm.weight : nearestWeight(fam, fontWeight(st.font ?? 'Inter'), italic);
  const size = pm ? Math.round((pm.sizePctOfWidth / 100) * W) : st.size || 64;
  const texts = c.text.split('\n').slice(0, MAX_LINES);
  if (c.text.split('\n').length > MAX_LINES) texts[MAX_LINES - 1] = c.text.split('\n').slice(MAX_LINES - 1).join(' ');
  const lh = size * (pm ? 1.18 : st.lineSpacing || 1.2);
  const top = c.y * H - (lh * texts.length) / 2;
  const color = pm?.fill?.type === 'solid' ? pm.fill.color : st.color ?? '#ffffff';
  return texts.map((text, i) => ({
    text, fontFamily: fam, size, weight, italic: italic || undefined, uppercase: pm?.case === 'upper' || undefined,
    letterSpacing: pm ? +(pm.tracking * size).toFixed(2) : 0, color,
    stroke: pm?.stroke ? { width: +(pm.stroke.widthEm * size).toFixed(2), color: pm.stroke.color }
      : (st.strokeWidth ?? 0) > 0 ? { width: +((st.strokeWidth * size) / 64).toFixed(2), color: st.stroke } : undefined,
    shadow: (st.shadow ?? 0) > 0 ? { blur: 0, x: (st.shadow! * size) / 64, y: (st.shadow! * size) / 64, opacity: 0.5, color: '#000000' } : undefined,
    // Simple-style glow (ASS: blurred outline of radius glow * size / 64): one soft halo pass.
    ...((st.glow ?? 0) > 0 && !st.bg ? { glow: { color: splitColor(st.glowColor || st.highlightColor || '#ffffff').hex, layers: [+((st.glow! * size) / 64 * 2).toFixed(2)] } } : {}),
    x: c.x, y: +((top + lh * (i + 0.5)) / H).toFixed(4), width: c.maxWidth, align: st.align ?? 'center',
  }));
}

const joinLines = (ls: CaptionLine[]) => ls.map((l) => l.text).join('\n');

/**
 * Run on every project change: old captions get `lines`; text and lines stay in sync.
 * Plain captions: lines follow the text. Stacked captions: an edited text is spread over the lines.
 */
export function syncLines(c: Caption, ratio: Ratio): Caption {
  if (!c.lines?.length) return { ...c, lines: linesFromStyle(c, ratio) };
  if (joinLines(c.lines) === c.text) return c;
  if (!c.stacked) return { ...c, lines: linesFromStyle(c, ratio) };
  const parts = c.text.split('\n');
  const texts = parts.slice(0, MAX_LINES);
  if (parts.length > MAX_LINES) texts[MAX_LINES - 1] = parts.slice(MAX_LINES - 1).join(' ');
  const { H } = frameOf(ratio);
  const lines = texts.map((text, i) => {
    const prev = c.lines![Math.min(i, c.lines!.length - 1)];
    const extra = i - (c.lines!.length - 1);
    return extra > 0 ? { ...prev, text, y: +(prev.y + (extra * prev.size * 1.05) / H).toFixed(4), appearDelay: undefined } : { ...prev, text };
  });
  return { ...c, lines, text: joinLines(lines) };
}

/** Change lines (texts may change): keeps `text` and word timings in sync. */
export function withLines(c: Caption, lines: CaptionLine[]): Caption {
  const text = joinLines(lines);
  const next = text === c.text ? c : setCaptionText(c, text);
  return { ...next, lines, stacked: true };
}

export function setLine(c: Caption, i: number, patch: Partial<CaptionLine>): Caption {
  return withLines(c, (c.lines ?? []).map((l, k) => (k === i ? { ...l, ...patch } : l)));
}

/**
 * Edit every line at once: `patch` (made on line `i`) goes to all lines, except the text (each line keeps its own)
 * and the position, which moves the other lines by the same offset instead of putting them on one spot.
 */
export function setLinesTogether(c: Caption, i: number, patch: Partial<CaptionLine>): Caption {
  const lines = c.lines ?? [];
  const { text: _t, x, y, ...rest } = patch;
  const dx = x !== undefined && lines[i] ? x - lines[i].x : 0;
  const dy = y !== undefined && lines[i] ? y - lines[i].y : 0;
  return withLines(c, lines.map((l, k) => {
    if (k === i) return { ...l, ...patch };
    return { ...l, ...rest, ...(x !== undefined ? { x: l.x + dx } : {}), ...(y !== undefined ? { y: l.y + dy } : {}) };
  }));
}

/**
 * Line edit across several selected captions (Ctrl+A): line `i` of each stacked caption gets `patch`
 * (or every line when `together`). The text is never copied, and positions move by the same offset the main caption moved.
 */
export function setLineAcross(p: Project, ids: string[], mainId: string, i: number, patch: Partial<CaptionLine>, together: boolean): Project {
  const main = p.captions.find((c) => c.id === mainId);
  const before = main?.lines?.[i];
  const { text: _t, x, y, ...rest } = patch;
  const dx = x !== undefined && before ? x - before.x : 0;
  const dy = y !== undefined && before ? y - before.y : 0;
  const clamp = (v: number) => Math.min(1, Math.max(0, +v.toFixed(4)));
  return {
    ...p,
    captions: p.captions.map((c) => {
      if (!ids.includes(c.id) || !c.lines?.length) return c;
      if (c.id === mainId) return together ? setLinesTogether(c, i, patch) : setLine(c, i, patch);
      if (!together && !c.lines[i]) return c;
      return withLines(c, c.lines.map((l, k) => {
        if (!together && k !== i) return l;
        return { ...l, ...rest, ...(x !== undefined ? { x: clamp(l.x + dx) } : {}), ...(y !== undefined ? { y: clamp(l.y + dy) } : {}) };
      }));
    }),
  };
}

/** Turn a caption into a stacked one (lines drawn separately), keeping its current look. */
export function makeStacked(c: Caption, ratio: Ratio): Caption {
  if (c.stacked && c.lines?.length) return c;
  return { ...c, lines: linesFromStyle(c, ratio), stacked: true };
}

/** "Story stack" look for the given line texts; role per line (default: by position). */
export function storyStack(c: Caption, ratio: Ratio, texts: string[], roles = rolesFor(texts.length, Math.floor(texts.length / 2))): Caption {
  const { W, H } = frameOf(ratio);
  const y = c.stacked && c.lines?.length ? c.lines.reduce((a, l) => a + l.y, 0) / c.lines.length : STACK_Y;
  const lines = stackLines(texts.map((text, i) => ({ ...structuredClone(STORY_STACK[roles[i]]), text })), W, H, 0.5, y);
  return withLines(c, lines);
}

/** Apply the Story stack look to a caption's existing lines. */
export function applyStoryStack(c: Caption, ratio: Ratio): Caption {
  const texts = (c.lines?.length ? c.lines.map((l) => l.text) : c.text.split('\n')).slice(0, MAX_LINES);
  return storyStack(c, ratio, texts);
}

/** Auto-stack: split into up to 3 lines, Story stack roles, emphasis on the keyword line. */
export function autoStackCaption(c: Caption, ratio: Ratio, keywords: string[]): Caption {
  const parts = splitWords(c.text.split(/\s+/).filter(Boolean)).map((p) => p.join(' '));
  if (!parts.length) return c;
  return storyStack({ ...c, stacked: false }, ratio, parts, rolesFor(parts.length, emphasisLine(parts, keywords)));
}

export function autoStack(p: Project, ids: string[] | 'all', keywords: string[]): Project {
  return {
    ...p,
    captions: p.captions.map((c) => (ids === 'all' || ids.includes(c.id) ? autoStackCaption(c, p.ratio, keywords) : c)),
  };
}

export type LineLook = Omit<CaptionLine, 'text' | 'x' | 'y'>;
/** Style of a look's role (Story looks: lineStyle(preset, role)). */
export type RoleStyle = (role: 'lead' | 'emphasis' | 'tail') => LineLook;
const ROLE_AT = ['lead', 'emphasis', 'tail'] as const;

/**
 * "+ Add line": the new line gets the style of its role by position when the caption uses a look (roleStyle;
 * Story: 1 lead, 2 emphasis, 3 tail), otherwise a full copy of the last line (font, weight, italic, caps, colour and
 * stroke together). Placed below the lowest line without overlapping, kept inside the frame (the stack moves up).
 */
export function addLine(c: Caption, ratio: Ratio, roleStyle?: RoleStyle): Caption {
  const base = makeStacked(c, ratio);
  const ls = base.lines!;
  if (ls.length >= MAX_LINES) return base;
  const last = ls[ls.length - 1];
  const { H } = frameOf(ratio);
  if (!last) return withLines(base, [{ ...structuredClone(STORY_STACK[3]), text: 'New line', x: 0.5, y: STACK_Y }]);
  let look: LineLook;
  if (roleStyle) look = structuredClone(roleStyle(ROLE_AT[ls.length]));
  else {
    const { text: _t, x: _x, y: _y, appearDelay: _a, marks: _m, role: _r, ...rest } = last;
    look = structuredClone(rest);
  }
  const half = (l: { size: number }) => (l.size * BOX_H) / 2; // laid-out box half height (unshrunk = largest)
  const bottom = Math.max(...ls.map((l) => l.y * H + half(l)));
  let y = bottom + look.size * 0.04 + half(look);
  const over = y + half(look) - H * 0.98;
  let lines = ls;
  if (over > 0) { // keep the new line inside the frame: move the whole stack up
    lines = ls.map((l) => ({ ...l, y: +(l.y - over / H).toFixed(4) }));
    y -= over;
  }
  const nl: CaptionLine = { ...look, text: 'New line', x: last.x, y: +(y / H).toFixed(4) };
  return withLines(base, [...lines, nl]);
}

/** Drawn width of a line in line units (short side 1080), never shrunk. */
export type MeasureLine = (l: CaptionLine) => number;
let measureCtx: CanvasRenderingContext2D | null | undefined;
export function defaultMeasure(ratio: Ratio): MeasureLine {
  const { W, H } = frameOf(ratio);
  return (l) => {
    if (measureCtx === undefined) measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    return measureCtx ? layoutLine(measureCtx, { ...l, noShrink: true }, W, H).box.w : lineText(l).length * l.size * 0.55;
  };
}

/** Text lines as drawn: the writer's line breaks, each wrapped greedily to maxW; more than 3 -> 3 balanced lines. */
export function wrapTexts(text: string, width: (t: string) => number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && width(next) > maxW) { out.push(cur); cur = w; } else cur = next;
    }
    if (cur) out.push(cur);
  }
  if (out.length <= MAX_LINES) return out;
  const words = out.join(' ').split(' ');
  const total = words.join(' ').length;
  const lines: string[] = [];
  let cur: string[] = [];
  for (const [i, w] of words.entries()) {
    cur.push(w);
    const left = words.length - i - 1;
    const need = MAX_LINES - lines.length - 1;
    if (need > 0 && left >= need && (cur.join(' ').length >= total / MAX_LINES || left === need)) { lines.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) lines.push(cur.join(' '));
  return lines;
}

export const LINE_POP = { type: 'pop' as const, duration: 0.1, scaleFrom: 1.06 };

/**
 * "Show line by line (keep this style)": every text line (or auto-wrapped line, as drawn) becomes a stacked line with
 * the caption's own font, weight, italic, size, colour, stroke, shadow, caps, letter spacing and position; the word
 * highlight (box + text colour) and keyword colours are kept per line. Lines appear one at a time (pop). Times kept.
 */
export function lineByLine(c: Caption, ratio: Ratio, measure: MeasureLine = defaultMeasure(ratio)): Caption {
  if (c.stacked && c.lines?.length) return { ...c, lineTiming: 'onebyone', lineIn: c.lineIn ?? { ...LINE_POP } };
  if (c.style.premium) {
    // Premium: the premium layout (small top line / big main line, gradient, glow, keyword, pill) line by line.
    const lines = premiumLines(c, ratio, measure);
    if (!lines.length) return c;
    return { ...withLines(c, lines), lineTiming: 'onebyone', lineIn: { ...LINE_POP } };
  }
  const { W } = frameOf(ratio);
  const proto = linesFromStyle({ ...c, text: 'x' }, ratio)[0];
  const texts = wrapTexts(c.text, (t) => measure({ ...proto, text: t }), Math.max(0.05, c.maxWidth) * W);
  if (!texts.length) return c;
  let lines = linesFromStyle({ ...c, text: texts.join('\n') }, ratio);
  // Word highlight / keywords (word index over the whole caption -> line-local marks).
  const st = c.style;
  const pm = st.premium;
  const toks = texts.join(' ').split(/\s+/).filter(Boolean);
  const ws = c.words?.length === toks.length ? c.words : undefined;
  let kws = new Set((ws ?? []).flatMap((w, i) => (w.emphasis ? [i] : [])));
  if (pm?.keyword && !kws.size && toks.length > 1) kws = new Set([toks.reduce((b, w, i) => (w.length > toks[b].length ? i : b), 0)]);
  const kwColor = pm ? pm.keyword?.color : st.keywordColor || st.highlightColor;
  const activeBox = pm ? (pm.active.pill ? { color: pm.active.pill.color, text: pm.active.pill.text } : undefined)
    : st.wordHighlight ? { color: st.highlightColor, text: '#0e0e11' } : undefined;
  let first = 0;
  lines = lines.map((l) => {
    const n = l.text.split(/\s+/).filter(Boolean).length;
    const marks = kwColor ? [...kws].filter((i) => i >= first && i < first + n).map((i) => ({ from: i - first, to: i - first, color: kwColor })) : [];
    first += n;
    return { ...l, ...(marks.length ? { marks } : {}), ...(activeBox ? { activeBox: { ...activeBox } } : {}) };
  });
  return { ...withLines(c, lines), lineTiming: 'onebyone', lineIn: { ...LINE_POP } };
}

/** Lines tab "Reset lines to the caption style": rebuild a stacked caption's lines from its style (premium look included). */
export function restyleLines(c: Caption, ratio: Ratio, measure?: MeasureLine): Caption {
  const r = lineByLine({ ...c, stacked: false }, ratio, measure);
  return { ...r, lineTiming: c.lineTiming ?? r.lineTiming, lineIn: c.lineIn ?? r.lineIn };
}

/** "Apply to all captions": every caption keeps its own style and shows line by line. One project update. */
export function lineByLineAll(p: Project, measure: MeasureLine = defaultMeasure(p.ratio)): Project {
  return { ...p, captions: p.captions.map((c) => lineByLine(c, p.ratio, measure)) };
}

export function deleteLine(c: Caption, i: number): Caption {
  const ls = c.lines ?? [];
  if (ls.length <= 1) return c;
  return withLines(c, ls.filter((_, k) => k !== i));
}

/** Move line `from` to position `to`; the slots (positions) stay, the texts and styles move. */
export function reorderLines(c: Caption, from: number, to: number): Caption {
  const ls = [...(c.lines ?? [])];
  if (from === to || !ls[from] || !ls[to]) return c;
  const slots = ls.map((l) => ({ x: l.x, y: l.y }));
  const [m] = ls.splice(from, 1);
  ls.splice(to, 0, m);
  return withLines(c, ls.map((l, i) => ({ ...l, ...slots[i] })));
}

const STYLE_KEYS = ['fontFamily', 'size', 'weight', 'italic', 'uppercase', 'letterSpacing', 'color', 'stroke', 'shadow', 'shadows', 'fill', 'glow', 'rotation', 'opacity', 'align', 'width'] as const;

/** Copy line i's look (not text, not position) to line i of every stacked caption. One undo step. */
export function applyLineStyleToAll(p: Project, sourceId: string, i: number): Project {
  const src = p.captions.find((c) => c.id === sourceId)?.lines?.[i];
  if (!src) return p;
  return {
    ...p,
    captions: p.captions.map((c) => {
      if (c.id === sourceId || !c.stacked || !c.lines?.[i]) return c;
      const l = { ...c.lines[i] } as Record<string, unknown>;
      for (const k of STYLE_KEYS) {
        const v = src[k];
        if (v === undefined) delete l[k];
        else l[k] = typeof v === 'object' ? structuredClone(v) : v;
      }
      return { ...c, lines: c.lines.map((x, k) => (k === i ? (l as CaptionLine) : x)) };
    }),
  };
}

/** Move all lines of a stacked caption by (dx, dy) (fractions of the frame). */
export function moveStack(c: Caption, dx: number, dy: number): Caption {
  return { ...c, lines: (c.lines ?? []).map((l) => ({ ...l, x: +(l.x + dx).toFixed(4), y: +(l.y + dy).toFixed(4) })) };
}

// ---- Numeric position controls (Position & size, arrow-key nudge) -------------------------

const r4 = (v: number) => +v.toFixed(4);
const isStackedCap = (c: Caption) => !!c.stacked && !!c.lines?.length;

/** Centre of a caption (0–1): stacked = mean of the line centres, else the caption's x / y. */
export function captionPos(c: Caption): { x: number; y: number } {
  if (!isStackedCap(c)) return { x: c.x, y: c.y };
  const ls = c.lines!;
  return { x: ls.reduce((a, l) => a + l.x, 0) / ls.length, y: ls.reduce((a, l) => a + l.y, 0) / ls.length };
}

/** Move a caption so its centre is at (x, y) (0–1); a stacked caption moves all its lines (and number pop) together. */
export function setCaptionPos(c: Caption, x: number, y: number): Caption {
  if (!isStackedCap(c)) return { ...c, x: r4(x), y: r4(y) };
  const p = captionPos(c);
  const dx = x - p.x, dy = y - p.y;
  const moved = moveStack(c, dx, dy);
  return c.numberPop ? { ...moved, numberPop: { ...c.numberPop, x: r4(c.numberPop.x + dx), y: r4(c.numberPop.y + dy) } } : moved;
}

/** Rotation / opacity for every line of a stacked caption. */
export function setLinesProp(c: Caption, patch: { rotation?: number; opacity?: number }): Caption {
  if (!isStackedCap(c)) return c;
  const clean = (l: CaptionLine): CaptionLine => {
    const n = { ...l, ...patch };
    if (patch.rotation !== undefined && !patch.rotation) delete n.rotation;
    if (patch.opacity !== undefined && patch.opacity >= 1) delete n.opacity;
    return n;
  };
  return { ...c, lines: c.lines!.map(clean) };
}

/**
 * Arrow-key nudge in export-frame px (frameOf(ratio)). line >= 0 = that stacked line, -1 = the number pop,
 * undefined = the whole caption / stack.
 */
export function nudgeCaptionPx(c: Caption, dxPx: number, dyPx: number, ratio: Ratio, line?: number): Caption {
  const { W, H } = frameOf(ratio);
  const dx = dxPx / W, dy = dyPx / H;
  const cl = (v: number) => Math.min(1, Math.max(0, v));
  if (line !== undefined && isStackedCap(c)) {
    const l = line < 0 ? c.numberPop : c.lines![line];
    if (l) return patchLine(c, line, { x: r4(cl(l.x + dx)), y: r4(cl(l.y + dy)) });
  }
  const p = captionPos(c);
  return setCaptionPos(c, cl(p.x + dx), cl(p.y + dy));
}

/** Drag readout: centre position in export-frame px. */
export function posTip(x: number, y: number, ratio: Ratio): string {
  const { W, H } = frameOf(ratio);
  return `X ${Math.round(x * W)} px   Y ${Math.round(y * H)} px`;
}

/** Drag axis lock (Shift): keep only the larger component of the drag. */
export const axisLock = (dx: number, dy: number) => (Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy });

/** Vertical presets inside the safe zone (caption centre, 0–1 of the frame height). */
export function safeY(ratio: Ratio, where: 'top' | 'middle' | 'bottom'): number {
  if (where === 'middle') return 0.5;
  if (where === 'top') return ratio === '9:16' ? 0.18 : 0.15;
  return ratio === '9:16' ? 0.72 : ratio === '16:9' ? 0.8 : 0.82; // above the Reels / Shorts buttons
}

type Box = { x: number; y: number; w: number; h: number };

/** Shift (px) that brings box b fully inside the W×H frame (centred on an axis where it is larger than the frame). */
export function insideShift(b: Box, W: number, H: number): { dx: number; dy: number } {
  const ax = (p: number, s: number, F: number) => (s >= F ? F / 2 - (p + s / 2) : p < 0 ? -p : p + s > F ? F - p - s : 0);
  return { dx: ax(b.x, b.w, W), dy: ax(b.y, b.h, H) };
}

/** Clamp a drag (px) so box b moved by (dx, dy) stays inside the frame. */
export function clampDelta(b: Box, dx: number, dy: number, W: number, H: number): { dx: number; dy: number } {
  const s = insideShift({ ...b, x: b.x + dx, y: b.y + dy }, W, H);
  return { dx: dx + s.dx, dy: dy + s.dy };
}

/** Patch line i of a stacked caption; i = -1 is the number pop. */
export function patchLine(c: Caption, i: number, patch: Partial<CaptionLine>): Caption {
  if (i < 0) return c.numberPop ? { ...c, numberPop: { ...c.numberPop, ...patch } } : c;
  return setLine(c, i, patch);
}

/** Move line i (box b0 = its laid-out box at drag start, px) by (dx, dy) px, kept inside the frame. Other lines don't move. */
export function moveLine(c0: Caption, i: number, b0: Box, dx: number, dy: number, W: number, H: number): Caption {
  const l0 = i < 0 ? c0.numberPop : c0.lines?.[i];
  if (!l0) return c0;
  const d = clampDelta(b0, dx, dy, W, H);
  return patchLine(c0, i, { x: +(l0.x + d.dx / W).toFixed(4), y: +(l0.y + d.dy / H).toFixed(4) });
}

/** After a size change: shift line i so its new laid-out box (px) stays inside the frame. */
export function keepLineInside(c: Caption, i: number, box: Box, W: number, H: number): Caption {
  const l = i < 0 ? c.numberPop : c.lines?.[i];
  const s = insideShift(box, W, H);
  if (!l || (!s.dx && !s.dy)) return c;
  return patchLine(c, i, { x: +(l.x + s.dx / W).toFixed(4), y: +(l.y + s.dy / H).toFixed(4) });
}

/**
 * Snap a moved line box (frame px) to the frame centre and to the other lines' edges / centres.
 * Returns the correction (px) and the guide positions (0–1 of the frame).
 */
export function snapBox(b: Box, others: Box[], W: number, H: number, tol = 6): { dx: number; dy: number; xs: number[]; ys: number[] } {
  const pick = (moving: number[], targets: number[]) => {
    let best: { d: number; at: number } | null = null;
    for (const m of moving) for (const t of targets) {
      const d = t - m;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t };
    }
    return best;
  };
  const sx = pick([b.x, b.x + b.w / 2, b.x + b.w], [W / 2, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])]);
  const sy = pick([b.y, b.y + b.h / 2, b.y + b.h], [H / 2, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])]);
  return { dx: sx?.d ?? 0, dy: sy?.d ?? 0, xs: sx ? [sx.at / W] : [], ys: sy ? [sy.at / H] : [] };
}

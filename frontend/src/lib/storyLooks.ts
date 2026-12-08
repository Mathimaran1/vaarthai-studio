// One-click stacked looks ("Story", "Bold yellow", ...): presets are DATA in presets/*.json.
// applyLook() restyles ALL captions in one project update (= one undo step):
// split into stacks (3–6 words, max 22 chars / line, fixed sizes; a caption that doesn't fit is split
// in two over its time range), roles by emphasis score, positions from the preset, one-by-one pop,
// and a number pop beside / below the face zone for captions with digits.

import storyJson from '../../../presets/story-captions.json';
import looksJson from '../../../presets/caption-looks.json';
import stopwordsRaw from '../../../presets/stopwords.txt?raw';
import { layoutLine, unitFrame, type CaptionLine } from '../../../shared/stack.ts';
import {
  chunkWords, lineIn, lineStyle, lineTiming, lookPreset, numberText, parseStopwords, rolesForLines,
  splitStack, stackYs, wordCounts, type LookDef, type Measure, type Role, type StoryPreset,
} from '../../../shared/storyPreset.ts';
import { DEFAULT_FACE_ZONE, type Caption, type FaceZone, type Project } from '../types';
import { distributeWords, setCaptionText, squashedWords, uid, videoDuration } from './projectOps';
import { frameOf, withLines } from './stackOps';

export const STORY = storyJson as unknown as StoryPreset;
export const LOOKS = (looksJson as unknown as { looks: LookDef[] }).looks;
export const DEFAULT_STOPWORDS = stopwordsRaw;
/** Looks shown as tiles (the Story variants are chosen with the Story tile's switches). */
export const GRID_LOOKS = LOOKS.filter((l) => !l.hidden);
/** The four Story looks (plain, white first line, Gelasio last line, both). */
export const STORY_IDS = ['story', 'story-white', 'story-3', 'story-3-white'] as const;
/** Story look id for the Story tile switches. */
export const storyLookId = (white: boolean, three: boolean): string => `story${three ? '-3' : ''}${white ? '-white' : ''}`;
/** Switches for a Story look id (null for other looks). */
export const storySwitches = (id: string | null): { white: boolean; three: boolean } | null =>
  id && (STORY_IDS as readonly string[]).includes(id) ? { white: id.endsWith('-white'), three: id.startsWith('story-3') } : null;

/** Which look the caption's lines come from (same font + colour per role), if any. */
export function lookOf(c: Caption | undefined): string | null {
  return looksOf(c)[0] ?? null;
}

/** Every look the caption's lines match (a 2-line Story caption matches both "story" and "story-3"). */
export function looksOf(c: Caption | undefined): string[] {
  if (!c?.stacked || !c.lines?.length) return [];
  return LOOKS.filter((look) => {
    const p = lookPreset(STORY, look);
    return c.lines!.every((l) => {
      if (!l.role) return false;
      const s = lineStyle(p, l.role);
      return s.fontFamily === l.fontFamily && s.weight === l.weight && s.color.toLowerCase() === l.color.toLowerCase();
    });
  }).map((l) => l.id);
}

/** Role styles of the look the caption uses (for "+ Add line"), undefined when it uses none. `prefer` (the Story
 *  switches' look id) wins when the caption matches it too. */
export function lookRoleStyle(c: Caption, prefer?: string): ((role: Role) => Omit<CaptionLine, 'text' | 'x' | 'y'>) | undefined {
  const ids = looksOf(c);
  const id = prefer && ids.includes(prefer) ? prefer : ids[0];
  const look = id ? LOOKS.find((l) => l.id === id) : undefined;
  if (!look) return undefined;
  const p = lookPreset(STORY, look);
  return (role) => lineStyle(p, role);
}

/** Canvas measure in the browser, a length estimate elsewhere (tests / no canvas). */
const safeMeasure = (p: StoryPreset): Measure =>
  typeof document !== 'undefined' ? canvasMeasure(p) : (text, role) => text.length * lineStyle(p, role).size * 0.5;

/** New caption `c` styled like caption `n` (its neighbour): same style and place; a stacked look is applied too. */
export function styleLike(c: Caption, n: Caption, ratio: Project['ratio'], prefer?: string): Caption {
  const base: Caption = { ...c, style: structuredClone(n.style), x: n.x, y: n.y, maxWidth: n.maxWidth, script: n.script };
  if (!n.stacked || !n.lines?.length) return base;
  const ids = looksOf(n);
  const id = prefer && ids.includes(prefer) ? prefer : ids[0];
  const look = id ? LOOKS.find((l) => l.id === id) : undefined;
  if (look) {
    const p = lookPreset(STORY, look);
    const out = lookCaptions({ ...base, stacked: false, lines: undefined, manualLines: undefined }, p, ratio, {
      stop: parseStopwords(DEFAULT_STOPWORDS), counts: new Map(), keywords: [], measure: safeMeasure(p), zone: DEFAULT_FACE_ZONE, numberPop: false,
    });
    return { ...out[0], id: c.id, start: c.start, end: c.end, lineTiming: n.lineTiming, lineIn: n.lineIn };
  }
  const { text: _t, appearDelay: _a, marks: _m, ...rest } = n.lines[0];
  return { ...withLines(base, [{ ...structuredClone(rest), text: c.text.replace(/\s*\n\s*/g, ' ') }]), lineTiming: n.lineTiming, lineIn: n.lineIn };
}

/** Re-apply the Story look matching the switches to every caption that uses a Story look (null when none does). */
export function reapplyStory(proj: Project, white: boolean, three: boolean, o: LookOptions = {}) {
  const ids = proj.captions.filter((c) => storySwitches(lookOf(c))).map((c) => c.id);
  return ids.length ? applyLook(proj, storyLookId(white, three), { ...o, ids }) : null;
}

/** numberPop: false = no big number for captions with digits (default true). */
export type LookOptions = { keywords?: string[]; stopwords?: string; measure?: Measure; ids?: string[]; numberPop?: boolean };

let mctx: CanvasRenderingContext2D | null = null;
/** Canvas measure (px on the preset frame) — needs the premium fonts loaded. */
export function canvasMeasure(p: StoryPreset): Measure {
  return (text, role) => {
    mctx ??= document.createElement('canvas').getContext('2d');
    const l = { ...lineStyle(p, role), text, x: 0.5, y: 0.5 } as CaptionLine;
    return layoutLine(mctx!, l, p.frame[0], p.frame[1]).box.w;
  };
}

/** Split a caption's time range in proportion to the parts' character counts (word timings when they match). */
function splitTimes(c: Caption, parts: string[][]): [number, number][] {
  const total = parts.reduce((a, p) => a + p.length, 0);
  if (c.words?.length === total) {
    // Cut points at word starts; used only when they are in order inside the caption (stale timings: by length).
    const cuts: number[] = [];
    let k = 0;
    for (const p of parts.slice(0, -1)) { k += p.length; cuts.push(c.words[k].start); }
    const pts = [c.start, ...cuts, c.end];
    if (pts.every((t, i) => i === 0 || t - pts[i - 1] >= 0.05)) return parts.map((_, i) => [pts[i], pts[i + 1]]);
  }
  const w = parts.map((p) => p.join(' ').length + 1);
  const sum = w.reduce((a, b) => a + b, 0);
  let t = c.start;
  return parts.map((_, i) => {
    const s = t;
    t = i === parts.length - 1 ? c.end : t + ((c.end - c.start) * w[i]) / sum;
    return [+s.toFixed(3), +t.toFixed(3)];
  });
}

/** Min gap (frame height) between the face zone and a number pop placed below it. */
export const NUMBER_POP_GAP = 0.04;

/** Number pop placed beside the face zone when it fits, else below it (gap >= NUMBER_POP_GAP), else none. */
export function numberPopLine(p: StoryPreset, text: string, zone: FaceZone, W: number, H: number, measure?: (l: CaptionLine) => number): CaptionLine | undefined {
  const np = p.numberPop;
  if (!np?.enabled) return undefined;
  const base: CaptionLine = {
    ...lineStyle({ ...p, lines: [{ role: 'emphasis', font: np.font, size: np.size, color: np.color, shadow: np.shadow }] }, 'emphasis'),
    text, x: 0.5, y: 0.5, uppercase: undefined, noShrink: false, role: undefined,
  };
  const wPx = measure ? measure(base) : text.length * np.size * 0.55;
  const right = (1 - zone.x - zone.w) * W, left = zone.x * W;
  const zy = zone.y + zone.h / 2;
  if (wPx <= right * 0.9) return { ...base, x: +(1 - (1 - zone.x - zone.w) / 2).toFixed(4), y: +zy.toFixed(4), width: +((right * 0.95) / W).toFixed(4) };
  if (wPx <= left * 0.9) return { ...base, x: +(zone.x / 2).toFixed(4), y: +zy.toFixed(4), width: +((left * 0.95) / W).toFixed(4) };
  // Below the face zone with a gap of at least NUMBER_POP_GAP (never over the chin / shirt); skipped when it
  // does not fit inside the frame there (never moved up onto the face or above the stack).
  const half = (np.size * 0.6) / H;
  const y = zone.y + zone.h + NUMBER_POP_GAP + half;
  if (y + half > 0.98) return undefined;
  return { ...base, x: 0.5, y: +y.toFixed(4), width: 0.9 };
}

/** Number pop for the Lines tab "Number pop" checkbox: the caption's number (or "1") with the Story preset style. */
export function defaultNumberPop(c: Caption, ratio: Project['ratio'], zone: FaceZone = DEFAULT_FACE_ZONE): CaptionLine {
  const { W, H } = frameOf(ratio);
  const text = numberText(c.text) || '1';
  const p = { ...STORY, numberPop: STORY.numberPop ? { ...STORY.numberPop, enabled: true } : undefined } as StoryPreset;
  const l = numberPopLine(p, text, zone, W, H);
  if (l) return l;
  const np = STORY.numberPop;
  return { ...lineStyle({ ...STORY, lines: [{ role: 'emphasis', font: np?.font ?? 'Anton', size: np?.size ?? 120, color: np?.color ?? '#ff3b30', shadow: np?.shadow }] }, 'emphasis'),
    text, x: 0.5, y: 0.85, width: 0.9, uppercase: undefined, noShrink: false, role: undefined };
}

/** Caption text for a look: line breaks made by an earlier look (lines with roles) are dropped so it is re-split;
 *  the writer's own line breaks (manualLines) are always kept. */
export const lookText = (c: Caption) => (!c.manualLines && c.stacked && c.lines?.some((l) => l.role) ? c.text.replace(/\s*\n\s*/g, ' ') : c.text);

/** Restyle one caption with preset p; may return several captions (split over its time range). */
export function lookCaptions(c: Caption, p: StoryPreset, ratio: Project['ratio'], ctx: { stop: Set<string>; counts: Map<string, number>; keywords: string[]; measure: Measure; zone: FaceZone; numberPop?: boolean }): Caption[] {
  const { W, H } = frameOf(ratio);
  c = { ...c, text: lookText(c) };
  const manual = c.text.split('\n').map((l) => l.trim()).filter(Boolean);
  let stacks: { lines: string[]; roles: Role[]; words: string[] }[] = [];
  // Manual lines (time blocks, " / "): exact lines and times, never re-split; a line wider than the frame is kept
  // as is (lines are noShrink, so it may overflow).
  const keep = manual.length >= 1 && manual.length <= p.stack.maxLines && (manual.length > 1 || !!c.manualLines);
  if (keep) {
    // The writer's own line breaks ( / or |): keep them, choose the emphasis line.
    stacks = [{ lines: manual, roles: rolesForLines(manual.length), words: manual.join(' ').split(/\s+/) }];
  } else {
    const words = c.text.split(/\s+/).filter(Boolean);
    const sizes = chunkWords(words.length, p.stack.wordsPerStack);
    const queue: string[][] = [];
    let k = 0;
    for (const n of sizes) { queue.push(words.slice(k, k + n)); k += n; }
    while (queue.length) {
      const ws = queue.shift()!;
      const s = splitStack(ws, p, ctx.measure, ctx.stop, ctx.counts, ctx.keywords);
      if (s) stacks.push({ ...s, words: ws });
      else if (ws.length > 1) {
        const h = Math.ceil(ws.length / 2);
        queue.unshift(ws.slice(0, h), ws.slice(h)); // does not fit: split the caption in two
      } else stacks.push({ lines: ws, roles: ['emphasis'], words: ws }); // one very long word: shown as is
    }
  }
  const times = splitTimes(c, stacks.map((s) => s.words));
  const ys = (n: number) => stackYs(p, n, unitFrame(W, H).H, unitFrame(W, H).W);
  const mLine = (l: CaptionLine) => {
    mctx ??= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    return mctx ? layoutLine(mctx, l, W, H).box.w : l.text.length * l.size * 0.55;
  };
  return stacks.map((s, i) => {
    const [start, end] = times[i];
    const y = ys(s.lines.length);
    const lines: CaptionLine[] = s.lines.map((text, j) => ({ ...lineStyle(p, s.roles[j]), text, x: 0.5, y: y[j] }));
    const text = s.lines.join('\n');
    const num = ctx.numberPop === false ? '' : numberText(text);
    // Re-split captions get look-made line breaks: not manual any more.
    const base: Caption = { ...c, ...(i === 0 ? {} : { id: uid('c') }), manualLines: keep || undefined };
    const withText = setCaptionText({ ...base, start, end, words: i === 0 && stacks.length === 1 ? timedWords(c) : undefined }, text);
    return {
      ...withText, lines, stacked: true, lineTiming: lineTiming(p), lineIn: lineIn(p),
      numberPop: num ? numberPopLine(p, num, ctx.zone, W, H, mLine) : undefined,
    };
  });
}

/** Max gap (s) between two captions that may be joined. */
export const JOIN_GAP = 0.4;
const tokens = (t: string) => t.split(/\s+/).filter(Boolean);
/** A caption's word timings, in order inside its range (spread over the range when missing or stale). */
const timedWords = (c: Caption) => {
  const t = tokens(lookText(c));
  const ws = c.words;
  const ok = ws?.length === t.length && ws.every((w, i) => w.start >= c.start - 0.05 && w.end <= c.end + 0.05 && w.end >= w.start && (i === 0 || w.start >= ws[i - 1].start));
  const kept = ok ? ws!.map((w, i) => ({ ...w, text: t[i], start: Math.max(c.start, w.start), end: Math.min(c.end, Math.max(w.start, w.end)) })) : null;
  return kept && !squashedWords(kept, c.start, c.end) ? kept : distributeWords(t, c.start, c.end);
};

/**
 * Safety net after a look: captions in time order, inside [0, duration], no overlaps, no zero-length caption.
 * Captions that are already fine are returned unchanged (same object). Word timings are clamped into the caption.
 */
export function guardCaptionTimes(caps: Caption[], duration: number): Caption[] {
  const sorted = [...caps].sort((a, b) => a.start - b.start);
  const out: Caption[] = [];
  const MIN = 0.05;
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const prevEnd = out.length ? out[out.length - 1].end : 0;
    const next = sorted[i + 1]?.start ?? Infinity;
    const lim = duration > 0 ? duration : Infinity;
    let start = Math.max(0, prevEnd, c.start);
    let end = Math.min(c.end, lim, Math.max(next, start + MIN));
    if (end - start < MIN) { end = Math.min(lim, start + MIN); start = Math.min(start, Math.max(0, end - MIN)); }
    if (start === c.start && end === c.end) { out.push(c); continue; }
    const s = +start.toFixed(3), e = +end.toFixed(3);
    const words = c.words?.map((w) => {
      const ws = Math.min(e, Math.max(s, w.start));
      return { ...w, start: ws, end: Math.min(e, Math.max(ws, w.end)) };
    });
    out.push({ ...c, start: s, end: e, words });
  }
  return out;
}

/**
 * Join captions with fewer than wordsPerStack[0] words (e.g. "nammalum valaranum.") into the next caption
 * (else the previous one) when the result has at most wordsPerStack[1] words, fits the stack, the gap is
 * <= JOIN_GAP s and no section ("##") starts between them. The joined caption spans both ranges, word timings kept.
 */
export function joinShortCaptions(caps: Caption[], p: StoryPreset, measure: Measure, stop: Set<string>, counts: Map<string, number>,
  sections: number[] = [], inScope: (c: Caption) => boolean = () => true, keywords: string[] = []): { captions: Caption[]; joined: number } {
  const list = [...caps].sort((a, b) => a.start - b.start);
  const [min, max] = p.stack.wordsPerStack;
  const n = (c: Caption) => tokens(lookText(c)).length;
  const can = (a: Caption, b: Caption) => {
    if (!inScope(a) || !inScope(b) || a.manualLines || b.manualLines || lookText(a).includes('\n') || lookText(b).includes('\n')) return false;
    if (b.start - a.end > JOIN_GAP || b.start < a.end - 0.05) return false;
    if (sections.some((t) => t > a.start + 0.01 && t <= b.start + 0.05)) return false;
    const ws = [...tokens(lookText(a)), ...tokens(lookText(b))];
    // Same split test as lookCaptions (keywords included), so a joined caption is never split again.
    return ws.length <= max && !!splitStack(ws, p, measure, stop, counts, keywords);
  };
  const join = (a: Caption, b: Caption): Caption => ({
    ...a, text: `${lookText(a).trim()} ${lookText(b).trim()}`, stacked: false, lines: undefined, start: a.start, end: Math.max(a.end, b.end), words: [...timedWords(a), ...timedWords(b)],
  });
  let joined = 0;
  for (let i = 0; i < list.length;) {
    const c = list[i];
    if (n(c) >= min || !inScope(c)) { i++; continue; }
    if (i + 1 < list.length && can(c, list[i + 1])) { list.splice(i, 2, join(c, list[i + 1])); joined++; continue; }
    if (i > 0 && can(list[i - 1], c)) { list.splice(i - 1, 2, join(list[i - 1], c)); joined++; i = Math.max(0, i - 1); continue; }
    i++;
  }
  return { captions: list, joined };
}

/** Apply a look to every caption (short captions joined first). One project update = one undo step. */
export function applyLook(proj: Project, lookId: string, o: LookOptions = {}): { project: Project; count: number; joined: number } {
  const look = LOOKS.find((l) => l.id === lookId) ?? LOOKS[0];
  const p = lookPreset(STORY, look);
  const stop = parseStopwords(o.stopwords ?? DEFAULT_STOPWORDS);
  const counts = wordCounts(proj.captions.map((c) => c.text), stop);
  const ctx = { stop, counts, keywords: o.keywords ?? [], measure: o.measure ?? canvasMeasure(p), zone: proj.faceZone ?? DEFAULT_FACE_ZONE, numberPop: o.numberPop };
  const sections = (proj.markers ?? []).filter((m) => m.kind === 'section').map((m) => m.time);
  const { captions: src, joined } = joinShortCaptions(proj.captions, p, ctx.measure, stop, counts, sections, (c) => !o.ids || o.ids.includes(c.id), ctx.keywords);
  let count = 0;
  const captions = src.flatMap((c) => {
    if (o.ids && !o.ids.includes(c.id)) return [c];
    const out = lookCaptions(c, p, proj.ratio, ctx);
    count += out.length;
    return out;
  });
  return { project: { ...proj, captions: guardCaptionTimes(captions, videoDuration(proj)) }, count, joined };
}

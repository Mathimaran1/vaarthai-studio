// "Story" caption looks as DATA (presets/story-captions.json + presets/caption-looks.json) mapped onto
// stacked caption lines (shared/stack.ts). Pure and deterministic: the caller passes a `measure`
// function (canvas text width) so the browser and Node give the same split.

import { FONT_FILES } from './premiumPresets.ts';
import type { CaptionLine, LineIn, LineTiming } from './stack.ts';
import type { LineAnim } from './lineAnim.ts';

export type Role = 'lead' | 'emphasis' | 'tail';
export type ShadowSpec = { blur: number; offset: number; opacity: number; color?: string };
export type LineSpec = {
  role: Role; font: string; size: number; caps?: boolean; color: string; stroke?: { width: number; color: string };
  letterSpacing?: number; shadow?: ShadowSpec; widthTargetPercent?: number;
  /** Glow halo (blur radii, px on the preset frame) and the line's own In animation (e.g. Letters rise). */
  glow?: { color: string; layers: number[] }; anim?: LineAnim;
};
export type StoryPreset = {
  name: string;
  frame: [number, number];
  stack: { maxLines: number; maxCharsPerLine: number; wordsPerStack: [number, number]; align: 'left' | 'center' | 'right'; topPercent: number; linePitchPx: number; maxWidthPercent: number };
  lines: LineSpec[];
  variants?: Record<string, Record<string, string | number>>;
  behaviour: { linesAppear: 'oneByOne' | 'together'; lineIn: { type: 'pop' | 'fade'; duration: number; scaleFrom?: number }; replace: string; outAnimation: string };
  numberPop?: { enabled: boolean; font: string; size: number; color: string; shadow?: ShadowSpec; position: string; duration: string };
};
export type LookDef = {
  id: string; label: string; base: string; variant: string | string[] | null; lines?: LineSpec[]; hidden?: boolean;
  /** Overrides of the base preset's stack (position, words per block, ...). */
  stack?: Partial<StoryPreset['stack']>;
};

/** Preset with one or more variants applied in order ("lines.lead.color": value paths). */
export function withVariant(p: StoryPreset, variant: string | string[] | null | undefined): StoryPreset {
  const out: StoryPreset = structuredClone(p);
  const names = variant == null ? [] : Array.isArray(variant) ? variant : [variant];
  for (const name of names) {
    const v = p.variants?.[name];
    if (v) applyPaths(out, v);
  }
  return out;
}

function applyPaths(out: StoryPreset, v: Record<string, string | number>): void {
  for (const [path, value] of Object.entries(v)) {
    const [head, role, ...rest] = path.split('.');
    if (head !== 'lines') continue;
    const line = out.lines.find((l) => l.role === role) as Record<string, unknown> | undefined;
    if (!line) continue;
    let o = line;
    for (let i = 0; i < rest.length - 1; i++) o = (o[rest[i]] ??= {}) as Record<string, unknown>;
    o[rest[rest.length - 1]] = value;
  }
}

/** The preset behind a look (base + variant, or its own line specs). */
export function lookPreset(story: StoryPreset, look: LookDef): StoryPreset {
  const p = withVariant(story, look.variant);
  if (look.lines) p.lines = structuredClone(look.lines);
  if (look.stack) p.stack = { ...p.stack, ...look.stack };
  p.name = look.label;
  return p;
}

/** "Tinos Italic" -> Tinos 400 italic; "Montserrat 800" -> Montserrat 800; "Gelasio Regular" -> Gelasio 400. */
export function parseFont(name: string): { fontFamily: string; weight: number; italic: boolean } {
  let s = name.trim();
  let italic = false;
  let weight = 0;
  if (/\bitalic$/i.test(s)) { italic = true; s = s.replace(/\s*italic$/i, ''); }
  if (/\bregular$/i.test(s)) s = s.replace(/\s*regular$/i, '');
  if (/\bbold$/i.test(s)) { weight = 700; s = s.replace(/\s*bold$/i, ''); }
  const m = / (\d{3})(i?)$/.exec(s);
  if (m) { weight = +m[1]; italic = italic || !!m[2]; s = s.slice(0, m.index); }
  const keys = Object.keys(FONT_FILES).filter((k) => k.replace(/ \d+i?$/, '') === s);
  if (!weight) {
    const ws = keys.map((k) => +/ (\d+)i?$/.exec(k)![1]);
    weight = ws.includes(400) ? 400 : ws[0] ?? 400;
  }
  return { fontFamily: s, weight, italic };
}

/** Line (no text / position yet) for a role of the preset. Sizes in px on the preset frame (1080 wide). */
export function lineStyle(p: StoryPreset, role: Role): Omit<CaptionLine, 'text' | 'x' | 'y'> {
  const s = p.lines.find((l) => l.role === role) ?? p.lines[0];
  const f = parseFont(s.font);
  return {
    fontFamily: f.fontFamily, weight: f.weight, italic: f.italic || undefined, size: s.size, uppercase: s.caps || undefined,
    letterSpacing: s.letterSpacing ?? 0, color: s.color, stroke: s.stroke ? { ...s.stroke } : undefined,
    shadow: s.shadow ? { blur: s.shadow.blur, x: 0, y: s.shadow.offset, opacity: s.shadow.opacity, color: s.shadow.color ?? '#000000' } : undefined,
    width: p.stack.maxWidthPercent / 100, align: p.stack.align, noShrink: true, role,
    ...(s.glow ? { glow: structuredClone(s.glow) } : {}), ...(s.anim ? { anim: structuredClone(s.anim) } : {}),
  };
}

export const lineIn = (p: StoryPreset): LineIn => ({ ...p.behaviour.lineIn });
export const lineTiming = (p: StoryPreset): LineTiming => (p.behaviour.linesAppear === 'oneByOne' ? 'onebyone' : 'together');

/** Line centres (0–1 of the frame) for n lines: top at topPercent, fixed pitch. */
export function stackYs(p: StoryPreset, n: number, H: number, W: number): number[] {
  const k = W / p.frame[0]; // preset px -> frame px (sizes scale with the width)
  const top = (p.stack.topPercent / 100) * H;
  const pitch = p.stack.linePitchPx * k;
  const first = p.lines[0]?.size ?? 100;
  return Array.from({ length: n }, (_, i) => +((top + first * k * 0.55 + pitch * i) / H).toFixed(4));
}

// ---- Emphasis scoring --------------------------------------------------------------------

export function parseStopwords(text: string): Set<string> {
  return new Set(text.split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#')));
}
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

/** Word counts over the whole script (for the "repeated word" bonus). */
export function wordCounts(texts: string[], stop: Set<string>): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of texts) for (const w of t.split(/\s+/)) {
    const n = norm(w);
    if (n && !stop.has(n)) m.set(n, (m.get(n) ?? 0) + 1);
  }
  return m;
}

export function lineScore(line: string, stop: Set<string>, counts: Map<string, number>): number {
  let s = 0;
  for (const w of line.split(/\s+/).filter(Boolean)) {
    const n = norm(w);
    if (!n || stop.has(n)) continue;
    s += n.length;
    if ((counts.get(n) ?? 0) >= 2) s += 3;
    if (/\d/.test(w) || (/\p{Lu}/u.test(w) && w === w.toUpperCase() && n.length > 1)) s += 4;
  }
  return s;
}

/** Index of the emphasis line: a keyword match wins, else the highest score, ties -> the middle line. */
export function pickEmphasis(lines: string[], stop: Set<string>, counts: Map<string, number>, keywords: string[] = []): number {
  const kw = new Set(keywords.map(norm).filter(Boolean));
  const hit = lines.findIndex((l) => l.split(/\s+/).some((w) => kw.has(norm(w))));
  if (hit >= 0) return hit;
  const scores = lines.map((l) => lineScore(l, stop, counts));
  const best = Math.max(...scores);
  const mid = Math.floor(lines.length / 2);
  if (scores[mid] === best) return mid;
  return scores.indexOf(best);
}

/**
 * Roles by position: line 1 lead, line 2 emphasis, line 3 tail (the splitter puts the best words on line 2).
 * A single line is a lone keyword: emphasis.
 */
export function rolesForLines(n: number): Role[] {
  if (n === 1) return ['emphasis'];
  return (['lead', 'emphasis', 'tail'] as Role[]).slice(0, Math.min(3, n));
}

// ---- Splitting ---------------------------------------------------------------------------

/** Width of `text` in px on the preset frame for a role (the caller measures with canvas). */
export type Measure = (text: string, role: Role) => number;

/**
 * Split words into 1–3 lines: at most maxCharsPerLine characters and maxWidthPercent of the frame per line
 * (fixed sizes, never shrink). 3+ words -> 3 lines, 2 words -> 2 lines. Roles by position (lead / emphasis / tail);
 * the split is chosen so the highest-scoring words (or a keyword) land on line 2.
 * Returns null when the words cannot fit (the caller splits the caption).
 */
export function splitStack(words: string[], p: StoryPreset, measure: Measure, stop: Set<string>, counts: Map<string, number>, keywords: string[] = []):
  { lines: string[]; roles: Role[] } | null {
  const k = words.length;
  if (!k) return null;
  const maxW = (p.stack.maxWidthPercent / 100) * p.frame[0];
  const target = Math.min(3, p.stack.maxLines, k);
  const kw = new Set(keywords.map(norm).filter(Boolean));
  const hasKw = (t: string) => t.split(/\s+/).some((w) => kw.has(norm(w)));
  let best: { lines: string[]; roles: Role[]; cost: number } | null = null;
  const consider = (cuts: number[]) => {
    const parts: string[] = [];
    let a = 0;
    for (const b of [...cuts, k]) { parts.push(words.slice(a, b).join(' ')); a = b; }
    if (parts.some((t) => t.length > p.stack.maxCharsPerLine)) return;
    const roles = rolesForLines(parts.length);
    const caps = (r: Role) => !!p.lines.find((l) => l.role === r)?.caps;
    if (parts.some((t, i) => measure(caps(roles[i]) ? t.toUpperCase() : t, roles[i]) > maxW)) return;
    // Emphasis = line 2: penalise splits where another line scores higher (or holds the keyword).
    let emph = 0;
    if (parts.length >= 2) {
      const scores = parts.map((t) => lineScore(t, stop, counts));
      emph = Math.max(...scores) - scores[1];
      if (kw.size && !hasKw(parts[1]) && parts.some(hasKw)) emph += 20;
    }
    const cost = 100 * Math.abs(parts.length - target) + emph + Math.abs(parts[0].length - (parts[1]?.length ?? parts[0].length)) / 10;
    if (!best || cost < best.cost) best = { lines: parts, roles, cost };
  };
  for (let n = 1; n <= Math.min(p.stack.maxLines, k); n++) {
    if (n === 1) consider([]);
    else if (n === 2) for (let i = 1; i < k; i++) consider([i]);
    else for (let i = 1; i < k - 1; i++) for (let j = i + 1; j < k; j++) consider([i, j]);
  }
  return best ? { lines: (best as { lines: string[] }).lines, roles: (best as { roles: Role[] }).roles } : null;
}

/** Chunk a caption's words into stacks of wordsPerStack (e.g. 3–6), as evenly as possible. */
export function chunkWords(n: number, [, max]: [number, number]): number[] {
  if (n <= max) return [n];
  const k = Math.ceil(n / max);
  const base = Math.floor(n / k);
  return Array.from({ length: k }, (_, i) => base + (i < n % k ? 1 : 0));
}

/** Text of the number pop: the caption's numbers (with currency signs / units like k, %, lakh). */
export function numberText(text: string): string | null {
  const m = text.match(/[₹$€£]?\s?\d[\d,.]*(\s?(%|lakh|crore|kodi|cr|k|K|L)\b)?/);
  return m ? m[0].trim() : null;
}

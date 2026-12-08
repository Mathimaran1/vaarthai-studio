// Per-line animation edits of stacked captions (pure; each call site wraps one in a single undo step).
import { LINE_ANIM_PRESETS, STORY_POP, type LineAnim } from '../../../shared/lineAnim.ts';
import type { CaptionLine } from '../../../shared/stack.ts';
import type { Caption, Project } from '../types';

export type LineAnimPatch = { in?: LineAnim['in'] | null; out?: LineAnim['out'] | null; loop?: LineAnim['loop'] | null };

/** Merge a patch into a line's anim (null removes a part; an empty anim is removed). */
export function mergeAnim(a: LineAnim | undefined, patch: LineAnimPatch): LineAnim | undefined {
  const next: LineAnim = { ...a };
  for (const k of ['in', 'out', 'loop'] as const) {
    if (!(k in patch)) continue;
    const v = patch[k];
    if (v == null) delete next[k];
    else (next as Record<string, unknown>)[k] = { ...v };
  }
  return Object.keys(next).length ? next : undefined;
}

const withAnim = (l: CaptionLine, anim: LineAnim | undefined): CaptionLine => {
  const n = { ...l };
  if (anim) n.anim = anim; else delete n.anim;
  return n;
};

/** Patch line i's animation (all = every line of the caption). */
export function setLineAnim(c: Caption, i: number, patch: LineAnimPatch, all = false): Caption {
  if (!c.lines?.length) return c;
  return { ...c, lines: c.lines.map((l, k) => (all || k === i ? withAnim(l, mergeAnim(l.anim, patch)) : l)) };
}

/** Copy line i's animation to every line of the caption. */
export function sameForAllLines(c: Caption, i: number): Caption {
  const src = c.lines?.[i];
  if (!src) return c;
  return { ...c, lines: c.lines!.map((l) => withAnim(l, src.anim ? structuredClone(src.anim) : undefined)) };
}

/** One-click preset on every line of a caption (Out / Loop kept). "Story pop" clears per-line In and sets the caption's pop. */
export function applyAnimPreset(c: Caption, id: string): Caption {
  const pr = LINE_ANIM_PRESETS.find((x) => x.id === id);
  if (!pr || !c.lines?.length) return c;
  if (!pr.in) return { ...c, lineIn: { ...STORY_POP }, lines: c.lines.map((l) => withAnim(l, mergeAnim(l.anim, { in: null }))) };
  return {
    ...c,
    lines: c.lines.map((l, k) => withAnim(l, mergeAnim(l.anim, { in: { ...pr.in!, ...(pr.stagger ? { delay: +(k * pr.stagger).toFixed(3) } : {}) } }))),
  };
}

/** Which preset (if any) matches the caption's lines. */
export function presetOf(c: Caption): string | null {
  const ls = c.lines ?? [];
  if (!ls.length) return null;
  for (const pr of LINE_ANIM_PRESETS) {
    const ok = ls.every((l, k) => {
      const a = l.anim?.in;
      if (!pr.in) return !a && c.lineIn?.type === 'pop';
      const d = pr.stagger ? +(k * pr.stagger).toFixed(3) : 0;
      return !!a && a.type === pr.in.type && a.duration === pr.in.duration && (a.delay ?? 0) === d;
    });
    if (ok) return pr.id;
  }
  return null;
}

/** Copy this caption's line animations (+ its lineIn fallback) to every stacked caption, line by role, else by position. */
export function applyLineAnimToAll(p: Project, sourceId: string): Project {
  const src = p.captions.find((c) => c.id === sourceId);
  if (!src?.lines?.length) return p;
  const sl = src.lines;
  const pick = (l: CaptionLine, k: number) => (l.role && sl.find((x) => x.role === l.role)) || sl[Math.min(k, sl.length - 1)];
  return {
    ...p,
    captions: p.captions.map((c) => {
      if (c.id === sourceId || !c.stacked || !c.lines?.length) return c;
      const next: Caption = { ...c, lines: c.lines.map((l, k) => { const s = pick(l, k).anim; return withAnim(l, s ? structuredClone(s) : undefined); }) };
      if (src.lineIn) next.lineIn = { ...src.lineIn }; else delete next.lineIn;
      return next;
    }),
  };
}

// Normal styles vs stacked captions (pure; one `update` call = one undo step).
// - A normal caption style / premium preset picked for a stacked caption unstacks it first
//   (text keeps the line breaks, lines are kept for later).
// - Text tab font / size / colour on a stacked caption go to every line.
// - Stacked-look tiles: crop of the 9:16 frame around the stack, backdrop picked by contrast.

import { familyStyles, stackFamilies, type CaptionLine } from '../../../shared/stack.ts';
import type { Caption, Project } from '../types';
import { setCaptionText } from './projectOps';

export const isStacked = (c: Caption) => !!c.stacked && !!c.lines?.length;

/** Stacked -> normal caption: text = lines joined with "\n", placed where the stack was. Lines are kept. */
export function unstack(c: Caption): Caption {
  if (!isStacked(c)) return c;
  const ls = c.lines!;
  const text = ls.map((l) => l.text).join('\n');
  const base = text === c.text ? c : setCaptionText(c, text);
  const x = ls.reduce((a, l) => a + l.x, 0) / ls.length;
  const y = ls.reduce((a, l) => a + l.y, 0) / ls.length;
  return { ...base, stacked: false, x: +x.toFixed(4), y: +y.toFixed(4) };
}

/** Restyle captions (ids or all), unstacking stacked ones first. Returns how many were unstacked. */
export function restyleCaptions(p: Project, ids: string[] | 'all', fn: (c: Caption) => Caption): { project: Project; unstacked: number } {
  let unstacked = 0;
  const captions = p.captions.map((c) => {
    if (ids !== 'all' && !ids.includes(c.id)) return c;
    if (isStacked(c)) unstacked++;
    return fn(unstack(c));
  });
  return { project: { ...p, captions }, unstacked };
}

/** Toast suffix after a normal style was applied. */
export const unstackNote = (n: number) => (n ? ' (stacked look removed)' : '');

/** Bundled stack family for a font name ("Montserrat ExtraBold" -> Montserrat); Inter when none matches. */
export function stackFamily(font: string): string {
  return stackFamilies().filter((f) => font.toLowerCase().startsWith(f.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? 'Inter';
}

/** Nearest bundled weight / italic of a family (same italic preferred). */
export function nearestStyle(fam: string, weight: number, italic: boolean): { weight: number; italic: boolean } {
  const all = familyStyles(fam);
  if (!all.length) return { weight, italic };
  const same = all.filter((s) => s.italic === italic);
  const list = same.length ? same : all;
  return list.reduce((b, s) => (Math.abs(s.weight - weight) < Math.abs(b.weight - weight) ? s : b), list[0]);
}

export type StackPatch = { font?: string; italic?: boolean; size?: number; color?: string };

const maxSize = (ls: CaptionLine[]) => Math.max(1, ...ls.map((l) => l.size));

/** Scale line sizes by k; vertical gaps around the stack centre scale too (no overlap). */
function scaleLines(ls: CaptionLine[], k: number): CaptionLine[] {
  const cy = ls.reduce((a, l) => a + l.y, 0) / ls.length;
  return ls.map((l) => ({ ...l, size: Math.max(8, Math.round(l.size * k)), y: +(cy + (l.y - cy) * k).toFixed(4) }));
}

/** Text tab change on a stacked caption: font (each line: nearest weight / italic), size (proportional), colour to every line. */
export function patchStackedLines(c: Caption, patch: StackPatch): Caption {
  if (!isStacked(c)) return c;
  let ls = c.lines!;
  if (patch.font !== undefined || patch.italic !== undefined) {
    const fam = patch.font !== undefined ? stackFamily(patch.font) : undefined;
    ls = ls.map((l) => {
      const f = fam ?? l.fontFamily;
      const s = nearestStyle(f, l.weight, patch.italic ?? !!l.italic);
      return { ...l, fontFamily: f, weight: s.weight, italic: s.italic || undefined };
    });
  }
  if (patch.size !== undefined && patch.size > 0) ls = scaleLines(ls, patch.size / maxSize(ls));
  // A picked colour replaces a gradient fill (premium looks); keyword marks keep their own colour.
  if (patch.color !== undefined) ls = ls.map((l) => ({ ...l, color: patch.color!, fill: undefined }));
  return { ...c, lines: ls };
}

/**
 * Text tab colour for any caption: stacked = every line (gradient fills replaced, keyword marks kept);
 * premium = the preset's main fill becomes this solid colour (keyword / top-line colours stay); simple = style colour.
 */
export function setCaptionColor(c: Caption, hex: string): Caption {
  const next = isStacked(c) ? patchStackedLines(c, { color: hex }) : c;
  const pm = c.style.premium;
  return { ...next, style: { ...c.style, color: hex, ...(pm ? { premium: { ...pm, fill: { type: 'solid' as const, color: hex } } } : {}) } };
}

/** Size shown in the Text tab for a stacked caption (biggest line). */
export const stackedSize = (c: Caption) => (isStacked(c) ? maxSize(c.lines!) : c.style.size);

export type StackSection = 'font' | 'size' | 'colour';

/** Text tab "Apply to all": font / size / colour of the source go to every line of every stacked caption. */
export function applyStackedToAll(p: Project, sourceId: string, sections: StackSection[]): Project {
  const src = p.captions.find((c) => c.id === sourceId);
  if (!src) return p;
  const has = (s: StackSection) => sections.includes(s);
  return {
    ...p,
    captions: p.captions.map((c) => {
      if (c.id === sourceId || !isStacked(c)) return c;
      if (!isStacked(src)) {
        return patchStackedLines(c, {
          ...(has('font') ? { font: src.style.font, italic: !!src.style.italic } : {}),
          ...(has('size') ? { size: src.style.size } : {}),
          ...(has('colour') ? { color: src.style.color } : {}),
        });
      }
      // Stacked source: line by line (same role, else same index, else the last line).
      const sl = src.lines!;
      const from = (l: CaptionLine, i: number) => (l.role && sl.find((x) => x.role === l.role)) || sl[Math.min(i, sl.length - 1)];
      let ls = c.lines!.map((l, i) => {
        const s = from(l, i);
        return {
          ...l,
          ...(has('font') ? { fontFamily: s.fontFamily, weight: s.weight, italic: s.italic } : {}),
          ...(has('colour') ? { color: s.color, fill: s.fill ? structuredClone(s.fill) : undefined } : {}),
        };
      });
      if (has('size')) {
        const before = maxSize(ls);
        ls = ls.map((l, i) => ({ ...l, size: from(l, i).size }));
        const k = maxSize(ls) / before;
        const cy = ls.reduce((a, l) => a + l.y, 0) / ls.length;
        ls = ls.map((l) => ({ ...l, y: +(cy + (l.y - cy) * k).toFixed(4) }));
      }
      return { ...c, lines: ls };
    }),
  };
}

// ---- Stacked-look tiles ------------------------------------------------------------------

type Box = { x: number; y: number; w: number; h: number };

/**
 * Crop (frame px) around the stack bounds b: the stack fills `fill` of the crop width, crop has
 * aspect w/h = `aspect`; widened when the stack is too tall. Centred on the stack.
 */
export function tileCrop(b: Box, aspect = 4 / 3, fill = 0.85): Box {
  const pad = 1.12; // vertical room for shadows
  let w = Math.max(1, b.w / fill);
  let h = w / aspect;
  if (b.h * pad > h) { h = b.h * pad; w = h * aspect; }
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function lum(hex: string): number {
  const m = /^#?([0-9a-f]{6})/i.exec(hex);
  const n = parseInt(m ? m[1] : 'ffffff', 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
/** WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export const BACKDROPS = {
  light: ['#93A491', '#6f8270'],
  dark: ['#3d4a3e', '#1f2720'],
} as const;

/** A stroke of >= 2 px that contrasts with the fill (>= 3:1) makes a line read on any backdrop. */
const readsAnywhere = (l: { color: string; stroke?: { width: number; color?: string } }) =>
  !!l.stroke && l.stroke.width >= 2 && !!l.stroke.color && contrast(l.color, l.stroke.color) >= 3;

/** Backdrop with the better worst-case contrast for the line fills (lines with a thick contrasting stroke are skipped). */
export function pickBackdrop(lines: { color: string; stroke?: { width: number; color?: string } }[]): keyof typeof BACKDROPS {
  const fills = lines.filter((l) => !readsAnywhere(l)).map((l) => l.color);
  if (!fills.length) return 'light';
  const worstOn = (c: string, bg: readonly string[]) => Math.min(...bg.map((g) => contrast(c, g)));
  // A mid-tone accent (Story's red) reaches 3:1 on neither backdrop, so the choice can't help it:
  // decide on the other fills (all fills when every one is like that).
  const helped = fills.filter((c) => Math.max(worstOn(c, BACKDROPS.light), worstOn(c, BACKDROPS.dark)) >= 3);
  const cols = helped.length ? helped : fills;
  const worst = (bg: readonly string[]) => Math.min(...cols.map((c) => worstOn(c, bg)));
  return worst(BACKDROPS.dark) > worst(BACKDROPS.light) ? 'dark' : 'light';
}

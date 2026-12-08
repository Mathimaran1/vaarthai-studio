// Premium caption -> stacked lines (pure). Shared by the editor ("Show line by line") and the render tests, so a
// converted premium caption is drawn by shared/stack.ts with the premium look: small top line / big main line,
// gradient fill, glow, shadows, stroke, caps, letter spacing, tilt, keyword colour and spoken-word pill.
// Units: line units (frame with the short side = 1080), W x H = that frame.

import type { LineInType } from './lineAnim.ts';
import type { Preset } from './premiumPresets.ts';
import { MAX_LINES, type CaptionLine } from './stack.ts';

type Look = Omit<CaptionLine, 'text' | 'x' | 'y'>;
/** The caption fields used (a project Caption fits). */
export type PremiumSource = {
  text: string; x: number; y: number; maxWidth: number;
  words?: { emphasis?: boolean }[];
  style: { align?: 'left' | 'center' | 'right'; premium?: Preset };
};

/** "rgba(0,0,0,0.55)" / "#rrggbb(aa)" -> hex + opacity. */
export function splitColor(s: string): { hex: string; a: number } {
  const m = /^rgba?\(([^)]+)\)/i.exec((s ?? '').trim());
  if (m) {
    const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
    return { hex: '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(+v || 0))).toString(16).padStart(2, '0')).join(''), a: +a };
  }
  const h = /^#?([0-9a-f]{6})([0-9a-f]{2})?/i.exec(s ?? '');
  return h ? { hex: `#${h[1]}`, a: h[2] ? parseInt(h[2], 16) / 255 : 1 } : { hex: '#000000', a: 1 };
}

/** Closest per-line entrance for each premium entrance. */
const LINE_ENTRANCE: Partial<Record<Preset['entrance']['type'], LineInType>> = {
  'spring-pop': 'pop', 'fade-up': 'fade', 'blur-in': 'blur', slide: 'slideRight', bounce: 'drop', letters: 'blur', rise: 'slideUp', type: 'typewriter',
};

/**
 * Lines that draw a premium caption the way the premium renderer lays it out: duo looks = small top line (duo font,
 * size, colour) + big main line; others = manual lines, else one line, else a balanced 2-line split. Each line keeps the
 * preset's font, size, gradient / solid fill, stroke, shadows, glow, caps, letter spacing and tilt; the keyword gets its
 * colour as a word mark, the spoken word its pill (box) or colour. Both lines shrink by the same factor to fit the width.
 */
export function premiumLines(c: PremiumSource, W: number, H: number, measure: (l: CaptionLine) => number): CaptionLine[] {
  const pm = c.style.premium!;
  const size0 = (pm.sizePctOfWidth / 100) * W;
  const maxW = Math.max(0.1, c.maxWidth) * W;
  const words = c.text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const manual = c.text.split('\n').map((l) => l.split(/\s+/).filter(Boolean).length).filter((n) => n > 0);
  const duo = pm.layout === 'duo' && pm.duo ? pm.duo : null;
  const hero = pm.layout === 'hero' && pm.duo ? pm.duo : null;
  const small = duo ?? hero;
  const head = duo ? Math.min(words.length, manual.length > 1 ? manual[0] : Math.ceil(words.length * (duo.share ?? 0.6))) : 0;
  const labelCount = duo && !duo.below ? head : 0;
  let big = -1;
  if (hero) {
    big = (c.words ?? []).findIndex((w, i) => i < words.length && w.emphasis);
    if (big < 0) big = words.reduce((b, w, i) => (w.length > words[b].length ? i : b), 0);
  }
  let kw = -1;
  if (pm.keyword) {
    kw = (c.words ?? []).findIndex((w, i) => i < words.length && w.emphasis);
    if (kw < 0 && words.length > 1) kw = words.reduce((b, w, i) => (w.length > words[b].length ? i : b), 0);
    if (kw < labelCount) kw = -1; // the duo top line never shows the keyword (as in the premium renderer)
  }
  const shadowFields = (s: number): Partial<CaptionLine> => {
    const list = (pm.shadows ?? []).map((x) => {
      const { hex, a } = splitColor(x.color);
      return { blur: +(x.blur * s).toFixed(2), x: +(x.x * s).toFixed(2), y: +(x.y * s).toFixed(2), opacity: +a.toFixed(3), color: hex };
    });
    return list.length > 1 ? { shadows: list } : list.length ? { shadow: list[0] } : {};
  };
  const stops = pm.fill.type === 'gradient' ? pm.fill.stops : null;
  const base = { width: c.maxWidth, align: c.style.align ?? 'center', ...(pm.rotateDeg ? { rotation: pm.rotateDeg } : {}) } as const;
  const strokeAt = (s: number) => (pm.stroke && pm.stroke.widthEm > 0 ? { stroke: { width: +(pm.stroke.widthEm * s).toFixed(2), color: pm.stroke.color } } : {});
  const mainLook = (s: number): Look => ({
    ...base, fontFamily: pm.font, weight: pm.weight, italic: pm.italic || undefined, uppercase: pm.case === 'upper' || undefined,
    size: s, letterSpacing: +(pm.tracking * s).toFixed(2),
    color: stops ? stops[Math.floor(stops.length / 2)][1] : (pm.fill as { color: string }).color,
    ...(stops ? { fill: { type: 'gradient' as const, stops: structuredClone(stops), angle: 90 } } : {}),
    ...strokeAt(s), ...shadowFields(s),
    ...(pm.glow ? { glow: { color: pm.glow.color, layers: pm.glow.layers.map((r) => +(r * s).toFixed(2)) } } : {}),
  });
  const labelLook = (s: number): Look => ({
    ...base, fontFamily: small!.font, weight: small!.weight, italic: small!.italic || undefined,
    uppercase: (hero ? pm.case === 'upper' : !small!.keepCase) || undefined,
    size: s, letterSpacing: +(small!.tracking * s).toFixed(2), color: small!.color, ...shadowFields(s),
    // Same heavier edge on small lines as the premium renderer.
    ...(pm.stroke && pm.stroke.widthEm > 0 ? { stroke: { width: +(pm.stroke.widthEm * s * 1.9).toFixed(2), color: pm.stroke.color } } : {}),
  });
  // Word groups [from, to) as the premium renderer breaks them.
  type G = { from: number; to: number; label: boolean };
  let groups: G[];
  const textOf = (g: G) => words.slice(g.from, g.to).join(' ');
  const widthOf = (g: G, k = 1) => measure({ ...(g.label ? labelLook(size0 * small!.sizeMul * k) : mainLook(size0 * k)), text: textOf(g), x: 0.5, y: 0.5 });
  if (duo) groups = [{ from: 0, to: head, label: !duo.below }, { from: head, to: words.length, label: !!duo.below }];
  else if (hero) groups = [{ from: 0, to: big, label: true }, { from: big, to: big + 1, label: false }, { from: big + 1, to: words.length, label: true }];
  else if (manual.length > 1) {
    let k = 0;
    groups = manual.map((n) => ({ from: k, to: (k += n), label: false }));
    if (groups.length > MAX_LINES) groups = [...groups.slice(0, MAX_LINES - 1), { from: groups[MAX_LINES - 1].from, to: words.length, label: false }];
  } else {
    const all = { from: 0, to: words.length, label: false };
    if (words.length < 2 || widthOf(all) <= maxW) groups = [all];
    else {
      let best = 1, bestW = Infinity;
      for (let k = 1; k < words.length; k++) {
        const m = Math.max(widthOf({ from: 0, to: k, label: false }), widthOf({ from: k, to: words.length, label: false }));
        if (m < bestW) { bestW = m; best = k; }
      }
      groups = [{ from: 0, to: best, label: false }, { from: best, to: words.length, label: false }];
    }
  }
  groups = groups.filter((g) => g.to > g.from);
  const widest = Math.max(...groups.map((g) => widthOf(g)));
  const k = widest > maxW ? maxW / widest : 1; // shrink every line by the same factor (never cut a word)
  const looks = groups.map((g) => (g.label ? labelLook(+(size0 * small!.sizeMul * k).toFixed(1)) : mainLook(+(size0 * k).toFixed(1))));
  const heights = looks.map((l) => l.size * 1.18);
  let top = c.y * H - heights.reduce((a, b) => a + b, 0) / 2;
  const activeBox = pm.active.pill ? { color: pm.active.pill.color, text: pm.active.pill.text }
    : pm.active.color ? { color: '', text: pm.active.color } : undefined;
  // Hero: small lines sit on the big word's left (above) and right (below) edges.
  const heroW = hero ? widthOf(groups.find((g) => !g.label)!) * k : 0;
  const entrance = LINE_ENTRANCE[pm.entrance.type];
  const loop = pm.loop === 'jitter' ? 'shake' as const : pm.loop === 'wave' ? 'float' as const : null;
  const anim = entrance || loop
    ? { anim: { ...(entrance ? { in: { type: entrance, duration: 0.35 } } : {}), ...(loop ? { loop: { type: loop } } : {}) } }
    : {};
  return groups.map((g, i) => {
    const y = (top + heights[i] / 2) / H;
    top += heights[i];
    const marks = kw >= g.from && kw < g.to && pm.keyword?.color ? [{ from: kw - g.from, to: kw - g.from, color: pm.keyword.color }] : [];
    // Boxed looks and the hero's tag become a box behind the line's words.
    const boxed = hero && pm.tag && g.label && g.from > big ? { color: pm.tag.text, box: pm.tag.color }
      : pm.box ? { box: pm.box.color }
        : pm.mark?.type === 'select' ? { box: pm.mark.color } : null;
    if (boxed) marks.splice(0, marks.length, { from: 0, to: g.to - g.from - 1, ...boxed } as never);
    let x = c.x;
    if (hero && g.label) {
      const lw = widthOf(g) * k;
      if (lw < heroW) x = +(c.x + ((g.from < big ? -1 : 1) * (heroW - lw)) / 2 / W).toFixed(4);
    }
    return {
      ...looks[i], ...anim, text: textOf(g), x, y: +y.toFixed(4),
      ...(marks.length ? { marks } : {}), ...(activeBox && !g.label ? { activeBox: { ...activeBox } } : {}),
    } as CaptionLine;
  });
}


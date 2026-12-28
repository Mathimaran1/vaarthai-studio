import { describe, expect, it } from 'vitest';
import { BLUR_FROM, SLIDE_EM, lineFrame, type LineAnim, type LineInType, type LineLoopType, type LineOutType } from '../../../shared/lineAnim.ts';
import { lineAppear, lineDelay, minLineShow, type StackCaption } from '../../../shared/stack.ts';
import { undo, useProjectStore } from '../store/projectStore';
import { emptyProject, newCaption } from './projectOps';
import { BUILTIN_PRESETS } from './presets';
import { lineByLine, makeStacked } from './stackOps';
import { applyAnimPreset, applyLineAnimToAll, presetOf, setLineAnim } from './lineAnimOps';
import { previewStart, previewStep } from './previewRange';
import { PREMIUM_PRESETS } from '../../../shared/premiumPresets.ts';
import type { Caption } from '../types';

const m = { em: 100, H: 1920, px: 1 };
const at = (a: LineAnim, lt: number, left = 3) => lineFrame(a, undefined, lt, left, m);
const inA = (type: LineInType, duration = 0.4): LineAnim => ({ in: { type, duration } });

describe('line In animations (start / middle / end)', () => {
  it('fade, pop, zoom, blur', () => {
    expect(at(inA('fade'), 0).alpha).toBe(0);
    expect(at(inA('fade'), 0.2).alpha).toBeCloseTo(0.5);
    expect(at(inA('fade'), 0.4).alpha).toBe(1);
    expect(at(inA('pop'), 0).scale).toBeCloseTo(1.06);
    expect(at(inA('pop'), 0.2).scale).toBeCloseTo(1 + 0.06 * 0.125);
    expect(at(inA('pop'), 0.4).scale).toBe(1);
    expect(at(inA('zoom'), 0).scale).toBeCloseTo(0.6);
    expect(at(inA('zoom'), 0.2).scale).toBeCloseTo(0.6 + 0.4 * 0.875);
    expect(at(inA('zoom'), 0.4).scale).toBe(1);
    expect(at(inA('blur'), 0).blur).toBe(BLUR_FROM);
    expect(at(inA('blur'), 0.2).blur).toBeCloseTo(BLUR_FROM * 0.125);
    expect(at(inA('blur'), 0.4).blur).toBe(0);
  });
  it('slides move from the side named opposite to their direction, and end in place', () => {
    const D = SLIDE_EM * m.em;
    expect(at(inA('slideUp'), 0).dy).toBeCloseTo(D);
    expect(at(inA('slideDown'), 0).dy).toBeCloseTo(-D);
    expect(at(inA('slideLeft'), 0).dx).toBeCloseTo(D);
    expect(at(inA('slideRight'), 0).dx).toBeCloseTo(-D);
    expect(at(inA('slideUp'), 0.2).dy).toBeCloseTo(D * 0.125);
    for (const t of ['slideUp', 'slideDown', 'slideLeft', 'slideRight'] as const) {
      const f = at(inA(t), 0.4);
      expect(f.dx === 0 && f.dy === 0 && f.alpha === 1).toBe(true);
    }
  });
  it('drop comes from above, bounces past the rest point, lands; typewriter / wipe reveal left to right; none = shown', () => {
    expect(at(inA('drop'), 0).dy).toBeLessThan(-50);
    expect(Math.min(...[0.25, 0.3, 0.35].map((t) => -at(inA('drop'), t).dy))).toBeLessThan(0); // overshoot below
    expect(at(inA('drop'), 0.4).dy).toBe(0);
    expect(at(inA('typewriter'), 0).reveal).toEqual({ kind: 'chars', f: 0 });
    expect(at(inA('typewriter'), 0.2).reveal!.f).toBeCloseTo(0.5);
    expect(at(inA('typewriter'), 0.4).reveal!.f).toBe(1);
    expect(at(inA('wipe'), 0.2).reveal!.f).toBeCloseTo(0.875);
    expect(at(inA('wipe'), 0.4).reveal!.f).toBe(1);
    expect(at(inA('none'), 0)).toMatchObject({ alpha: 1, scale: 1, dx: 0, dy: 0 });
  });
  it('In is clamped to finish before the caption end (and before the Out)', () => {
    expect(at(inA('fade', 1), 0.3, 0.3).alpha).toBe(1); // 0.3 s left: done at 0.3
    const a: LineAnim = { in: { type: 'fade', duration: 1 }, out: { type: 'fade', duration: 0.2 } };
    expect(at(a, 0.4, 0.6).alpha).toBeCloseTo(1); // in done at 0.6 - 0.2
  });
  it('no anim = the caption lineIn fallback (old captions unchanged)', () => {
    expect(lineFrame(undefined, { type: 'pop', duration: 0.1, scaleFrom: 1.06 }, 0, 3, m).scale).toBeCloseTo(1.06);
    expect(lineFrame(undefined, undefined, 0.06, 3, m).alpha).toBeCloseTo(0.5); // fade 0.12 s
  });
});

describe('line Out and Loop', () => {
  const out = (type: LineOutType): LineAnim => ({ in: { type: 'none', duration: 0.1 }, out: { type, duration: 0.4 } });
  it('Out starts duration before the end and ends exactly at the caption end', () => {
    for (const t of ['fade', 'slideUp', 'popOut'] as const) {
      expect(at(out(t), 2.6).alpha).toBeCloseTo(1);
      expect(at(out(t), 2.8).alpha).toBeCloseTo(0.5);
      expect(at(out(t), 3).alpha).toBe(0);
    }
    expect(at(out('slideUp'), 3).dy).toBeCloseTo(-SLIDE_EM * m.em);
    expect(at(out('popOut'), 3).scale).toBeCloseTo(0.6);
    expect(at(out('none'), 2.99).alpha).toBe(1);
  });
  it('loops: pulse 1 -> 1.04, shake small, float ±1 % of the height', () => {
    const lp = (type: LineLoopType, t: number) => at({ in: { type: 'none', duration: 0.1 }, loop: { type } }, t);
    expect(lp('pulse', 0).scale).toBeCloseTo(1);
    expect(lp('pulse', 0.4).scale).toBeCloseTo(1.04);
    expect(lp('pulse', 0.8).scale).toBeCloseTo(1);
    expect(Math.abs(lp('shake', 1 / 36).dx)).toBeCloseTo(3);
    expect(lp('float', 0.5).dy).toBeCloseTo(0.01 * m.H);
    expect(lp('float', 1).dy).toBeCloseTo(0);
    expect(lp('none', 0.5)).toMatchObject({ scale: 1, dx: 0, dy: 0 });
  });
});

describe('line delay', () => {
  const sc = (delay: number): StackCaption => ({
    start: 0, end: 3, lineTiming: 'together',
    lines: ['a b', 'c d'].map((text) => ({ text, fontFamily: 'Inter', size: 60, weight: 700, letterSpacing: 0, color: '#fff', x: 0.5, y: 0.5, width: 0.9, align: 'center' as const, anim: { in: { type: 'fade' as const, duration: 0.2, delay } } })),
  });
  it('adds to the appear time, kept inside the caption', () => {
    expect(lineAppear(sc(0.5), 1)).toBeCloseTo(lineDelay(sc(0.5), 1) + 0.5);
    const c = { ...sc(1), end: 1 };
    expect(lineAppear(c, 1)).toBeCloseTo(1 - minLineShow(c));
  });
});

const cap = (text: string): Caption => makeStacked({ ...newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, text, 3) }, '9:16');

describe('Animation tab ops', () => {
  it('presets apply to every line; Slide up stagger staggers 0.08 s', () => {
    const c = applyAnimPreset(cap('one two\nthree four\nfive six'), 'slideStagger');
    expect(c.lines!.map((l) => l.anim?.in?.delay ?? 0)).toEqual([0, 0.08, 0.16]);
    expect(presetOf(c)).toBe('slideStagger');
    const s = applyAnimPreset(c, 'story');
    expect(s.lines!.every((l) => !l.anim) && s.lineIn?.type === 'pop').toBe(true);
    expect(presetOf(s)).toBe('story');
  });
  it('"Apply to all captions" copies by position to every stacked caption in one undo step', () => {
    const a = setLineAnim(cap('one two\nthree four'), 1, { in: { type: 'drop', duration: 0.4 }, loop: { type: 'pulse' } });
    const b = cap('x y\nz w\nq r');
    const plain = { ...newCaption(4, '9:16', { ...BUILTIN_PRESETS.Bold }, 'plain', 5) };
    useProjectStore.getState().load({ ...emptyProject('t', 't', '9:16'), captions: [a, b, plain] });
    useProjectStore.temporal.getState().clear();
    useProjectStore.getState().update((p) => applyLineAnimToAll(p, a.id));
    const after = useProjectStore.getState().project!.captions;
    expect(after[1].lines!.map((l) => l.anim?.in?.type)).toEqual([undefined, 'drop', 'drop']);
    expect(after[1].lines![1].anim?.loop?.type).toBe('pulse');
    expect(after[2].lines?.[0]?.anim).toBeUndefined();
    expect(useProjectStore.temporal.getState().pastStates.length).toBe(1);
    undo();
    expect(useProjectStore.getState().project!.captions[1].lines!.every((l) => !l.anim)).toBe(true);
  });
});

describe('Animation tab: split + per-line edits + auto-preview', () => {
  it('"Split into lines and animate" on a premium caption: stacked, premium look, one by one, one undo step', () => {
    const base = newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, 'ORU KAALATHULA\nOORODA TOP-LA IRUNDHA', 3);
    const prem: Caption = { ...base, maxWidth: 0.9, style: { ...base.style, premium: structuredClone(PREMIUM_PRESETS.find((p) => p.id === 'viral')!) } };
    useProjectStore.getState().load({ ...emptyProject('t', 't', '9:16'), captions: [prem] });
    useProjectStore.temporal.getState().clear();
    useProjectStore.getState().updateCaption(prem.id, (c) => lineByLine(c, '9:16'));
    const c = useProjectStore.getState().project!.captions[0];
    expect(c.stacked && c.lines!.length === 2).toBe(true);
    expect(c.lineTiming).toBe('onebyone');
    expect(c.lines![1].fill?.type).toBe('gradient');
    expect(useProjectStore.temporal.getState().pastStates.length).toBe(1);
  });
  it('changing a line In type writes only that line, or every line with "Same for all lines"', () => {
    const c = cap('one two\nthree four\nfive six');
    const one = setLineAnim(c, 1, { in: { type: 'slideUp', duration: 0.3 } });
    expect(one.lines!.map((l) => l.anim?.in?.type)).toEqual([undefined, 'slideUp', undefined]);
    const all = setLineAnim(c, 1, { in: { type: 'drop', duration: 0.3 } }, true);
    expect(all.lines!.map((l) => l.anim?.in?.type)).toEqual(['drop', 'drop', 'drop']);
  });
  it('auto-preview plays from the caption start and returns to the previous playhead after its end', () => {
    const s = previewStart({ time: 7, playing: false, previewRange: null }, 2, 4);
    expect(s).toMatchObject({ time: 2, playing: true, previewRange: { end: 4, back: 7 } });
    // A second change mid-preview keeps the original playhead.
    expect(previewStart({ time: 3, playing: true, previewRange: s.previewRange }, 2, 4).previewRange.back).toBe(7);
    expect(previewStep(s.previewRange, 3.9)).toBeNull();
    expect(previewStep(s.previewRange, 4)).toEqual({ time: 7, playing: false, previewRange: null });
    expect(previewStep(null, 100)).toBeNull();
  });
});

describe('reference reel 2 line entrances', () => {
  const m = { em: 100, H: 1920, px: 1 };
  it('Rise + blur starts low, big and blurred, ends in place', async () => {
    const { RISE_EM, RISE_SCALE } = await import('../../../shared/lineAnim.ts');
    const a: LineAnim = { in: { type: 'blurRise', duration: 0.15 } };
    const s = lineFrame(a, undefined, 0, 2, m);
    expect(s.dy).toBeCloseTo(RISE_EM * 100);
    expect(s.scale).toBeCloseTo(RISE_SCALE);
    expect(s.blur).toBeCloseTo(BLUR_FROM);
    const e = lineFrame(a, undefined, 0.15, 2, m);
    expect([e.dy, e.blur, e.scale, e.alpha]).toEqual([0, 0, 1, 1]);
    expect(lineFrame(a, undefined, 0.05, 2, m)).toEqual(lineFrame(a, undefined, 0.05, 2, m)); // pure function of time
  });
  it('Letters rise: letters start left to right and all end in place', async () => {
    const { letterFrame } = await import('../../../shared/lineAnim.ts');
    const a: LineAnim = { in: { type: 'letters', duration: 0.4 } };
    expect(lineFrame(a, undefined, 0.2, 2, m).letters).toBeCloseTo(0.5);
    const n = 6;
    const mid = Array.from({ length: n }, (_, i) => letterFrame(0.5, i, n, 100, 1));
    for (let i = 1; i < n; i++) expect(mid[i].alpha).toBeLessThanOrEqual(mid[i - 1].alpha);
    expect(mid[0].alpha).toBe(1);
    expect(mid[n - 1].alpha).toBe(0);
    for (let i = 0; i < n; i++) expect(letterFrame(1, i, n, 100, 1)).toEqual({ alpha: 1, scale: 1, dy: 0, blur: 0 });
  });
});

describe('camera-like loops (Drift, Camera push)', () => {
  const cam = (loop: LineAnim['loop'], lt: number, ct: number, ox = 0, oy = 0) =>
    lineFrame({ loop }, undefined, lt, 10, { ...m, ct, ox, oy });
  it('drift: constant speed in the chosen direction + zoom per second', () => {
    const f1 = cam({ type: 'drift', dir: 'up', speed: 20, zoom: 0 }, 1, 1), f2 = cam({ type: 'drift', dir: 'up', speed: 20, zoom: 0 }, 2, 2);
    expect(f1.dy).toBeCloseTo(-20); expect(f2.dy).toBeCloseTo(-40); expect(f1.dx).toBeCloseTo(0);
    expect(cam({ type: 'drift', dir: 'left', speed: 10, zoom: 0 }, 1.5, 1.5).dx).toBeCloseTo(-15);
    expect(cam({ type: 'drift', dir: 'right', speed: 10, zoom: 3 }, 2, 2).scale).toBeCloseTo(1.06);
    expect(cam({ type: 'drift' }, 1, 1).dy).toBeCloseTo(-15); // defaults: up 15 px/s, +3 %/s
  });
  it('push: eased zoom by amount over duration, then still; scales around the frame centre', () => {
    const p = { type: 'push' as const, amount: 10, duration: 0.8 };
    expect(cam(p, 0, 0).scale).toBeCloseTo(1);
    const mid = cam(p, 0.4, 0.4).scale;
    expect(mid).toBeGreaterThan(1.05); expect(mid).toBeLessThan(1.1); // ease-out: past half way at half time
    expect(cam(p, 0.8, 0.8).scale).toBeCloseTo(1.1);
    expect(cam(p, 3, 3).scale).toBeCloseTo(1.1);
    const off = cam(p, 1, 1, 0, 400); // line 400 px below the centre moves down 10 % of that
    expect(off.dy).toBeCloseTo(40);
  });
  it('every line of a block shares the caption phase (ct), not its own appear time', () => {
    const p = { type: 'push' as const, amount: 12, duration: 0.8 };
    expect(cam(p, 0.1, 0.5).scale).toBeCloseTo(cam(p, 0.5, 0.5).scale);
    expect(cam({ type: 'drift' }, 0.0, 1).dy).toBeCloseTo(cam({ type: 'drift' }, 1, 1).dy);
  });
  it('seek-safe: same value for any time order, linear in time for drift', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 200; k++) {
      const speed = rnd() * 80, t1 = rnd() * 9, t2 = rnd() * 9, dir = (['up', 'down', 'left', 'right'] as const)[k % 4];
      const lp = { type: 'drift' as const, dir, speed, zoom: 0 };
      const a = cam(lp, t1, t1), b = cam(lp, t2, t2);
      expect(Math.hypot(b.dx - a.dx, b.dy - a.dy)).toBeCloseTo(speed * Math.abs(t2 - t1), 6);
      expect(cam(lp, t1, t1)).toEqual(a);
    }
  });
  it('old loop types unchanged', () => {
    expect(at({ loop: { type: 'float' } }, 0.5).dy).toBeCloseTo(0.01 * 1920);
    expect(at({ loop: { type: 'pulse' } }, 0.4).scale).toBeCloseTo(1.04);
  });
});

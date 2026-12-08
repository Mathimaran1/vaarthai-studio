import { describe, expect, it } from 'vitest';
import { PREMIUM_PRESETS } from '../../../shared/premiumPresets.ts';
import type { CaptionLine } from '../../../shared/stack.ts';
import { newCaption } from './projectOps';
import { BUILTIN_PRESETS } from './presets';
import { axisLock, captionPos, lineByLine, nudgeCaptionPx, restyleLines, setCaptionPos, setLine, setLinesProp } from './stackOps';
import { patchStackedLines, setCaptionColor } from './stackStyle';
import { parseNumber } from '../components/NumberField';
import type { Caption } from '../types';

const measure = (l: CaptionLine) => l.text.length * l.size * 0.6; // deterministic width
const viral = () => structuredClone(PREMIUM_PRESETS.find((p) => p.id === 'viral')!);
const premiumCap = (text: string, preset = viral()): Caption => {
  const c = newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, text, 3);
  return { ...c, maxWidth: 0.9, style: { ...c.style, premium: preset } };
};

describe('premium caption -> line by line keeps the look', () => {
  it('Viral: small white top line + big yellow-gradient main line, glow, shadow, caps, italic', () => {
    const c = lineByLine(premiumCap('ORU KAALATHULA\nOORODA TOP-LA IRUNDHA'), '9:16', measure);
    const [top, main] = c.lines!;
    expect(c.stacked).toBe(true);
    expect(c.lines!.map((l) => l.text)).toEqual(['ORU KAALATHULA', 'OORODA TOP-LA IRUNDHA']);
    expect(top.color).toBe('#ffffff');
    expect(top.fill).toBeUndefined();
    expect(top.size / main.size).toBeCloseTo(0.48, 2);
    expect(main.fill?.type).toBe('gradient');
    expect(main.fill!.stops.map((s) => s[1])).toEqual(['#fff7b0', '#ffd400', '#ffae00']);
    expect(main.glow?.layers.length).toBe(2);
    expect(main.shadow?.opacity).toBeCloseTo(0.55);
    expect(c.lines!.every((l) => l.uppercase && l.italic && l.fontFamily === 'Montserrat' && l.weight === 900)).toBe(true);
    expect(c.lineTiming).toBe('onebyone');
  });

  it('keyword colour and spoken-word pill carry over as word marks / activeBox', () => {
    const editorial = structuredClone(PREMIUM_PRESETS.find((p) => p.id === 'editorial')!);
    const c = lineByLine(premiumCap('grow your startup', editorial), '9:16', measure);
    const marks = c.lines!.flatMap((l) => l.marks ?? []);
    expect(marks).toEqual([{ from: 2, to: 2, color: editorial.keyword!.color }]); // longest word
    const spot = lineByLine(premiumCap('hello there', structuredClone(PREMIUM_PRESETS[0])), '9:16', measure);
    expect(spot.lines![0].activeBox).toEqual({ color: '#3ee0b5', text: '#062a20' });
  });

  it('Reset to caption style rebuilds old white lines with the premium look', () => {
    const old = { ...premiumCap('ORU KAALATHULA\nOORODA TOP-LA IRUNDHA'), stacked: true, lineTiming: 'together' as const };
    old.lines = old.text.split('\n').map((text, i) => ({ text, fontFamily: 'Montserrat', size: 124, weight: 900, italic: true, letterSpacing: 0, color: '#ffffff', x: 0.5, y: 0.6 + i * 0.07, width: 0.9, align: 'center' as const }));
    const r = restyleLines(old, '9:16', measure);
    expect(r.lines![1].fill?.type).toBe('gradient');
    expect(r.lines![0].size).toBeLessThan(r.lines![1].size);
    expect(r.lineTiming).toBe('together');
  });
});

describe('caption colour (Text tab / Lines tab)', () => {
  it('premium: the colour replaces the main fill, keyword colour stays', () => {
    const ed = structuredClone(PREMIUM_PRESETS.find((p) => p.id === 'editorial')!);
    const c = setCaptionColor(premiumCap('a b', ed), '#ff0000');
    expect(c.style.premium!.fill).toEqual({ type: 'solid', color: '#ff0000' });
    expect(c.style.premium!.keyword!.color).toBe(ed.keyword!.color);
    expect(c.style.color).toBe('#ff0000');
    const v = setCaptionColor(premiumCap('a b'), '#00ff00'); // gradient preset
    expect(v.style.premium!.fill).toEqual({ type: 'solid', color: '#00ff00' });
  });

  it('simple style: style colour', () => {
    const c = newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, 'hello', 3);
    expect(setCaptionColor(c, '#123456').style.color).toBe('#123456');
  });

  it('stacked: every line gets the colour, gradient fills removed, keyword marks kept', () => {
    const c = lineByLine(premiumCap('grow your startup', structuredClone(PREMIUM_PRESETS.find((p) => p.id === 'golden')!)), '9:16', measure);
    expect(c.lines!.some((l) => l.fill)).toBe(true);
    const r = setCaptionColor({ ...c, lines: c.lines!.map((l) => ({ ...l, marks: [{ from: 0, to: 0, color: '#00ff00' }] })) }, '#ff00ff');
    expect(r.lines!.every((l) => l.color === '#ff00ff' && !l.fill && l.marks?.[0].color === '#00ff00')).toBe(true);
    expect(patchStackedLines(c, { color: '#010101' }).lines!.every((l) => !l.fill)).toBe(true);
  });

  it('Lines tab colour on one line clears that line\'s gradient only', () => {
    const c = lineByLine(premiumCap('ORU KAALATHULA\nOORODA TOP-LA IRUNDHA'), '9:16', measure);
    const r = setLine(c, 1, { color: '#00ffff', fill: undefined });
    expect(r.lines![1].color).toBe('#00ffff');
    expect(r.lines![1].fill).toBeUndefined();
    expect(r.lines![0]).toEqual(c.lines![0]);
  });
});

describe('numeric position controls', () => {
  const stacked = () => lineByLine(premiumCap('ORU KAALATHULA\nOORODA TOP-LA IRUNDHA'), '9:16', measure);
  it('setCaptionPos moves every stacked line together; captionPos reads the centre', () => {
    const c = stacked();
    const r = setCaptionPos(c, 0.5, 0.25);
    expect(captionPos(r).y).toBeCloseTo(0.25, 3);
    expect(r.lines![1].y - r.lines![0].y).toBeCloseTo(c.lines![1].y - c.lines![0].y, 3);
    const plain = newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, 'hello', 3);
    expect(setCaptionPos(plain, 0.3, 0.4)).toMatchObject({ x: 0.3, y: 0.4 });
  });

  it('arrow nudge = 1 export px (1080x1920), a focused line moves alone', () => {
    const c = stacked();
    const all = nudgeCaptionPx(c, 10, 0, '9:16');
    expect((all.lines![0].x - c.lines![0].x) * 1080).toBeCloseTo(10, 1);
    const one = nudgeCaptionPx(c, 0, 1, '9:16', 1);
    expect((one.lines![1].y - c.lines![1].y) * 1920).toBeCloseTo(1, 0);
    expect(one.lines![0]).toEqual(c.lines![0]);
  });

  it('rotation / opacity for the whole stack; Shift axis lock; typed numbers', () => {
    const r = setLinesProp(stacked(), { rotation: 5, opacity: 0.5 });
    expect(r.lines!.every((l) => l.rotation === 5 && l.opacity === 0.5)).toBe(true);
    expect(setLinesProp(r, { rotation: 0, opacity: 1 }).lines!.every((l) => l.rotation === undefined && l.opacity === undefined)).toBe(true);
    expect(axisLock(12, -3)).toEqual({ dx: 12, dy: 0 });
    expect(axisLock(2, -9)).toEqual({ dx: 0, dy: -9 });
    expect(parseNumber('540px')).toBe(540);
    expect(parseNumber('12,5 %')).toBe(12.5);
  });
});

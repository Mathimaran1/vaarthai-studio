import { describe, expect, it } from 'vitest';
import { effectFilter } from '../../../shared/fx.ts';
import { FILTERS } from '../../../shared/filters.ts';
import type { Project } from '../types';
import { addEffects, effectsToWholeVideo } from './itemFx';
import { gradePixels, hasGrade, parseCube } from '../../../shared/grade.ts';
import { EFFECTS, GRADE_EFFECTS, TRANSITIONS, type Effect } from '../../../shared/layers.ts';
import { presetByKey } from './textTemplatePresets';

describe('colour grades', () => {
  it('every grade is listed once and makes a CSS filter that scales with the amount', () => {
    for (const t of GRADE_EFFECTS.filter((x) => !['warm', 'cool', 'temperature', 'curves', 'lut', 'adjust', 'filter'].includes(x))) {
      expect(EFFECTS.filter((e) => e.type === t).length).toBe(1);
      expect(effectFilter([{ type: t, amount: 0 }], 0)).not.toMatch(/NaN/);
      expect(effectFilter([{ type: t, amount: 0.8 }], 0)).not.toBe(effectFilter([{ type: t, amount: 0.2 }], 0));
    }
  });
  it('amount 0 changes nothing visible (neutral factors)', () => {
    expect(effectFilter([{ type: 'brighten', amount: 0 }], 0)).toBe('brightness(1.000)');
    expect(effectFilter([{ type: 'contrast', amount: 0 }], 0)).toBe('contrast(1.000)');
  });
  it('direction: brighter / more contrast / more saturated; moody darkens', () => {
    expect(effectFilter([{ type: 'brighten', amount: 1 }], 0)).toBe('brightness(1.600)');
    expect(effectFilter([{ type: 'moody', amount: 1 }], 0)).toContain('brightness(0.820)');
    expect(effectFilter([{ type: 'saturate', amount: 1 }], 0)).toBe('saturate(2.500)');
  });
  it('grades combine with blur and black & white in one filter, blur first', () => {
    expect(effectFilter([{ type: 'bw', amount: 1 }, { type: 'vivid', amount: 1 }], 4)).toMatch(/^blur\(4\.0px\) grayscale\(1\) saturate/);
  });
});

describe('censor bar presets', () => {
  it('are solid bars: the text is the same colour as the box', () => {
    for (const k of ['censor-black', 'censor-white']) {
      const p = presetByKey(k)!;
      expect(p.template).toBe('keyword');
      expect(p.data.box).toBe(p.data.text);
      expect(p.data.word.length).toBeGreaterThan(3);
    }
  });
});

describe('pixel grades', () => {
  const run = (effects: Effect[], rgb = [128, 128, 128]) => {
    const d = new Uint8ClampedArray([...rgb, 255]);
    gradePixels(d, effects);
    return [...d.slice(0, 3)];
  };
  it('temperature: warm raises red over blue, cool the reverse, middle changes nothing', () => {
    const [r, , b] = run([{ type: 'temperature', amount: 1 }]);
    expect(r).toBeGreaterThan(128);
    expect(b).toBeLessThan(128);
    const [r2, , b2] = run([{ type: 'cool', amount: 0.8 }]);
    expect(b2).toBeGreaterThan(r2);
    expect(hasGrade([{ type: 'temperature', amount: 0.5 }])).toBe(false);
  });
  it('curves lift the picture; a straight curve keeps it', () => {
    expect(run([{ type: 'curves', amount: 1, curves: {} }])).toEqual([128, 128, 128]);
    expect(run([{ type: 'curves', amount: 1, curves: { m: [0, 0.4, 0.7, 0.9, 1] } }])[0]).toBeGreaterThan(160);
  });
  it('reads a .cube LUT (here: swap red and blue) and blends it by amount', () => {
    const rows: string[] = [];
    for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) rows.push(`${b} ${g} ${r}`);
    const lut = parseCube(`TITLE "swap"\nLUT_3D_SIZE 2\n${rows.join('\n')}`, 'swap');
    expect(run([{ type: 'lut', amount: 1, lut }], [200, 100, 20])).toEqual([20, 100, 200]);
    expect(run([{ type: 'lut', amount: 0.5, lut }], [200, 100, 20])[0]).toBe(110);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0', 'bad')).toThrow();
  });
});

describe('filters, adjust and pixel effects', () => {
  const picture = () => new Uint8ClampedArray(Array.from({ length: 64 }, (_, i) => [i * 4, 100, 200, 255]).flat());
  it('every filter changes the picture and never produces gaps', () => {
    for (const f of FILTERS) {
      const d = picture();
      gradePixels(d, [{ type: 'filter', amount: 1, look: f.id }], 8, 8);
      expect(d).not.toEqual(picture());
      expect(d[3]).toBe(255);
    }
  });
  it('adjust: untouched sliders do nothing; exposure brightens', () => {
    expect(hasGrade([{ type: 'adjust', amount: 1, adjust: {} }])).toBe(false);
    const d = picture();
    gradePixels(d, [{ type: 'adjust', amount: 1, adjust: { exposure: 0.5 } }], 8, 8);
    expect(d[1]).toBeGreaterThan(100);
  });
  it('shake, split, mosaic, blur, sharpen and flash each change the picture', () => {
    for (const type of ['shake', 'rgbsplit', 'mosaic', 'softblur', 'sharpen', 'flash'] as const) {
      const w = 64;
      const make = () => new Uint8ClampedArray(Array.from({ length: w * w }, (_, i) => [(i % 7) * 40, (i % 5) * 50, (i % 3) * 90, 255]).flat());
      const d = make();
      gradePixels(d, [{ type, amount: 1 }], w, w, 0.03);
      expect(d, type).not.toEqual(make());
    }
  });
  it('whole video moves the effects to one adjustment layer', () => {
    const p = { videoTrack: [{ id: 'a', trackStart: 0, in: 0, out: 5, effects: [{ type: 'filter', amount: 1, look: 'crisp' }] }], layers: [], layerTracks: [] } as unknown as Project;
    const q = effectsToWholeVideo(p, { kind: 'clip', id: 'a' });
    expect(q.videoTrack[0].effects).toEqual([]);
    expect(q.layers![0]).toMatchObject({ kind: 'adjust', start: 0, end: 5 });
  });
});

describe('final check fixes', () => {
  it('effect and transition tiles never share a name', () => {
    const names = [...EFFECTS, ...TRANSITIONS].map((x) => x.label);
    // ('Light leak' is both an effect and a transition on purpose.)
    for (const l of EFFECTS.map((e) => e.label).filter((x) => x !== 'Light leak')) expect(names.filter((n) => n === l), l).toHaveLength(1);
  });
  it('a saved filter is added in one project change, replacing the same kinds', () => {
    const p = { videoTrack: [{ id: 'a', effects: [{ type: 'sharpen', amount: 0.1 }, { type: 'grain', amount: 1 }] }] } as unknown as Project;
    const q = addEffects(p, { kind: 'clip', id: 'a' }, [{ type: 'sharpen', amount: 0.9 }, { type: 'mosaic', amount: 0.5 }]);
    expect(q.videoTrack[0].effects!.map((e) => [e.type, e.amount])).toEqual([['grain', 1], ['sharpen', 0.9], ['mosaic', 0.5]]);
  });
});

describe('preview matches a larger export', () => {
  // Left half black, right half white, at two sizes.
  const edge = (w: number) => new Uint8ClampedArray(Array.from({ length: w * w }, (_, i) => (i % w < w / 2 ? [60, 60, 60, 255] : [190, 190, 190, 255])).flat());
  const row = (d: Uint8ClampedArray, w: number, at: number) => d[(Math.floor(w / 2) * w + Math.floor(at * w)) * 4];
  it('mosaic blocks sit at the same place at both sizes', () => {
    for (const at of [0.1, 0.47, 0.53, 0.9]) {
      const [a, b] = [300, 900].map((w) => { const d = edge(w); gradePixels(d, [{ type: 'mosaic', amount: 0.4 }], w, w); return row(d, w, at); });
      expect(Math.abs(a - b), `at ${at}`).toBeLessThanOrEqual(8);
    }
  });
  it('sharpening is gentler on a small picture than on the full-size one', () => {
    const [small, big] = [300, 900].map((w) => { const d = edge(w); gradePixels(d, [{ type: 'sharpen', amount: 1 }], w, w); return d.reduce((m, v, i) => (i % 4 === 0 && v > m ? v : m), 0) - 190; });
    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(big);
  });
});

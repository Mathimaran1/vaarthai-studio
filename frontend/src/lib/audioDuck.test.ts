// Property 20: Duck gain follows the voice (shared/audioDuck.ts). **Validates: Requirements 13.5, 13.6**
import { describe, expect, it } from 'vitest';
import { duckGainDb } from '../../../shared/audioDuck.ts';
import { loudnessLine } from '../components/ExportDialog';

const SEGS: [number, number][] = [[1, 2], [4, 5.5]];

describe('duckGainDb', () => {
  it('is -12 dB inside a segment and 0 dB outside', () => {
    expect(duckGainDb(1.5, SEGS)).toBe(-12);
    expect(duckGainDb(5, SEGS)).toBe(-12);
    expect(duckGainDb(0.5, SEGS)).toBe(0);
    expect(duckGainDb(3, SEGS)).toBe(0);
    expect(duckGainDb(7, SEGS)).toBe(0);
    expect(duckGainDb(3, [])).toBe(0);
  });

  it('ramps down over the 0.2 s attack and up over the 0.4 s release', () => {
    expect(duckGainDb(1.1, SEGS)).toBeCloseTo(-6);
    expect(duckGainDb(2.2, SEGS)).toBeCloseTo(-6);
    expect(duckGainDb(2.4, SEGS)).toBeCloseTo(0);
  });

  it('stays within [depth, 0] and changes no faster than the attack/release slopes (random points)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let k = 0; k < 200; k++) {
      const segs: [number, number][] = [];
      let t = rnd();
      for (let i = 0; i < 4; i++) {
        const s = t + rnd() * 2;
        const e = s + 0.05 + rnd() * 2;
        segs.push([s, e]);
        t = e;
      }
      const a = rnd() * 12;
      const dt = 0.01;
      const g0 = duckGainDb(a, segs);
      const g1 = duckGainDb(a + dt, segs);
      expect(g0).toBeLessThanOrEqual(0);
      expect(g0).toBeGreaterThanOrEqual(-12);
      // attack slope 12/0.2 = 60 dB/s is the steepest; short segments can jump back by at most depth
      const jumpsAtShortSegment = segs.some(([s, e]) => e - s < 0.2 && a <= s + 0.2 + dt && a + dt >= e);
      if (!jumpsAtShortSegment) expect(Math.abs(g1 - g0)).toBeLessThanOrEqual(60 * dt + 1e-9);
      for (const [s, e] of segs) if (a >= s + 0.2 && a <= e) expect(g0).toBe(-12);
    }
  });
});

describe('loudnessLine', () => {
  it('formats the export loudness result', () => {
    expect(loudnessLine({ before: { I: -19.8, TP: -3, LRA: 4 }, after: { I: -14, TP: -1.2, LRA: 4 } }))
      .toBe('Loudness −19.8 → −14.0 LUFS · peak −1.2 dBTP');
  });
});

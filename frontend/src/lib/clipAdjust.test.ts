import { describe, expect, it } from 'vitest';
import { frameActive, frameAt, normFrame } from '../../../shared/compositor.ts';

describe('clip rotation, opacity and crop', () => {
  it('are stored only when changed', () => {
    expect(normFrame({ scale: 1 })).toEqual({ scale: 1, panX: 0, panY: 0, x: 0, y: 0 });
    expect(normFrame({ rotation: 10, opacity: 0.5, cropL: 2 })).toMatchObject({ rotation: 10, opacity: 0.5, cropL: 0.9 });
  });
  it('count as a changed frame, so the export uses the compositor', () => {
    for (const f of [{ rotation: 5 }, { opacity: 0 }, { cropB: 0.1 }]) expect(frameActive(f)).toBe(true);
    expect(frameActive({ opacity: 1, rotation: 0 })).toBe(false);
  });
  it('ease in and out with a time range', () => {
    const base = { scale: 1, panX: 0, panY: 0 };
    const mid = frameAt(base, [{ start: 0, end: 3, ease: 1, frame: { ...base, opacity: 0 } }], 0.5)!;
    expect(mid.opacity).toBeCloseTo(0.5, 1);
  });
});

import { describe, expect, it } from 'vitest';
import { strokeEdge } from '../../../shared/fx.ts';

const pts = (speed: number | undefined, t: number) => {
  const out: number[] = [];
  const ctx = { beginPath() {}, moveTo(_x: number, y: number) { out.push(y); }, lineTo(_x: number, y: number) { out.push(y); }, stroke() {} } as never;
  strokeEdge(ctx, { side: 'bottom', type: 'wave', color: '#f00', thickness: 8, amplitude: 14, wavelength: 180, speed }, 1080, 400, 1, t);
  return out;
};
describe('moving wave divider', () => {
  it('stays still without a speed', () => expect(pts(undefined, 0)).toEqual(pts(undefined, 1.3)));
  it('moves with a speed, and repeats after one wavelength of travel', () => {
    expect(pts(0.5, 0)).not.toEqual(pts(0.5, 0.5));
    pts(0.5, 2).forEach((v, i) => expect(v).toBeCloseTo(pts(0.5, 0)[i], 6));
  });
  it('reverses with a negative speed', () => expect(pts(-0.5, 0.3)).not.toEqual(pts(0.5, 0.3)));
});

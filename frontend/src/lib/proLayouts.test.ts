import { describe, expect, it } from 'vitest';
import { LAYOUTS, SPLIT_BOTTOM, SPLIT_TOP, layoutFor, layoutSize, resizeLayout, type LayoutId } from '../../../shared/layers.ts';

const PRO: LayoutId[] = ['wave-pro', 'gold-wave', 'torn', 'polaroid'];
describe('pro layouts', () => {
  it('are listed and have a placement inside the frame', () => {
    for (const id of PRO) {
      expect(LAYOUTS.some((l) => l.id === id)).toBe(true);
      const { transform: t, mask } = layoutFor(id);
      expect(t.x - t.w / 2).toBeGreaterThanOrEqual(-1e-6); expect(t.x + t.w / 2).toBeLessThanOrEqual(1 + 1e-6);
      expect(t.y - t.h / 2).toBeGreaterThanOrEqual(-1e-6); expect(t.y + t.h / 2).toBeLessThanOrEqual(1 + 1e-6);
      expect(mask?.shadow).toBe(true);
    }
  });
  it('the wave ones move, in opposite directions; torn paper is still', () => {
    expect(layoutFor('wave-pro').mask!.edge!.speed).toBeGreaterThan(0);
    expect(layoutFor('gold-wave').mask!.edge!.speed).toBeLessThan(0);
    expect(layoutFor('torn').mask!.edge!.type).toBe('torn');
  });
  it('splits keep their side when resized, and report their size', () => {
    expect(SPLIT_TOP).toContain('wave-pro'); expect(SPLIT_BOTTOM).toContain('gold-wave');
    const top = resizeLayout(layoutFor('wave-pro').transform, 'wave-pro', 0.6);
    expect(top.h).toBe(0.6); expect(top.y).toBeCloseTo(0.3);
    const bot = resizeLayout(layoutFor('gold-wave').transform, 'gold-wave', 0.6);
    expect(bot.y).toBeCloseTo(0.7);
    expect(layoutSize(bot, 'gold-wave')).toBe(0.6);
  });
  it('polaroid is a tilted card that stays in the frame at any size', () => {
    const t = layoutFor('polaroid').transform; expect(t.rotation).toBe(-4);
    const big = resizeLayout(t, 'polaroid', 0.95, 9 / 16);
    expect(big.w).toBe(0.95); expect(layoutSize(big, 'polaroid')).toBe(0.95);
  });
});

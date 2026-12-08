import { describe, expect, it } from 'vitest';
import { graphemes, layoutCaption, type RenderCaption } from '../../../shared/captionRenderer.ts';
import { PREMIUM_PRESETS } from '../../../shared/premiumPresets.ts';

const ctx = { font: '', letterSpacing: '0px', measureText(this: { font: string }, s: string) { return { width: s.length * parseFloat(this.font) * 0.5 }; } } as unknown as CanvasRenderingContext2D;
const cap = (id: string, text: string): RenderCaption => ({ id: 'c', text, start: 0, end: 3, x: 0.5, y: 0.5, maxWidth: 0.9, preset: PREMIUM_PRESETS.find((p) => p.id === id)! });

describe('animated caption looks', () => {
  it('have unique ids', () => {
    expect(new Set(PREMIUM_PRESETS.map((p) => p.id)).size).toBe(PREMIUM_PRESETS.length);
  });

  it('hero layout keeps the small lines within the big word', () => {
    const L = layoutCaption(ctx, cap('punchtag', 'the problem is it'), 1080, 1920);
    const big = L.words.find((w) => !w.label)!;
    expect(big.text).toBe('PROBLEM');
    expect(L.words[0].x).toBeCloseTo(big.x);
    const last = L.words[L.words.length - 1];
    expect(last.x + last.width).toBeCloseTo(big.x + big.width);
  });

  it('keeps Tamil letters whole', () => {
    expect(graphemes('நம்மோ')).toEqual(['ந', 'ம்', 'மோ']);
  });
});

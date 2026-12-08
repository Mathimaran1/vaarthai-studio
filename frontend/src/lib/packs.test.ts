import { describe, expect, it } from 'vitest';
import { presetById } from '../../../shared/premiumPresets.ts';
import { applyPack, clearGrade, PACKS } from './packs';
import { BUILTIN_PRESETS } from './presets';
import type { Project } from '../types';

const proj = (): Project => ({
  id: 'p', name: 'p', ratio: '9:16', media: [], musicTrack: [],
  videoTrack: [
    { id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 3, effects: [{ type: 'grain', amount: 0.5 }, { type: 'bw', amount: 1 }] },
    { id: 'b', mediaId: 'm', trackStart: 3, in: 0, out: 3, effects: [{ type: 'moody', amount: 0.9 }] },
  ],
  captions: [
    { id: 'k1', text: 'one', start: 0, end: 1, x: 0.5, y: 0.8, maxWidth: 0.8, script: 'tanglish', style: { font: 'Poppins', size: 80 } },
    { id: 'k2', text: 'two', start: 1, end: 2, x: 0.5, y: 0.8, maxWidth: 0.8, script: 'tanglish', style: { font: 'Poppins', size: 80 } },
  ],
} as unknown as Project);

describe('looks (packs)', () => {
  it('every pack points at a caption style that exists', () => {
    for (const k of PACKS) {
      if ('premium' in k.captions) expect(presetById(k.captions.premium), k.id).toBeTruthy();
      else expect(BUILTIN_PRESETS[k.captions.simple], k.id).toBeTruthy();
      expect(k.grade.length).toBeGreaterThan(0);
    }
  });
  it('a premium pack styles every caption and gives every clip the grade, keeping non-grade effects', () => {
    const pack = PACKS.find((k) => k.id === 'neon')!;
    const q = applyPack(proj(), pack);
    expect(q.captions.every((c) => c.style.premium?.id === 'neon')).toBe(true);
    const a = q.videoTrack[0].effects!.map((e) => e.type);
    expect(a).toEqual(expect.arrayContaining(['grain', 'bw', 'moody', 'cool']));
    // the old grade on clip b was replaced, not stacked
    expect(q.videoTrack[1].effects!.filter((e) => e.type === 'moody').length).toBe(1);
    expect(q.videoTrack[1].effects!.find((e) => e.type === 'moody')!.amount).toBe(0.5);
  });
  it('a simple-font pack sets the preset and drops any premium look', () => {
    const p = proj(); p.captions[0].style.premium = presetById('hype');
    const q = applyPack(p, PACKS.find((k) => k.id === 'tamil')!);
    expect(q.captions.map((c) => c.style.font)).toEqual(['Mukta Malar', 'Mukta Malar']);
    expect(q.captions[0].style.premium).toBeUndefined();
    expect(q.captions[0].style.preset).toBe('Rounded');
  });
  it('applying a second pack replaces the first grade; clear removes only grades', () => {
    const q = applyPack(applyPack(proj(), PACKS[0]), PACKS.find((k) => k.id === 'gold')!);
    expect(q.videoTrack[0].effects!.some((e) => e.type === 'warm')).toBe(false);
    expect(q.videoTrack[0].effects!.some((e) => e.type === 'cinema')).toBe(true);
    const c = clearGrade(q);
    expect(c.videoTrack[0].effects!.map((e) => e.type).sort()).toEqual(['bw', 'grain']);
  });
  it('texts and timing are never touched', () => {
    const q = applyPack(proj(), PACKS[1]);
    expect(q.captions.map((c) => [c.text, c.start, c.end])).toEqual([['one', 0, 1], ['two', 1, 2]]);
  });
});

import { describe, expect, it } from 'vitest';
import type { Caption, Project } from '../types';
import { DEFAULT_STYLE } from './presets';
import { fixCaptionWords, applyPositionToAll, applyStyleToAll, emptyProject, STYLE_SECTIONS } from './projectOps';
import { animDurations, animProgress, captionAnimFrame, revealCount } from '../../../shared/captionAnim.ts';

describe('caption animation progress', () => {
  const { inD, outD } = animDurations(1, 3, 'pop', 'fade', 0.3, 0.3);
  it('t = 0: In just starting, Out not started', () => {
    expect(animProgress(1, 1, 3, inD, outD)).toEqual({ pin: 0, pout: 0 });
    const f = captionAnimFrame({ animation: 'pop', animOut: 'fade' }, 1, 1, 3);
    expect(f.scaleX).toBeCloseTo(0.5);
    expect(f.opacity).toBe(1);
  });
  it('mid: fully in, resting', () => {
    expect(animProgress(2, 1, 3, inD, outD)).toEqual({ pin: 1, pout: 0 });
    const f = captionAnimFrame({ animation: 'pop', animOut: 'fade' }, 2, 1, 3);
    expect([f.scaleX, f.scaleY, f.opacity]).toEqual([1, 1, 1]);
  });
  it('end: fully out', () => {
    expect(animProgress(3, 1, 3, inD, outD)).toEqual({ pin: 1, pout: 1 });
    expect(captionAnimFrame({ animation: 'pop', animOut: 'fade' }, 3, 1, 3).opacity).toBe(0);
  });
  it('In + Out never exceed a short caption; duration slider is honoured', () => {
    const d = animDurations(0, 0.4, 'pop', 'pop', 0.3, 0.3);
    expect(d.inD + d.outD).toBeCloseTo(0.4);
    expect(animDurations(0, 5, 'fade', 'none', 0.8, 0.3)).toEqual({ inD: 0.8, outD: 0 });
  });
  it('typewriter reveals words over the In duration', () => {
    expect(revealCount(4, 0)).toBe(1);
    expect(revealCount(4, 0.5)).toBe(3);
    expect(revealCount(4, 1)).toBe(4);
  });
});

describe('apply style to all captions', () => {
  const cap = (id: string, start: number, text: string, style = DEFAULT_STYLE): Caption => ({
    id, text, start, end: start + 1, x: 0.3, y: 0.7, maxWidth: 0.6, script: 'tanglish', style,
  });
  const project = (): Project => ({
    ...emptyProject('p', 't', '9:16'),
    captions: [
      cap('src', 0, 'source', { ...DEFAULT_STYLE, align: 'left', size: 90, color: '#ff0000', shadow: 4, animation: 'bounce', preset: undefined }),
      cap('b', 2, 'other one'),
      cap('c', 4, 'other two'),
    ],
  });

  it('copies every text-style field, never text, timing or position', () => {
    const p = applyStyleToAll(project(), 'src', STYLE_SECTIONS.text);
    for (const c of p.captions.slice(1)) {
      expect(c.style).toMatchObject({ align: 'left', size: 90, color: '#ff0000', shadow: 4 });
      expect(c.style.animation).toBe(DEFAULT_STYLE.animation); // other tab untouched
    }
    expect(p.captions.map((c) => [c.text, c.start, c.end, c.x, c.y, c.maxWidth])).toEqual(
      project().captions.map((c) => [c.text, c.start, c.end, c.x, c.y, c.maxWidth]),
    );
  });

  it('a section copies only its own fields', () => {
    const p = applyStyleToAll(project(), 'src', STYLE_SECTIONS.alignment);
    expect(p.captions[1].style.align).toBe('left');
    expect(p.captions[1].style.size).toBe(DEFAULT_STYLE.size);
    expect(p.captions[1].style.color).toBe(DEFAULT_STYLE.color);
  });

  it('position copy moves every caption to the source position and width, text and timing untouched', () => {
    const base = project();
    base.captions[0] = { ...base.captions[0], x: 0.3, y: 0.2, maxWidth: 0.5 };
    const p = applyPositionToAll(base, 'src');
    for (const c of p.captions) expect([c.x, c.y, c.maxWidth]).toEqual([0.3, 0.2, 0.5]);
    expect(p.captions.map((c) => [c.text, c.start, c.end])).toEqual(base.captions.map((c) => [c.text, c.start, c.end]));
  });

  it('fixCaptionWords respaces stale word timings and leaves good ones alone', () => {
    const base = cap('w', 10, 'one two three four', { ...DEFAULT_STYLE });
    const good = { ...base, words: [0, 1, 2, 3].map((i) => ({ text: 'w' + i, start: 10 + i * 0.25, end: 10.25 + i * 0.25 })) };
    expect(fixCaptionWords(good)).toBe(good);
    const stale = { ...base, words: [0, 1, 2, 3].map((i) => ({ text: 'word' + i, start: 40 + i, end: 41 + i })) };
    const fixed = fixCaptionWords(stale);
    expect(fixed.words![0].start).toBeCloseTo(base.start, 2);
    expect(fixed.words![3].end).toBeCloseTo(base.end, 2);
    expect(fixed.words!.every((w, i, a) => i === 0 || w.start >= a[i - 1].end - 1e-6)).toBe(true);
  });
});

describe('word highlight only inside its caption', () => {
  it('stale word timings (outside the caption) are ignored and spread evenly', async () => {
    const { timedWords } = await import('../../../shared/captionRenderer.ts');
    const base = { id: 'a', text: 'one two three', start: 10, end: 13, x: 0.5, y: 0.5, maxWidth: 0.8, preset: {} as never };
    const stale = timedWords({ ...base, words: [0, 1, 2].map((i) => ({ text: 'w', start: 40 + i, end: 41 + i })) });
    expect(stale.map((w) => w.start)).toEqual([10, 11, 12]);
    const good = timedWords({ ...base, words: [0, 1, 2].map((i) => ({ text: 'w', start: 10.2 + i * 0.8, end: 11 + i * 0.8 })) });
    expect(good[1].start).toBeCloseTo(11, 5);
  });
});

describe('replace existing captions', () => {
  const mk = (id: string, start: number, y = 0.7): Caption => ({ id, text: id, start, end: start + 1, x: 0.5, y, maxWidth: 0.8, script: 'tanglish', style: DEFAULT_STYLE });
  it("'replace' leaves only the new captions, 'keep' keeps both without overlaps", async () => {
    const { mergeCaptions, overlappingSimilarIds } = await import('./projectOps');
    const old = [mk('o1', 0), mk('o2', 2)];
    const fresh = [mk('n1', 0.5), mk('n2', 2.5)];
    expect(mergeCaptions(old, fresh, 'replace').map((c) => c.id)).toEqual(['n1', 'n2']);
    const both = mergeCaptions(old, fresh, 'keep');
    expect(both).toHaveLength(4);
    expect(overlappingSimilarIds(both).size).toBe(0);
  });
  it('overlap warning only for clips that overlap at a similar position', async () => {
    const { overlappingSimilarIds } = await import('./projectOps');
    expect([...overlappingSimilarIds([mk('a', 0), mk('b', 0.5)])].sort()).toEqual(['a', 'b']);
    expect(overlappingSimilarIds([mk('a', 0, 0.2), mk('b', 0.5, 0.7)]).size).toBe(0);
  });
});

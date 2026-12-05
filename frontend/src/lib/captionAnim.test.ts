import { describe, expect, it } from 'vitest';
import type { Caption, Project } from '../types';
import { DEFAULT_STYLE } from './presets';
import { applyStyleToAll, emptyProject, STYLE_SECTIONS } from './projectOps';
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
});

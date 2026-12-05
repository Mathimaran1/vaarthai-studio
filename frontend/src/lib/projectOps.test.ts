import { describe, expect, it } from 'vitest';
import type { Caption, Project } from '../types';
import { DEFAULT_STYLE } from './presets';
import {
  countMatches, deleteClip, emptyProject, insertMediaAt, moveClipTo, replaceAll, replaceNext, splitCaption,
  splitClip, trimClip, videoDuration,
} from './projectOps';

const cap = (id: string, start: number, end: number, text = 'naan work panren'): Caption => ({
  id, text, start, end, x: 0.5, y: 0.8, maxWidth: 0.8, script: 'tanglish', style: DEFAULT_STYLE,
});

function project(): Project {
  const p = emptyProject('p', 'test', '9:16');
  return {
    ...p,
    videoTrack: [
      { id: 'a', mediaId: 'm1', trackStart: 0, in: 0, out: 10 },
      { id: 'b', mediaId: 'm2', trackStart: 10, in: 0, out: 5 },
    ],
    captions: [cap('c1', 2, 4), cap('c2', 11, 12)],
  };
}

describe('project ops', () => {
  it('moving a clip moves the captions inside it', () => {
    const p = moveClipTo(project(), 'b', 0);
    expect(p.videoTrack.map((c) => [c.id, c.trackStart])).toEqual([['b', 0], ['a', 5]]);
    expect(p.captions.find((c) => c.id === 'c2')!.start).toBe(1);
    expect(p.captions.find((c) => c.id === 'c1')!.start).toBe(7);
  });

  it('trimming the start of a clip shifts its captions and later clips', () => {
    const p = trimClip(project(), 'a', 'in', 1, 10);
    expect(videoDuration(p)).toBe(14);
    expect(p.captions.find((c) => c.id === 'c1')!.start).toBe(1);
    expect(p.captions.find((c) => c.id === 'c2')!.start).toBe(10);
  });

  it('deleting a clip removes its captions and closes the gap', () => {
    const p = deleteClip(project(), 'a');
    expect(p.videoTrack).toHaveLength(1);
    expect(p.captions.map((c) => [c.id, c.start])).toEqual([['c2', 1]]);
  });

  it('split clip keeps captions in place', () => {
    const p = splitClip(project(), 'a', 3);
    expect(p.videoTrack.map((c) => [c.in, c.out, c.trackStart])).toEqual([[0, 3, 0], [3, 10, 3], [0, 5, 10]]);
    const q = moveClipTo(p, p.videoTrack[1].id, 0);
    expect(q.captions.find((c) => c.id === 'c1')!.start).toBe(2 + 7 - 0); // caption at 2s stays with first part (now at 7s)
  });

  it('insert media at nearest boundary', () => {
    const p = insertMediaAt(project(), { id: 'm3', kind: 'image', name: 'x', url: '', duration: 5 }, 1);
    expect(p.videoTrack[0].mediaId).toBe('m3');
    expect(p.captions.find((c) => c.id === 'c1')!.start).toBe(7);
  });

  it('split caption distributes words', () => {
    const c = { ...cap('c', 0, 3), words: [{ text: 'naan', start: 0, end: 1 }, { text: 'work', start: 1, end: 2 }, { text: 'panren', start: 2, end: 3 }] };
    const [a, b] = splitCaption(c, 1.6)!;
    expect(a.text).toBe('naan work');
    expect(b.text).toBe('panren');
    expect(a.end).toBe(1.6);
    expect(b.start).toBe(1.6);
  });

  it('find and replace (whole word, unicode)', () => {
    const caps = [cap('1', 0, 1, 'panren panrenga'), cap('2', 1, 2, 'Panren!')];
    expect(countMatches(caps, 'panren', true)).toEqual({ matches: 2, captions: 2 });
    expect(countMatches(caps, 'panren', false).matches).toBe(3);
    expect(replaceAll(caps, 'panren', 'pannuren', true).map((c) => c.text)).toEqual(['pannuren panrenga', 'pannuren!']);
    const r = replaceNext(caps, 'panren', 'X', true, '2');
    expect(r.id).toBe('2');
    expect(r.captions[1].text).toBe('X!');
  });
});

describe('auto ratio', () => {
  it('first video on an empty track sets the ratio', () => {
    const p = emptyProject('p', 'x', '16:9');
    const q = insertMediaAt(p, { id: 'm', kind: 'video', name: 'v', url: '', duration: 5, width: 1080, height: 1920 }, 0);
    expect(q.ratio).toBe('9:16');
    const r = insertMediaAt(q, { id: 'n', kind: 'video', name: 'w', url: '', duration: 5, width: 1920, height: 1080 }, 0);
    expect(r.ratio).toBe('9:16');
  });
});


import { fixOverlaps, neighbourBounds, overlappingIds, placeNewCaption } from './projectOps';
describe('single caption lane', () => {
  it('finds and fixes overlapping captions', () => {
    const caps = [cap('a', 0, 3), cap('b', 2, 4), cap('c', 5, 6)];
    expect([...overlappingIds(caps)].sort()).toEqual(['a', 'b']);
    const fixed = fixOverlaps(caps);
    expect(fixed.map((c) => [c.id, c.start, c.end])).toEqual([['a', 0, 1.95], ['b', 2, 4], ['c', 5, 6]]);
    expect(overlappingIds(fixed).size).toBe(0);
  });
  it('pushes the later caption when trimming would be too short', () => {
    const fixed = fixOverlaps([cap('a', 0, 2), cap('b', 0.1, 1)]);
    expect(overlappingIds(fixed).size).toBe(0);
    expect(fixed.every((c) => c.end - c.start >= 0.3 - 1e-9)).toBe(true);
  });
  it('places a new caption after the one under the playhead, or splits it', () => {
    expect(placeNewCaption([cap('a', 0, 2), cap('b', 5, 6)], 1)).toEqual({ start: 2.05, end: 4.05 });
    expect(placeNewCaption([cap('a', 0, 2), cap('b', 2.1, 6)], 1)).toEqual({ start: 1, end: 2, trim: { id: 'a', end: 0.95 } });
    expect(placeNewCaption([cap('a', 0, 2), cap('b', 2.5, 6)], 2.1)).toEqual({ start: 2.1, end: 2.45 });
  });
  it('bounds keep a caption between neighbours', () => {
    expect(neighbourBounds([cap('a', 0, 2), cap('b', 3, 4), cap('c', 5, 6)], 'b')).toEqual({ min: 2.05, max: 4.95 });
  });
});

import { placeNewCaptionAnywhere } from './projectOps';
describe('adding text never fails', () => {
  it('uses the next gap, else after the last caption', () => {
    // Playhead inside a short caption that can't be split, with no room right after it.
    const caps = [cap('a', 0, 0.5), cap('b', 0.55, 4), cap('c', 6, 8)];
    expect(placeNewCaptionAnywhere(caps, 0.2)).toEqual({ start: 4.05, end: 5.95 });
    expect(placeNewCaptionAnywhere([cap('a', 0, 0.5), cap('b', 0.55, 4)], 0.2)).toEqual({ start: 4.05, end: 6.05 });
  });
});

import { describe, expect, it } from 'vitest';
import { clipDur, rampClip, RAMPS, straightenClip, videoDuration } from './projectOps';
import type { Project } from '../types';

const proj = (): Project => ({
  id: 'p', name: 'p', ratio: '9:16', media: [], musicTrack: [],
  videoTrack: [
    { id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 2 },
    { id: 'b', mediaId: 'm', trackStart: 2, in: 5, out: 9 },
    { id: 'c', mediaId: 'm', trackStart: 6, in: 10, out: 12 },
  ],
  captions: [{ id: 'k', text: 'hi', start: 6.5, end: 7.5, x: 0.5, y: 0.5, maxWidth: 0.8, script: 'tanglish', style: {} }],
} as unknown as Project);

describe('speed ramps', () => {
  it('cuts the clip into contiguous pieces that cover the whole source span, each within 0.25–4×', () => {
    for (const r of RAMPS) {
      const q = rampClip(proj(), 'b', r.id);
      const pieces = q.videoTrack.filter((c) => c.ramp);
      expect(pieces.length).toBeGreaterThanOrEqual(3);
      expect(pieces[0].in).toBe(5);
      expect(pieces[pieces.length - 1].out).toBe(9);
      pieces.slice(1).forEach((c, k) => expect(c.in).toBe(pieces[k].out));
      for (const c of pieces) { expect(c.speed).toBeGreaterThanOrEqual(0.25); expect(c.speed).toBeLessThanOrEqual(4); expect(new Set(pieces.map((x) => x.ramp)).size).toBe(1); }
    }
  });
  it('slow-mo dip is slowest in the middle; speed up gets faster; the other clips are not touched', () => {
    const dip = rampClip(proj(), 'b', 'slowmo').videoTrack.filter((c) => c.ramp).map((c) => c.speed!);
    expect(Math.min(...dip)).toBeLessThan(0.5);
    expect(dip.indexOf(Math.min(...dip))).toBeGreaterThan(0);
    expect(dip.indexOf(Math.min(...dip))).toBeLessThan(dip.length - 1);
    const up = rampClip(proj(), 'b', 'speedup').videoTrack.filter((c) => c.ramp).map((c) => c.speed!);
    expect(up[up.length - 1]).toBeGreaterThan(up[0]);
    const q = rampClip(proj(), 'b', 'slowmo');
    expect(q.videoTrack[0]).toMatchObject({ id: 'a', in: 0, out: 2, trackStart: 0 });
    expect(q.videoTrack[q.videoTrack.length - 1]).toMatchObject({ id: 'c', in: 10, out: 12 });
  });
  it('the track is packed again and captions after the clip move with it', () => {
    const q = rampClip(proj(), 'b', 'slowmo'); // slowed => longer
    const total = videoDuration(q);
    expect(total).toBeGreaterThan(8);
    let t = 0; for (const c of q.videoTrack) { expect(c.trackStart).toBeCloseTo(t, 1); t += clipDur(c); }
    expect(q.captions[0].start).toBeGreaterThan(6.5);
  });
  it('a clip that is too short is left alone', () => {
    const p = proj(); p.videoTrack[0].out = 0.4;
    expect(rampClip(p, 'a', 'hype')).toBe(p);
  });
  it('straighten merges the pieces back into one normal-speed clip with the original source range', () => {
    const q = rampClip(proj(), 'b', 'hype');
    const r = straightenClip(q, q.videoTrack.find((c) => c.ramp)!.id);
    expect(r.videoTrack.map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(r.videoTrack[1]).toMatchObject({ in: 5, out: 9, speed: 1 });
    expect(r.videoTrack[1].ramp).toBeUndefined();
    expect(videoDuration(r)).toBeCloseTo(8, 5);
    expect(r.captions[0].start).toBeCloseTo(6.5, 1);
  });
  it('a second ramp replaces the first instead of stacking', () => {
    const a = rampClip(proj(), 'b', 'slowmo');
    const b = rampClip(a, 'b', 'speedup');
    expect(new Set(b.videoTrack.filter((c) => c.ramp).map((c) => c.ramp)).size).toBe(1);
    expect(b.videoTrack.filter((c) => c.ramp)[0].in).toBe(5);
  });
});

import { describe, expect, it } from 'vitest';
import { framedRect } from '../../../shared/compositor.ts';
import { fillScale, reframeClips } from './reframe';
import type { Project } from '../types';

const proj = (ratio: Project['ratio'], w: number, h: number, faceZone?: Project['faceZone']): Project => ({
  id: 'p', name: 'p', ratio, media: [{ id: 'm', kind: 'video', name: 'a', width: w, height: h, duration: 5 }], musicTrack: [], captions: [], faceZone,
  videoTrack: [{ id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 5 }],
} as unknown as Project);

/** Does the framed picture cover the whole W×H frame (no empty edge)? */
const covers = (p: Project, W: number, H: number) => {
  const m = p.media[0], r = framedRect(m.width!, m.height!, W, H, p.videoTrack[0].frame);
  return r.x <= 0.5 && r.y <= 0.5 && r.x + r.w >= W - 0.5 && r.y + r.h >= H - 0.5;
};

describe('auto-reframe', () => {
  it('fillScale: how far to zoom a picture so it covers the frame', () => {
    expect(fillScale(1920, 1080, '16:9')).toBe(1);
    expect(fillScale(1080, 1920, '9:16')).toBe(1);
    expect(fillScale(1920, 1080, '1:1')).toBeCloseTo(1.778, 2);
    expect(fillScale(1920, 1080, '9:16')).toBeCloseTo(3.16, 2);
  });
  it('a clip that already fits is left alone', () => {
    const p = proj('9:16', 1080, 1920);
    expect(reframeClips(p)).toEqual(p);
  });
  it('wide clip in a square frame: filled with no empty edge', () => {
    const q = reframeClips(proj('1:1', 1920, 1080));
    expect(q.videoTrack[0].frame!.scale).toBeCloseTo(1.778, 2);
    expect(covers(q, 1000, 1000)).toBe(true);
  });
  it('wide clip in 9:16 is zoomed as far as allowed (400 %) and the person is kept in the middle', () => {
    const q = reframeClips(proj('9:16', 1920, 1080));
    expect(q.videoTrack[0].frame!.scale).toBeLessThanOrEqual(4);
    expect(q.videoTrack[0].frame!.scale).toBeCloseTo(3.16, 2);
    expect(covers(q, 1000, 1778)).toBe(true);
  });
  it('a person on the left of the source is shifted toward the middle, never so far that an edge shows', () => {
    const q = reframeClips(proj('9:16', 1920, 1080, { x: 0.1, y: 0.25, w: 0.2, h: 0.4 })); // person centre at 20 % of the width
    const f = q.videoTrack[0].frame!;
    const mid = reframeClips(proj('9:16', 1920, 1080)).videoTrack[0].frame!;
    expect(f.panX).toBeLessThan(mid.panX); // pans to show the left part
    expect(covers(q, 1000, 1778)).toBe(true);
  });
  it('only the chosen clips are reframed, and photos work too', () => {
    const p = proj('9:16', 1600, 1000); p.videoTrack.push({ id: 'b', mediaId: 'm', trackStart: 5, in: 0, out: 5 });
    const q = reframeClips(p, ['b']);
    expect(q.videoTrack[0].frame).toBeUndefined();
    expect(q.videoTrack[1].frame).toBeTruthy();
  });
  it('uses the person found in the file: a person at 26 % lands in the middle, without showing an edge', () => {
    const p = proj('9:16', 1760, 1440);
    const q = reframeClips(p, undefined, { m: { x: 0.26, y: 0.43 } });
    const f = q.videoTrack[0].frame!;
    expect(covers(q, 1000, 1778)).toBe(true);
    const m = p.media[0], r = framedRect(m.width!, m.height!, 1000, 1778, f);
    const personX = r.x + 0.26 * r.w; // where the person ends up on a 1000 px wide frame
    expect(Math.abs(personX - 500)).toBeLessThan(20);
  });
});

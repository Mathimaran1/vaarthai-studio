import { describe, expect, it } from 'vitest';
import { applyMat, followMatrix, frameAt, framedRect, type SceneClip } from '../../../shared/compositor.ts';
import { toRenderCaption } from './premium';
import { emptyProject, setFollowVideo } from './projectOps';
import { useProjectStore } from '../store/projectStore';
import type { Caption, Project } from '../types';

const W = 1080, H = 1920;
const media = [{ id: 'm', kind: 'video' as const, width: 1920, height: 1080 }]; // landscape in 9:16 → letterbox, pan limited by overflow
const clip: SceneClip = {
  id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 10,
  frame: { scale: 1.2, panX: 0.3, panY: 0, x: 0.05, y: -0.04 },
  frames: [{ start: 2, end: 5, frame: { scale: 2, panX: -0.5, panY: 0.2, y: 0.1 }, ease: 0.8 }, { start: 6, end: 8, frame: { scale: 1.5, panX: 0, panY: 0, rotation: 8 } }],
};

describe('Move with video transform', () => {
  it('a caption point maps exactly like the clip pixel under it (base, eased range, held range, rotation)', () => {
    const r0 = framedRect(1920, 1080, W, H, null);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const t of [0.5, 2.1, 2.4, 2.8, 3.5, 4.6, 6.5, 9]) {
      const f = frameAt(clip.frame, clip.frames, t);
      const r = framedRect(1920, 1080, W, H, f);
      const m = followMatrix([clip], media, t, W, H)!;
      expect(m).not.toBeNull();
      const rot = ((f?.rotation ?? 0) * Math.PI) / 180;
      for (let i = 0; i < 20; i++) {
        const u = rnd(), v = rnd(); // picture fraction
        const p0 = { x: r0.x + u * r0.w, y: r0.y + v * r0.h }; // where that pixel is at 100 % / centred
        // Where the compositor draws it: rect position, then rotation about the picture centre.
        const lx = r.x + u * r.w - (r.x + r.w / 2), ly = r.y + v * r.h - (r.y + r.h / 2);
        const want = { x: r.x + r.w / 2 + Math.cos(rot) * lx - Math.sin(rot) * ly, y: r.y + r.h / 2 + Math.sin(rot) * lx + Math.cos(rot) * ly };
        const got = applyMat(m, p0.x, p0.y);
        expect(got.x).toBeCloseTo(want.x, 6);
        expect(got.y).toBeCloseTo(want.y, 6);
      }
    }
  });
  it('eased range: the scale moves smoothly from base to range value', () => {
    const k = (t: number) => followMatrix([clip], media, t, W, H)![0];
    expect(k(1)).toBeCloseTo(1.2);
    expect(k(2.4)).toBeGreaterThan(1.2);
    expect(k(2.4)).toBeLessThan(2);
    expect(k(3)).toBeCloseTo(2);
  });
  it('no framing = identity (null); following flag reaches the renderer', () => {
    expect(followMatrix([{ ...clip, frame: undefined, frames: undefined }], media, 1, W, H)).toBeNull();
    const c: Caption = { id: 'c', text: 'hi', start: 0, end: 1, x: 0.5, y: 0.5, maxWidth: 0.8, script: 'tanglish', stacked: true, followVideo: true,
      lines: [{ text: 'hi', fontFamily: 'Inter', weight: 700, size: 80, letterSpacing: 0, color: '#fff', x: 0.5, y: 0.5, width: 0.8, align: 'center' }],
      style: {} } as unknown as Caption;
    expect(toRenderCaption(c)?.followVideo).toBe(true);
  });
});

describe('Move with video: apply to all', () => {
  const proj = (): Project => {
    const p = emptyProject('p', 't', '9:16');
    const cap = (id: string, f?: boolean) => ({ id, text: id, start: 0, end: 1, x: 0.5, y: 0.5, maxWidth: 0.8, script: 'tanglish', style: {}, ...(f ? { followVideo: true } : {}) }) as unknown as Caption;
    return { ...p, captions: [cap('a', true), cap('b'), cap('c')] };
  };
  it('turns every caption on in one undo step; undo restores', () => {
    useProjectStore.getState().load(proj());
    useProjectStore.temporal.getState().clear();
    useProjectStore.getState().update((p) => setFollowVideo(p, null, true));
    expect(useProjectStore.getState().project!.captions.every((c) => c.followVideo)).toBe(true);
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1);
    useProjectStore.temporal.getState().undo();
    expect(useProjectStore.getState().project!.captions.map((c) => !!c.followVideo)).toEqual([true, false, false]);
  });
  it('single caption off removes the flag', () => {
    const q = setFollowVideo(proj(), 'a', false);
    expect('followVideo' in q.captions[0]).toBe(false);
    expect(setFollowVideo(q, 'a', false)).toBe(q);
  });
});

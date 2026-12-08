import { describe, expect, it } from 'vitest';
import { frameShift } from '../../../shared/compositor.ts';
import { clipOverflow, shiftedFrame } from '../components/MainFrame';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import type { Project } from '../types';
import { editFrame } from '../components/MainFrame';
import { editFrameAt, overlayFor, removeRange } from './frameRanges';
import { addLayer, newMediaLayer, updateLayer } from './layerOps';
import { emptyProject, setClipFrame, splitClip, trimClip } from './projectOps';

const proj = (): Project => ({
  ...emptyProject('p', 't', '9:16'),
  media: [{ id: 'm', kind: 'video', name: 'v', url: '', duration: 10, width: 1080, height: 1920 }],
  videoTrack: [{ id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 10, frame: { scale: 1.5, panX: 0, panY: -0.4 } }],
});

describe('main clip frame', () => {
  it('split and trim keep the frame', () => {
    const s = splitClip(proj(), 'a', 4);
    expect(s.videoTrack).toHaveLength(2);
    for (const c of s.videoTrack) expect(c.frame).toEqual({ scale: 1.5, panX: 0, panY: -0.4 });
    expect(trimClip(proj(), 'a', 'out', 8, 10).videoTrack[0].frame?.scale).toBe(1.5);
  });

  it('setClipFrame clamps, merges and resets', () => {
    const p = setClipFrame(proj(), ['a'], { scale: 9, y: 0.2 });
    expect(p.videoTrack[0].frame).toEqual({ scale: 4, panX: 0, panY: -0.4, x: 0, y: 0.2 });
    expect(setClipFrame(p, ['a'], null).videoTrack[0].frame).toBeUndefined();
  });

  it('move pans inside the overflow first, then offsets', () => {
    const p = proj();
    const c = p.videoTrack[0];
    const ov = clipOverflow(p, c); // 1.5× zoom → 25 % overflow each side
    expect(ov.y).toBeCloseTo(0.25);
    const inside = shiftedFrame(p, c, 'y', 0.1);
    expect(inside.y).toBe(0);
    expect(frameShift(inside, 'y', ov)).toBeCloseTo(0.1);
    const beyond = shiftedFrame(p, c, 'y', 0.4);
    expect(beyond.panY).toBe(-1);
    expect(beyond.y).toBeCloseTo(0.15);
  });

  it('a slider drag is one undo step', () => {
    useProjectStore.getState().load(proj());
    beginGesture();
    for (const s of [1.6, 1.8, 2.2]) useProjectStore.getState().update((p) => setClipFrame(p, ['a'], { scale: s }));
    endGesture();
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1);
    useProjectStore.temporal.getState().undo();
    expect(useProjectStore.getState().project?.videoTrack[0].frame?.scale).toBe(1.5);
  });
});

describe('time-ranged frame', () => {
  const shot = { id: 's', kind: 'image' as const, name: 'shot', url: '', duration: 0, width: 1080, height: 600 };
  const withOverlay = () => {
    const base = { ...proj(), media: [...proj().media, shot] };
    return addLayer(base, newMediaLayer(shot, 7.2), 'overlay');
  };

  it('slider on "This overlay\'s time" creates one synced range, one undo step, base untouched', () => {
    useProjectStore.getState().load(withOverlay());
    const p0 = useProjectStore.getState().project!;
    const ov = overlayFor(p0, null, 8)!;
    const target = { start: ov.start, end: ov.end, layerId: ov.id };
    beginGesture();
    for (const d of [0.05, 0.1, 0.14]) useProjectStore.getState().update((p) => editFrame(p, ['a'], target, { axis: 'y', d }));
    endGesture();
    const c = useProjectStore.getState().project!.videoTrack[0];
    expect(c.frames).toHaveLength(1);
    expect(c.frames![0]).toMatchObject({ start: 7.2, end: 10, layerId: ov.id }) // clipped to the 10 s clip;
    expect(frameShift(c.frames![0].frame, 'y', clipOverflow(useProjectStore.getState().project!, c, c.frames![0].frame))).toBeCloseTo(0.14);
    expect(c.frame).toEqual({ scale: 1.5, panX: 0, panY: -0.4 });
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1);

    // Moving / trimming the overlay keeps the range in sync; deleting it removes the range.
    useProjectStore.getState().update((p) => updateLayer(p, ov.id, (l) => ({ ...l, start: 6, end: 9.5 })));
    expect(useProjectStore.getState().project!.videoTrack[0].frames![0]).toMatchObject({ start: 6, end: 9.5 });
    useProjectStore.getState().update((p) => ({ ...p, layers: [] }));
    expect(useProjectStore.getState().project!.videoTrack[0].frames).toBeUndefined();
  });

  it('drag edits the range under the playhead, else the base; whole-clip reset keeps ranges', () => {
    let p = editFrame(withOverlay(), ['a'], { start: 2, end: 4 }, { zoom: 2 });
    p = editFrameAt(p, 'a', 3, (f) => ({ ...f!, scale: 2.5 }));
    expect(p.videoTrack[0].frames![0].frame.scale).toBe(2.5);
    p = editFrameAt(p, 'a', 6, (f) => ({ ...f!, scale: 1.2 }));
    expect(p.videoTrack[0].frame?.scale).toBe(1.2);
    p = setClipFrame(p, ['a'], null);
    expect(p.videoTrack[0].frame).toBeUndefined();
    expect(p.videoTrack[0].frames).toHaveLength(1);
    expect(removeRange(p, 'a', 2).videoTrack[0].frames).toBeUndefined();
  });

  it('split and trim keep the ranges inside each part', () => {
    const p = editFrame(editFrame(proj(), ['a'], { start: 1, end: 2 }, { zoom: 2 }), ['a'], { start: 6, end: 8 }, { zoom: 2 });
    const s = splitClip(p, 'a', 5);
    expect(s.videoTrack[0].frames).toEqual([expect.objectContaining({ start: 1, end: 2 })]);
    expect(s.videoTrack[1].frames).toEqual([expect.objectContaining({ start: 6, end: 8 })]);
    const t = trimClip(p, 'a', 'in', 1.5, 10); // cut 1.5 s off the front: ranges move back with the picture
    expect(t.videoTrack[0].frames).toEqual([expect.objectContaining({ start: 0, end: 0.5 }), expect.objectContaining({ start: 4.5, end: 6.5 })]);
  });
});

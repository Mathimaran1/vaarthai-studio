import { describe, expect, it } from 'vitest';
import { animatedProps, ease, motionKeyframes, valueAt, visualLayersAt, type MediaLayer } from '../../../shared/layers.ts';
import { autoSfx } from '../components/StoryPanels';
import type { MediaItem, Project } from '../types';
import { addLayer, newMediaLayer, newTextLayer, setProp, toggleKeyframe, trackFree } from './layerOps';
import { clipDur, repack } from './projectOps';

const photo: MediaItem = { id: 'm1', kind: 'image', name: 'p.jpg', url: '/p.jpg', duration: 5, width: 1600, height: 1000 } as MediaItem;
const empty = (): Project => ({ id: 'p', name: 'p', ratio: '9:16', media: [photo], videoTrack: [], musicTrack: [], captions: [], updatedAt: '' }) as Project;

describe('keyframes', () => {
  it('eases between keyframes and holds outside', () => {
    const k = [{ t: 0, v: 0, ease: 'linear' as const }, { t: 1, v: 10, ease: 'linear' as const }];
    expect(valueAt(k, -1, 5)).toBe(0);
    expect(valueAt(k, 0.5, 5)).toBeCloseTo(5);
    expect(valueAt(k, 2, 5)).toBe(10);
    expect(valueAt(undefined, 0.5, 7)).toBe(7);
    expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5);
    expect(ease('spring', 1)).toBeCloseTo(1, 2);
  });

  it('diamond toggles a keyframe and setProp writes at the playhead', () => {
    let l = newMediaLayer(photo, 2) as MediaLayer;
    l = toggleKeyframe(l, 'scale', 1, 2) as MediaLayer; // keyframe at layer time 0
    l = setProp(l, 'scale', 1.5, 4) as MediaLayer; // has keyframes → new key at t=2
    expect(l.keyframes!.scale!.map((k) => [k.t, k.v])).toEqual([[0, 1], [2, 1.5]]);
    expect(animatedProps(l, 3).scale).toBeGreaterThan(1);
    expect(animatedProps(l, 3).scale).toBeLessThan(1.5);
    l = toggleKeyframe(l, 'scale', 1.5, 4) as MediaLayer; // remove second
    l = toggleKeyframe(l, 'scale', 1, 2) as MediaLayer; // remove first → no keyframes left
    expect(l.keyframes?.scale).toBeUndefined();
  });

  it('Ken Burns zooms in over the layer', () => {
    const k = motionKeyframes('kenburns-in', 3);
    expect(k.scale![0].v).toBeLessThan(k.scale![k.scale!.length - 1].v);
  });
});

describe('tracks', () => {
  it('overlapping overlays go to a new overlay track; draw order is bottom-first then text', () => {
    let p = empty();
    const a = newMediaLayer(photo, 0);
    const b = newMediaLayer(photo, 1);
    p = addLayer(p, a, 'overlay');
    p = addLayer(p, b, 'overlay');
    const overlays = p.layerTracks!.filter((t) => t.kind === 'overlay');
    expect(overlays).toHaveLength(2);
    expect(trackFree(p, overlays[0].id, 10, 11)).toBe(true);
    const t = newTextLayer('hook', 1);
    p = addLayer(p, t, 'text');
    expect(p.layerTracks![0].kind).toBe('text'); // text tracks on top
    const order = visualLayersAt(p.layers!, p.layerTracks!, 1.5).map((l) => l.id);
    expect(order).toEqual([a.id, b.id, t.id]); // Overlay 1 (a) drawn first, newer overlay above, text last
  });

  it('clip speed changes timeline length', () => {
    const clips = repack([{ id: 'a', mediaId: 'v', trackStart: 0, in: 0, out: 4, speed: 2 }, { id: 'b', mediaId: 'v', trackStart: 0, in: 4, out: 6 }]);
    expect(clipDur(clips[0])).toBe(2);
    expect(clips[1].trackStart).toBe(2);
  });

  it('auto SFX: whoosh on transitions, swoosh on cuts, pop on text; reruns replace', () => {
    let p: Project = { ...empty(), videoTrack: [
      { id: 'a', mediaId: 'v', trackStart: 0, in: 0, out: 3 },
      { id: 'b', mediaId: 'v', trackStart: 3, in: 3, out: 6, transitionIn: { type: 'flash', duration: 0.3 } },
      { id: 'c', mediaId: 'v', trackStart: 6, in: 6, out: 9 },
    ] };
    p = addLayer(p, newTextLayer('hook', 0.5), 'text');
    const pack = [{ id: 'whoosh', duration: 0.8 }, { id: 'swoosh', duration: 0.45 }, { id: 'pop', duration: 0.18 }] as never;
    const r1 = autoSfx(p, 0.4, pack);
    const sfx = (q: Project) => (q.layers ?? []).filter((l) => l.kind === 'sfx').map((l) => (l.kind === 'sfx' ? `${l.sfx}@${l.volume}` : ''));
    expect(sfx(r1.project).sort()).toEqual(['pop@0.4', 'swoosh@0.4', 'whoosh@0.4']);
    expect(sfx(autoSfx(r1.project, 0.4, pack).project)).toHaveLength(3);
  });
});

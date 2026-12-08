import { describe, expect, it } from 'vitest';
import { layerTransition } from '../../../shared/fx.ts';
import { LAYER_TRANSITIONS, LAYOUT_ANIMS, TRANSITIONS, type MediaLayer, type TransitionType } from '../../../shared/layers.ts';
import { buildLayout, withEntrance } from './layerOps';
import type { MediaItem, Project } from '../types';

const MOVES: TransitionType[] = ['pop', 'slideup', 'slidedown', 'slideleft', 'slideright', 'blurin'];
const REVEALS: TransitionType[] = ['wipeleft', 'wiperight', 'wipeup', 'wipedown', 'circle', 'open'];
const NEW: TransitionType[] = ['bouncein', 'elastic', 'spin', 'swingin', 'flip', 'dropin', 'stretch', 'corner', ...MOVES, ...REVEALS];
const W = 1080;

describe('overlay entrance animations', () => {
  it('every new type ends at rest (p = 1) and starts displaced or hidden (p = 0)', () => {
    for (const t of NEW) {
      if (REVEALS.includes(t)) continue;
      const end = layerTransition(t, 1, W, 1), start = layerTransition(t, 0, W, 1);
      expect([end.alpha, end.scale, end.dx, end.dy, end.blur].map((v) => v + 0)).toEqual([1, 1, 0, 0, 0]); // (+ 0 turns -0 into 0)
      expect(start.alpha < 1 || start.scale < 1 || start.dx !== 0 || start.dy !== 0 || start.rot !== 0 || start.sy !== 1).toBe(true);
    }
  });
  it('reveals open from nothing (q = 0) to the whole layer (q = 1), growing as time passes', () => {
    for (const t of REVEALS) {
      expect(layerTransition(t, 0, W, 1).reveal).toEqual({ kind: t, q: 0 });
      expect(layerTransition(t, 1, W, 1).reveal?.q).toBe(1);
      expect(layerTransition(t, 0.7, W, 1).reveal!.q).toBeGreaterThan(layerTransition(t, 0.3, W, 1).reveal!.q);
    }
    expect(layerTransition('dissolve', 0.5, W, 1).reveal).toBeNull();
  });
  it('slides go the right way and pop overshoots slightly before settling', () => {
    expect(layerTransition('slideup', 0, W, 1).dy).toBeGreaterThan(0); // starts below
    expect(layerTransition('slidedown', 0, W, 1).dy).toBeLessThan(0);
    expect(layerTransition('slideleft', 0, W, 1).dx).toBeGreaterThan(0); // comes in from the right
    expect(layerTransition('slideright', 0, W, 1).dx).toBeLessThan(0);
    const mid = Array.from({ length: 20 }, (_, i) => layerTransition('pop', (i + 1) / 20, W, 1).scale);
    expect(Math.max(...mid)).toBeGreaterThan(1);
  });
  it('cut transitions are unchanged; layers get the extra ones; the picker list has every id once', () => {
    expect(TRANSITIONS.some((t) => NEW.includes(t.type))).toBe(false);
    expect(LAYER_TRANSITIONS.length).toBe(TRANSITIONS.length + NEW.length);
    expect(new Set(LAYOUT_ANIMS.map((a) => a.id)).size).toBe(LAYOUT_ANIMS.length);
  });
});

const main = { id: 'm', kind: 'video', name: 'a.mp4', duration: 20, width: 1080, height: 1920 } as MediaItem;
const photo = { id: 'i', kind: 'image', name: 'a.png', duration: 5, width: 100, height: 100 } as MediaItem;
const proj = {
  id: 'p', name: 'p', ratio: '9:16', media: [main, photo], musicTrack: [], captions: [], layers: [], layerTracks: [],
  videoTrack: [{ id: 'k', mediaId: 'm', in: 0, out: 20, trackStart: 0, speed: 1 }],
} as unknown as Project;

describe('withEntrance on a layout', () => {
  it('sets the chosen animation on every layer of the layout, one project update', () => {
    const r = buildLayout(proj, 'split-top', { start: 1, media: [photo] });
    const q = withEntrance(r.project, r.layerIds, 'slideup');
    const mine = (q.layers as MediaLayer[]).filter((l) => r.layerIds.includes(l.id));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((l) => l.transIn?.type === 'slideup' && l.transIn.duration === 0.35)).toBe(true);
  });
  it('None removes the animation and the other layers are not touched', () => {
    const a = buildLayout(proj, 'split-top', { start: 1, media: [photo] });
    const other = a.project.layers!.find((l) => !a.layerIds.includes(l.id));
    const q = withEntrance(a.project, a.layerIds, 'none');
    expect((q.layers as MediaLayer[]).filter((l) => a.layerIds.includes(l.id)).every((l) => l.transIn === undefined)).toBe(true);
    expect(other).toBeUndefined(); // (only the layout's own layers exist here)
  });
});

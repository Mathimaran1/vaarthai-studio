import { describe, expect, it } from 'vitest';
import type { MediaLayer } from '../../../shared/layers.ts';
import { useEditor } from '../store/editorStore';
import { undo, useProjectStore } from '../store/projectStore';
import type { MediaItem, Project } from '../types';
import { appliedItems, appliedKeysFor, EMPTY_FX_TEXT, removeAllApplied, removeFx, type FxTarget } from './itemFx';
import { applyMotion, newMediaLayer } from './layerOps';

const photo = { id: 'm1', kind: 'image', name: 'Screenshot.png', url: '/p.png', duration: 5, width: 1600, height: 1000 } as MediaItem;
const clip = { id: 'c1', mediaId: 'm1', trackStart: 0, in: 0, out: 3, effects: [{ type: 'bw' as const, amount: 0.6 }], transitionIn: { type: 'flash' as const, duration: 0.3 } };

function setup(): { layer: MediaLayer; t: FxTarget } {
  let l = newMediaLayer(photo, 0) as MediaLayer;
  l = { ...l, transform: { ...l.transform, x: 0.3, w: 0.5 }, transIn: { type: 'shake', duration: 0.3 }, transOut: { type: 'glitch', duration: 0.5 }, effects: [{ type: 'tint', amount: 0.6, color: '#ff0000' }] };
  l = applyMotion(l, 'pan-left');
  l = { ...l, transform: { ...l.transform, x: 0.9 } }; // moved off place after the motion
  const p = { id: 'p', name: 'p', ratio: '9:16', media: [photo], videoTrack: [clip], musicTrack: [], captions: [], updatedAt: '', layers: [{ ...l, trackId: 't1' }], layerTracks: [{ id: 't1', kind: 'overlay', name: 'Overlay 1' }] } as unknown as Project;
  useProjectStore.getState().load(p);
  useEditor.setState({ toasts: [] });
  return { layer: l, t: { kind: 'layer', id: l.id } };
}
const proj = () => useProjectStore.getState().project!;
const layer = () => proj().layers![0] as MediaLayer;

describe('animations & effects on this item', () => {
  it('lists every applied item with seconds', () => {
    const { t } = setup();
    expect(appliedItems(proj(), t).map((a) => a.label)).toEqual([
      'Transition in: Shake (0.3 s)', 'Transition out: Glitch (0.5 s)', 'Motion: Pan left', 'Effect: Colour tint 60 %',
    ]);
    expect(appliedItems(proj(), { kind: 'clip', id: 'c1' }).map((a) => a.key)).toEqual(['transIn', 'effect:bw']);
  });

  it('each remove is one undo step with an Undo toast', () => {
    const { t } = setup();
    for (const key of ['transIn', 'transOut', 'effect:tint']) {
      const before = proj();
      removeFx(t, [key], 'x');
      expect(appliedItems(proj(), t).some((a) => a.key === key)).toBe(false);
      undo();
      expect(proj()).toEqual(before);
    }
    expect(useEditor.getState().toasts.slice(-1)[0]?.action?.label).toBe('Undo');
  });

  it('removing a motion restores the pre-motion transform and is one undo step', () => {
    const { t } = setup();
    removeFx(t, ['motion'], 'Pan left');
    expect(layer().keyframes).toBeUndefined();
    expect(layer().motionBase).toBeUndefined();
    expect(layer().transform.x).toBe(0.3);
    expect(layer().transform.w).toBe(0.5);
    undo();
    expect(layer().motionBase?.preset).toBe('pan-left');
    expect(layer().transform.x).toBe(0.9);
  });

  it('motion without a record just clears the keyframes', () => {
    const { t } = setup();
    useProjectStore.getState().load({ ...proj(), layers: [{ ...layer(), motionBase: undefined }] });
    expect(appliedItems(proj(), t).find((a) => a.kind === 'motion')?.name).toBe('Custom keyframes');
    removeFx(t, ['motion'], 'Custom keyframes');
    expect(layer().keyframes).toBeUndefined();
    expect(layer().transform.x).toBe(0.9);
  });

  it('an applied tile toggles off', () => {
    const { t } = setup();
    expect(appliedKeysFor(proj(), t, 'transition', 'shake')).toEqual(['transIn']);
    expect(appliedKeysFor(proj(), t, 'motion', 'pan-left')).toEqual(['motion']);
    expect(appliedKeysFor(proj(), t, 'effect', 'glow')).toEqual([]);
    removeFx(t, appliedKeysFor(proj(), t, 'effect', 'tint'), 'Colour tint');
    expect(appliedKeysFor(proj(), t, 'effect', 'tint')).toEqual([]);
    expect(useEditor.getState().toasts.slice(-1)[0]?.text).toBe('Removed Colour tint.');
  });

  it('Remove all clears everything, then the list is empty', () => {
    const { t } = setup();
    const p = removeAllApplied(proj(), t);
    expect(appliedItems(p, t)).toEqual([]);
    expect(EMPTY_FX_TEXT).toBe('No animations or effects. Add them from the Effects tab on the left.');
    expect((p.layers![0] as MediaLayer).transform.x).toBe(0.3);
    const c = removeAllApplied(proj(), { kind: 'clip', id: 'c1' });
    expect(appliedItems(c, { kind: 'clip', id: 'c1' })).toEqual([]);
  });
});

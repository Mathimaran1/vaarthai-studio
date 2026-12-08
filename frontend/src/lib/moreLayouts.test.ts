import { describe, expect, it } from 'vitest';
import { layerTransition } from '../../../shared/fx.ts';
import { FULL_FRAME, LAYER_TRANSITIONS, LAYOUTS, layoutPlan, MOTION_PRESETS, motionKeyframes, type MediaLayer } from '../../../shared/layers.ts';
import { moveLayout, setLayoutMotion } from './layerOps';

describe('layouts', () => {
  it('every layout places something inside the frame', () => {
    for (const { id } of LAYOUTS) {
      const plan = layoutPlan(id);
      const all = [...plan.broll, ...(plan.speaker ? [plan.speaker] : [])];
      expect(all.length, id).toBeGreaterThan(0);
      for (const { transform: t } of all) {
        for (const v of [t.x, t.y]) expect(v, id).toBeGreaterThan(0), expect(v, id).toBeLessThan(1);
      }
    }
  });
});

describe('entrances and motion', () => {
  it('every entrance ends with the layer exactly in place', () => {
    for (const { type } of LAYER_TRANSITIONS) {
      const r = layerTransition(type, 1, 1080, 3);
      expect([r.scale, r.sx, r.sy].map((v) => Math.round(v * 100)), type).toEqual([100, 100, 100]);
      expect(Math.abs(r.dx) + Math.abs(r.dy) + Math.abs(r.rot), type).toBeLessThan(1);
    }
  });
  it('motion stays around the layer’s own place', () => {
    const base = { ...FULL_FRAME, x: 0.7, y: 0.2, w: 0.4, h: 0.3, rotation: 7 };
    for (const { id } of MOTION_PRESETS) {
      const k = motionKeyframes(id, 5, base);
      for (const f of k.y ?? []) expect(Math.abs(f.v - base.y), id).toBeLessThan(0.05);
      for (const f of k.w ?? []) expect(f.v / base.w, id).toBeLessThan(1.1);
      for (const f of k.rotation ?? []) expect(Math.abs(f.v - base.rotation), id).toBeLessThan(5);
    }
  });
});

describe('layouts with motion', () => {
  const layer = { kind: 'media', id: 'a', start: 0, end: 3, transform: { ...FULL_FRAME, y: 0.2, w: 0.4, h: 0.3 } } as unknown as MediaLayer;
  it('resizing keeps the motion around the new box, and None restores a still layer', () => {
    const moving = setLayoutMotion(layer, 'float');
    const moved = moveLayout(moving, (l) => ({ ...l, transform: { ...l.transform, y: 0.7 } }));
    for (const k of moved.keyframes!.y!) expect(Math.abs(k.v - 0.7)).toBeLessThan(0.05);
    const still = setLayoutMotion(moved, 'none');
    expect(still.keyframes).toBeUndefined();
    expect(still.transform.y).toBe(0.7);
  });
});

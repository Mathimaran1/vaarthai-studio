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

describe('reference reel 2 layouts', () => {
  it('Tilted columns: three overlapping tilted columns that cover the frame width', () => {
    const cols = layoutPlan('tilt-columns').broll.map((b) => b.transform);
    expect(cols).toHaveLength(3);
    expect(cols.map((t) => t.rotation)).toEqual([-2.5, 2.5, -2.5]);
    for (let i = 1; i < 3; i++) expect(cols[i - 1].x + cols[i - 1].w / 2).toBeGreaterThan(cols[i].x - cols[i].w / 2 + 0.05); // overlap
    expect(cols[0].x - cols[0].w / 2).toBeLessThan(0);
    expect(cols[2].x + cols[2].w / 2).toBeGreaterThan(1);
    for (const t of cols) expect(t.h).toBeGreaterThan(1);
  });
  it('Tilted side stack: two touching cards on the right, +4 deg, measured card shape on 4:3', () => {
    const [a, b] = layoutPlan('tilt-stack', 'straight', '#fff', 4 / 3).broll.map((x) => x.transform);
    expect([a.x, b.x, a.rotation]).toEqual([0.84, 0.84, 4]);
    expect(a.h).toBe(0.5);
    expect(a.y + a.h / 2).toBeCloseTo(b.y - b.h / 2);
    const [p] = layoutPlan('tilt-stack', 'straight', '#fff', 9 / 16).broll.map((x) => x.transform);
    expect((p.w * 9 / 16) / p.h).toBeCloseTo(0.69, 1); // same card pixel shape in 9:16
  });
  it('Tilted card on blur: speaker card over a blurred copy, 31 % x 60 % on 4:3', () => {
    const plan = layoutPlan('tilt-frame', 'straight', '#fff', 4 / 3);
    expect(plan.broll).toHaveLength(0);
    expect(plan.blurBackground).toBe(true);
    const t = plan.speaker!.transform;
    expect(t.rotation).toBe(2);
    expect(t.h).toBe(0.6);
    expect(t.w).toBeCloseTo(0.33, 2);
  });
});

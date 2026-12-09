import { describe, expect, it } from 'vitest';
import { effectFilter } from '../../../shared/fx.ts';
import type { MediaLayer } from '../../../shared/layers.ts';
import type { MediaItem, Project } from '../types';
import { DEFAULT_SPOTLIGHT, highlightItem, highlights, removeHighlight, removeSpotlight, spotlightPerson, spotlights } from './layerOps';
import { visualLayersAt } from '../../../shared/layers.ts';

const main = { id: 'm', kind: 'video', name: 'a.mp4', duration: 20, width: 1920, height: 1080 } as MediaItem;
const cut = { id: 'c', kind: 'video', name: 'cut.webm', duration: 10, width: 1920, height: 1080, alpha: true } as MediaItem;
const proj = {
  id: 'p', name: 'p', ratio: '9:16', media: [main], musicTrack: [], captions: [], layers: [], layerTracks: [],
  videoTrack: [{ id: 'k', mediaId: 'm', in: 2, out: 20, trackStart: 0, speed: 1 }],
} as unknown as Project;

describe('spotlightPerson', () => {
  it('dimmed, blurred copy under a glowing cut-out in front; one removal clears both', () => {
    const r = spotlightPerson(proj, { start: 0, end: 10, cut, srcStart: 2, look: { ...DEFAULT_SPOTLIGHT, bw: true } })!;
    const ls = r.project.layers as MediaLayer[];
    const back = ls.find((l) => l.id === r.backId)!, person = ls.find((l) => l.id === r.cutId)!;
    expect(back.mediaId).toBe('m');
    expect(back.blur).toBe(DEFAULT_SPOTLIGHT.blur);
    expect(back.effects!.map((e) => e.type)).toEqual(['bw', 'dim']);
    expect(person.mediaId).toBe('c');
    expect(person.front).toBe(true);
    expect(person.effects!.map((e) => [e.type, e.color])).toEqual([['outline', '#ff2a2a'], ['glow', undefined]]);
    expect(spotlights(r.project)).toHaveLength(1);
    expect(removeSpotlight(r.project, r.cutId).layers).toHaveLength(0);
  });
  it('outline is a coloured drop-shadow ring', () => {
    const f = effectFilter([{ type: 'outline', amount: 0.5, color: '#00ff00' }], 0, 2);
    expect(f.match(/drop-shadow/g)).toHaveLength(3);
    expect(f).toContain('#00ff00');
  });
  it('dim darkens the picture', () => {
    expect(effectFilter([{ type: 'dim', amount: 1 }], 0)).toBe('brightness(0.250)');
  });
});

describe('highlightItem', () => {
  const look = { dim: 0.6, blur: 8, bw: false };
  it('caption: dimming layer on the top text track for the caption span', () => {
    const p = { ...proj, captions: [{ id: 'c1', text: 'hi', start: 1, end: 3 }] } as unknown as Project;
    const r = highlightItem(p, { target: { kind: 'caption', id: 'c1' }, look })!;
    const h = highlights(r.project)[0];
    expect([h.start, h.end, h.blur]).toEqual([1, 3, 8]);
    expect(r.project.layerTracks![0].id).toBe(h.trackId);
    expect(removeHighlight(r.project, h.id).layerTracks).toHaveLength(0);
  });
  it('overlay: adjustment sits just beneath the overlay, so it dims what is below and not the overlay', () => {
    const s = spotlightPerson(proj, { start: 0, end: 10, cut, srcStart: 2, look: DEFAULT_SPOTLIGHT })!;
    const r = highlightItem(s.project, { target: { kind: 'layer', id: s.cutId }, look })!;
    const order = visualLayersAt(r.project.layers!, r.project.layerTracks!, 5).map((l) => l.id);
    expect(order.indexOf(r.id)).toBeGreaterThan(order.indexOf(s.backId));
    expect(order.indexOf(r.id)).toBeLessThan(order.indexOf(s.cutId));
  });
});

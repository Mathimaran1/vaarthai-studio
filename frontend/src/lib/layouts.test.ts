import { describe, expect, it } from 'vitest';
import { cornerPosition, layoutFor, layoutPlan, layoutSize, resizeLayout, visualLayersAt, type MediaLayer } from '../../../shared/layers.ts';
import { applySavedLayout, buildLayout, mainVideoBox, newMediaLayer, saveLayoutFrom, speakerLayer } from './layerOps';
import { emptyProject } from './projectOps';
import type { MediaItem, Project } from '../types';

const media = (id: string, kind: 'video' | 'image' = 'image', extra: Partial<MediaItem> = {}): MediaItem =>
  ({ id, kind, name: id, url: '', duration: kind === 'image' ? 5 : 10, width: 1080, height: 1920, ...extra }) as MediaItem;

const project = (withMain = true): Project => ({
  ...emptyProject('p', 't', '9:16'),
  media: [media('main', 'video', { duration: 60 }), media('a'), media('b'), media('c'), media('d')],
  videoTrack: withMain ? [{ id: 'v1', mediaId: 'main', trackStart: 0, in: 2, out: 32, speed: 2 }] : [],
});

describe('layout size', () => {
  it('split position, side width and PiP size follow the slider and keep their anchor', () => {
    const top = layoutFor('split-top', 'wave', '#fff', 0.6).transform;
    expect([top.y, top.h]).toEqual([0.3, 0.6]); // top edge stays at 0
    const bottom = resizeLayout(layoutFor('split-bottom').transform, 'split-bottom', 0.5);
    expect(bottom.y + bottom.h / 2).toBeCloseTo(1, 5); // bottom edge stays at 1
    const side = resizeLayout(layoutFor('side').transform, 'side', 0.3);
    expect(side.x + side.w / 2).toBeCloseTo(1, 5);
    const pip = resizeLayout(layoutFor('pip-circle').transform, 'pip-circle', 0.5);
    expect(pip.h).toBeCloseTo(0.5 * 9 / 16, 4); // circle stays round on a 9:16 frame
    expect(pip.x + pip.w / 2).toBeLessThanOrEqual(1); // kept inside the frame
    expect(layoutSize(pip, 'pip-circle')).toBe(0.5);
    expect(resizeLayout(layoutFor('split-top').transform, 'split-top', 5).h).toBe(0.8); // clamped to the range
  });

  it('PiP corners sit inside the frame with a margin', () => {
    const t = cornerPosition(layoutFor('pip-card').transform, 'bl');
    expect(t.x - t.w / 2).toBeCloseTo(0.04, 5);
    expect(t.y + t.h / 2).toBeLessThan(1);
  });
});

describe('new layouts', () => {
  it('3-way split has two B-roll slots, grid four, frame only the speaker, reveal B-roll + round speaker', () => {
    expect(layoutPlan('split3').broll).toHaveLength(2);
    expect(layoutPlan('grid').broll.map((s) => [s.transform.x, s.transform.y])).toEqual([[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]);
    const frame = layoutPlan('frame');
    expect([frame.broll.length, !!frame.speaker, frame.blurBackground]).toEqual([0, true, true]);
    const reveal = layoutPlan('reveal', 'straight', '#fff', 16 / 9);
    expect(reveal.speaker!.mask!.shape).toBe('circle');
    expect(reveal.speaker!.transform.h).toBeCloseTo(reveal.speaker!.transform.w * 16 / 9, 3);
  });

  it('grid puts four photos on separate tracks over the same span', () => {
    const p = project();
    const r = buildLayout(p, 'grid', { start: 3, media: p.media.slice(1) });
    const ls = (r.project.layers ?? []) as MediaLayer[];
    expect(ls).toHaveLength(4);
    expect(new Set(ls.map((l) => l.trackId)).size).toBe(4);
    expect(ls.every((l) => l.start === 3 && l.end === ls[0].end && l.layout === 'grid')).toBe(true);
  });

  it('circle reveal draws the in-sync speaker above the B-roll', () => {
    const p = project();
    const r = buildLayout(p, 'reveal', { start: 4, media: [p.media[1]] });
    const order = visualLayersAt(r.project.layers ?? [], r.project.layerTracks ?? [], 5).map((l) => (l as MediaLayer).mediaId);
    expect(order).toEqual(['a', 'main']);
    const sp = (r.project.layers ?? []).find((l) => (l as MediaLayer).mediaId === 'main') as MediaLayer;
    expect(sp.in).toBe(2 + 4 * 2); // clip in + 4 s at 2x
    expect(sp.speed).toBe(2);
    expect(sp.muted).toBe(true);
  });

  it('frame card adds a blur layer and the speaker; without a main video it reports it', () => {
    const r = buildLayout(project(), 'frame', { start: 1, media: [] });
    expect((r.project.layers ?? []).map((l) => l.kind)).toEqual(['adjust', 'media']);
    expect((r.project.layers ?? [])[0]).toMatchObject({ blur: 40 });
    expect(buildLayout(project(false), 'frame', { start: 1, media: [] }).missingSpeaker).toBe(true);
  });

  it('a selected overlay fills the first slot instead of a new layer', () => {
    const p = project();
    const target = { ...newMediaLayer(p.media[1], 2), trackId: 'x' };
    const q = { ...p, layerTracks: [{ id: 'x', kind: 'overlay' as const, name: 'Overlay 1' }], layers: [target] };
    const r = buildLayout(q, 'split3', { start: 0, media: [p.media[2]], target });
    expect(r.layerIds[0]).toBe(target.id);
    expect(r.project.layers).toHaveLength(2);
    expect((r.project.layers ?? []).every((l) => l.start === target.start)).toBe(true);
  });
});

describe('speaker copy and person cut-out timing', () => {
  it('stays in sync with the main clip and clips to it; a cut-out file starts at its own offset', () => {
    const p = project();
    const l = speakerLayer(p, 10, 100)!;
    expect([l.start, l.end, l.in, l.out]).toEqual([10, 15, 22, 32]); // clip ends at 15 s on the timeline (30 s at 2x)
    const cut = speakerLayer(p, 10, 12, { mediaId: 'cut', fileIn: 22 })!;
    expect([cut.mediaId, cut.in, cut.out]).toEqual(['cut', 0, 4]);
    expect(speakerLayer(project(false), 1, 2)).toBeNull();
  });

  it('the cut-out box matches how the main video is drawn', () => {
    const p = { ...project(), media: [media('wide', 'video', { width: 1920, height: 1080 })] };
    expect(mainVideoBox(p, 'wide')).toMatchObject({ w: 1, h: 0.316 });
  });
});

describe('my layouts', () => {
  it('saves size, position and shape of an overlay and applies them to another', () => {
    const p = project();
    const a = { ...newMediaLayer(p.media[1], 0), transform: { ...resizeLayout(layoutFor('pip-card').transform, 'pip-card', 0.6), x: 0.4 }, mask: layoutFor('pip-card').mask, layout: 'pip-card' as const };
    const saved = saveLayoutFrom(a, '  ');
    expect(saved.name).toBe('My layout');
    const b = applySavedLayout(newMediaLayer(p.media[2], 3), saved);
    expect([b.transform.w, b.transform.x, b.mask?.shape, b.layout, b.start]).toEqual([0.6, 0.4, 'round', 'pip-card', 3]);
  });
});

describe('text behind person panel', () => {
  it('range: selected text layer, else the text layer under the playhead, else 5 s from the playhead', async () => {
    const { defaultRange } = await import('../components/BehindPersonPanel');
    const p = { ...project(), layers: [{ kind: 'text', id: 'h', trackId: 't', start: 11, end: 14 } as never] };
    expect(defaultRange(p, { kind: 'layer', id: 'h' }, 30)).toEqual([11, 14]);
    expect(defaultRange(p, null, 12.55)).toEqual([11, 14]);
    expect(defaultRange(p, null, 20)).toEqual([20, 25]);
  });

  it('only promises a sharp 4K export when the video is 4K', async () => {
    const { sharpNote } = await import('../components/BehindPersonPanel');
    expect(sharpNote(2160, 3840)).toContain('stays sharp in a 4K export');
    expect(sharpNote(480, 854)).toContain('small video, so a 4K export will not be sharper');
    expect(sharpNote(480, 854)).not.toContain('stays sharp');
  });
});

import { describe, expect, it } from 'vitest';
import { chromaKey } from '../../../shared/fx.ts';
import { keySettingsFor, backdropOf, removeReplacedBackground, replaceBackground, replaceBackgroundKey } from './layerOps';
import type { MediaItem, Project } from '../types';
import type { MediaLayer } from '../../../shared/layers.ts';

const main = { id: 'm', kind: 'video', name: 'a.mp4', duration: 20, width: 1080, height: 1920 } as MediaItem;
const cut = { id: 'c', kind: 'video', name: 'cut.webm', duration: 10, width: 1080, height: 1920, alpha: true } as MediaItem;
const png = { id: 'b', kind: 'image', name: 'bg.png', duration: 5, width: 1080, height: 1920 } as MediaItem;
const loopVid = { id: 'v', kind: 'video', name: 'bg.mp4', duration: 4, width: 1920, height: 1080 } as MediaItem;
const proj = {
  id: 'p', name: 'p', ratio: '9:16', media: [main], musicTrack: [], captions: [], layers: [], layerTracks: [],
  videoTrack: [{ id: 'k', mediaId: 'm', in: 2, out: 20, trackStart: 0, speed: 1 }],
} as unknown as Project;

describe('replaceBackground', () => {
  it('backdrop first, cut-out on a higher track and in front of text', () => {
    const r = replaceBackground(proj, { start: 0, end: 10, cut, srcStart: 2, backdrop: png })!;
    const ls = r.project.layers as MediaLayer[];
    const back = ls.find((l) => l.id === r.backdropId)!, person = ls.find((l) => l.id === r.cutId)!;
    expect(back.mediaId).toBe('b');
    expect(person.mediaId).toBe('c');
    expect(person.front).toBe(true);
    expect([back.start, back.end, person.start, person.end]).toEqual([0, 10, 0, 10]);
    const tracks = r.project.layerTracks!.map((t) => t.id);
    expect(tracks.indexOf(person.trackId)).toBeLessThan(tracks.indexOf(back.trackId)); // earlier = drawn on top
    expect(r.project.media.map((m) => m.id).sort()).toEqual(['b', 'c', 'm']);
  });
  it('backdrop covers the whole frame (fill) and is muted', () => {
    const r = replaceBackground(proj, { start: 0, end: 10, cut, srcStart: 2, backdrop: loopVid })!;
    const back = (r.project.layers as MediaLayer[]).find((l) => l.id === r.backdropId)!;
    expect(back.transform.h).toBe(1);
    expect(back.transform.w).toBeGreaterThan(1); // 16:9 video filling a 9:16 frame
    expect(back.muted).toBe(true);
    expect(back.loop).toBe(true); // 4 s video under 10 s
    expect(back.out - back.in).toBe(4);
  });
  it('cut-out file time lines up with the main clip', () => {
    const r = replaceBackground(proj, { start: 3, end: 8, cut, srcStart: 5, backdrop: png })!;
    const person = (r.project.layers as MediaLayer[]).find((l) => l.id === r.cutId)!;
    expect(person.in).toBe(0); // clip.in 2 + 3 s = source 5 = cut-out file time 0
    expect(person.out).toBe(5);
  });
  it('returns null outside the main video', () => {
    expect(replaceBackground(proj, { start: 30, end: 35, cut, srcStart: 0, backdrop: png })).toBeNull();
  });
  it('finds and removes the pair, leaving other overlays alone', () => {
    const r = replaceBackground(proj, { start: 0, end: 10, cut, srcStart: 2, backdrop: png })!;
    const person = (r.project.layers as MediaLayer[]).find((l) => l.id === r.cutId)!;
    expect(backdropOf(r.project, person)?.id).toBe(r.backdropId);
    expect(removeReplacedBackground(r.project, r.cutId).layers).toHaveLength(0);
  });
  it('green screen: the speaker is the main clip itself with the screen colour keyed out, no cut-out file', () => {
    const r = replaceBackgroundKey(proj, { start: 0, end: 10, backdrop: png, color: '#8caa28' })!;
    const ls = r.project.layers as MediaLayer[];
    const person = ls.find((l) => l.id === r.cutId)!;
    expect(person.mediaId).toBe('m');
    expect(person.front).toBe(true);
    expect(person.chroma).toMatchObject({ on: true, color: '#8caa28' });
    expect(person.in).toBe(2); // same file time as the main clip
    expect(backdropOf(r.project, person)?.id).toBe(r.backdropId);
    expect(removeReplacedBackground(r.project, r.cutId).layers).toHaveLength(0);
    expect(replaceBackgroundKey(proj, { start: 30, end: 35, backdrop: png, color: '#00ff00' })).toBeNull();
  });
  it('key settings keep a grey shirt and remove the screen, for olive and for pure green', () => {
    for (const screen of ['#7c8736', '#00ff00', '#2850c8']) {
      const k = keySettingsFor(screen);
      const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const px = new Uint8ClampedArray([...hex(screen), 255, 205, 205, 205, 255, ...hex(screen).map((v, i) => v + [-14, 10, -8][i]), 255]); // screen, shirt, shaded screen
      chromaKey(px, k);
      expect(px[3]).toBeLessThan(20); // screen gone
      expect(px[7]).toBe(255); // shirt untouched
      expect(px[11]).toBeLessThan(60); // slightly shaded screen gone too
    }
  });
});

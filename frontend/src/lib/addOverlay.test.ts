import { describe, expect, it } from 'vitest';
import { addOverlayMedia } from './layerOps';
import type { MediaItem, Project } from '../types';

const proj = { id: 'p', name: 'p', ratio: '9:16', media: [], musicTrack: [], captions: [], videoTrack: [], layers: [], layerTracks: [] } as unknown as Project;
const img = { id: 'i', kind: 'image', name: 'a.png', duration: 5, width: 100, height: 100 } as MediaItem;
const vid = { id: 'v', kind: 'video', name: 'a.mp4', duration: 12, width: 1080, height: 1920 } as MediaItem;

describe('addOverlayMedia', () => {
  it('image is 5 s on a new track', () => {
    const r = addOverlayMedia(proj, img, 2);
    const l = r.project.layers![0];
    expect(l.end - l.start).toBe(5);
    expect(l.start).toBe(2);
    expect(r.project.layerTracks).toHaveLength(1);
  });
  it('video uses full length; busy track gets a new track', () => {
    const a = addOverlayMedia(proj, vid, 0);
    const b = addOverlayMedia(a.project, vid, 3, a.project.layerTracks![0].id);
    expect(a.project.layers![0].end).toBe(12);
    expect(b.project.layerTracks).toHaveLength(2);
    expect(b.project.layers![1].trackId).not.toBe(b.project.layers![0].trackId);
  });
  it('free track is reused when asked', () => {
    const a = addOverlayMedia(proj, img, 0);
    const b = addOverlayMedia(a.project, img, 6, a.project.layerTracks![0].id);
    expect(b.project.layerTracks).toHaveLength(1);
  });
});

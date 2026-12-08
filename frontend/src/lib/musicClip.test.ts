import { beforeEach, describe, expect, it } from 'vitest';
import { useEditor } from '../store/editorStore';
import { undo, useProjectStore } from '../store/projectStore';
import type { AudioClip, MediaItem, Project } from '../types';
import { addMusic, splitAtPlayhead } from './editorActions';
import { addMusicAt, fitMusicToVideo, musicFadeGain, timelineDuration } from './projectOps';

const vid = { id: 'v', kind: 'video', name: 'v.mp4', url: '/v.mp4', duration: 46, width: 1080, height: 1920 } as MediaItem;
const song = { id: 's', kind: 'audio', name: 'song.mp3', url: '/s.mp3', duration: 108.3 } as MediaItem;
const music = (o: Partial<AudioClip> = {}): AudioClip => ({ id: 'm1', mediaId: 's', trackStart: 2, in: 10, out: 30, volume: 0.4, duck: true, fadeIn: 1, fadeOut: 2, ...o });
const proj = (musicTrack: AudioClip[], withVideo = true): Project => ({
  id: 'p', name: 'p', ratio: '9:16', media: [vid, song], captions: [], updatedAt: '', musicTrack,
  videoTrack: withVideo ? [{ id: 'c1', mediaId: 'v', trackStart: 0, in: 0, out: 46 }] : [],
}) as Project;

const load = (p: Project, time: number, selection: { kind: 'music' | 'video'; id: string } | null) => {
  useProjectStore.getState().load(p);
  useProjectStore.temporal.getState().clear();
  useEditor.setState({ time, selection, toasts: [] });
};
const now = () => useProjectStore.getState().project!;

describe('split music at the playhead', () => {
  beforeEach(() => useEditor.setState({ toasts: [] }));

  it('splits the selected music clip: times, source in/out, fades, one undo step', () => {
    load(proj([music()]), 7, { kind: 'music', id: 'm1' });
    splitAtPlayhead();
    const [a, b] = now().musicTrack;
    expect(now().musicTrack).toHaveLength(2);
    expect(a).toMatchObject({ id: 'm1', trackStart: 2, in: 10, out: 15, fadeIn: 1, volume: 0.4, duck: true });
    expect(a.fadeOut).toBeUndefined();
    expect(b).toMatchObject({ trackStart: 7, in: 15, out: 30, fadeOut: 2, volume: 0.4, duck: true });
    expect(b.fadeIn).toBeUndefined();
    expect(useEditor.getState().selection).toEqual({ kind: 'music', id: b.id });
    expect(useProjectStore.temporal.getState().pastStates).toHaveLength(1);
    undo();
    expect(now().musicTrack).toEqual([music()]);
  });

  it('with nothing selected splits the music under the playhead when no video is there', () => {
    load(proj([music({ trackStart: 40, in: 0, out: 20 })]), 50, null);
    splitAtPlayhead();
    expect(now().musicTrack.map((c) => [c.trackStart, c.in, c.out])).toEqual([[40, 0, 10], [50, 10, 20]]);
  });

  it('a selected video clip keeps priority over the music', () => {
    load(proj([music()]), 7, { kind: 'video', id: 'c1' });
    splitAtPlayhead();
    expect(now().videoTrack).toHaveLength(2);
    expect(now().musicTrack).toHaveLength(1);
  });
});

describe('music fades in the preview', () => {
  it('ramps linearly over fadeIn / fadeOut and multiplies to 1 in the middle', () => {
    const c = music(); // timeline 2 → 22
    expect(musicFadeGain(c, 2)).toBe(0);
    expect(musicFadeGain(c, 2.5)).toBeCloseTo(0.5);
    expect(musicFadeGain(c, 10)).toBe(1);
    expect(musicFadeGain(c, 21)).toBeCloseTo(0.5);
    expect(musicFadeGain(c, 22)).toBe(0);
    expect(musicFadeGain(music({ fadeIn: 0, fadeOut: 0 }), 2)).toBe(1);
  });

  it('gain stays within 0–1 for any time and fade length', () => {
    for (let i = 0; i < 500; i++) {
      const c = music({ fadeIn: Math.random() * 10, fadeOut: Math.random() * 10, out: 10 + 0.2 + Math.random() * 30 });
      const t = -5 + Math.random() * 50;
      const g = musicFadeGain(c, t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
    }
  });
});

describe('music never extends a project with a video', () => {
  it('addMusicAt trims long music to the video end with a 2 s fade out', () => {
    const c = addMusicAt(proj([]), song, 0).musicTrack[0];
    expect(c).toMatchObject({ in: 0, out: 46, fadeOut: 2, trackStart: 0 });
    const short = addMusicAt(proj([]), { ...song, duration: 20 } as MediaItem, 0).musicTrack[0];
    expect(short.out).toBe(20);
    expect(short.fadeOut).toBeUndefined();
    expect(addMusicAt(proj([], false), song, 0).musicTrack[0].out).toBe(108.3);
  });

  it('addMusic toasts about the trim', () => {
    load(proj([]), 0, null);
    addMusic(song, 0);
    const toasts = useEditor.getState().toasts;
    expect(toasts[toasts.length - 1]?.text).toBe('Music trimmed to the video length (1:48 → 0:46) with a 2 s fade out');
  });

  it('timeline duration ignores music past the video end; Fit to video trims it', () => {
    const p = proj([music({ trackStart: 0, in: 0, out: 108.3, fadeOut: undefined })]);
    expect(timelineDuration(p)).toBe(46);
    expect(timelineDuration(proj([music({ trackStart: 0, in: 0, out: 108.3 })], false))).toBeCloseTo(108.3);
    expect(fitMusicToVideo(p, 'm1').musicTrack[0]).toMatchObject({ out: 46, fadeOut: 2, fadeIn: 1 });
  });
});

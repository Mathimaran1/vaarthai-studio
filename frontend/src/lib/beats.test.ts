import { describe, expect, it } from 'vitest';
import { detectBeats } from '../../../shared/beats.ts';

/** A drum-like click every `period` s starting at `offset` s: a short burst that dies away fast, over a quiet hum. */
function clicks(bpm: number, offset: number, secs: number, sr = 22050): Float32Array {
  const out = new Float32Array(Math.floor(secs * sr));
  const period = 60 / bpm;
  for (let i = 0; i < out.length; i++) out[i] = 0.01 * Math.sin((2 * Math.PI * 110 * i) / sr);
  for (let t = offset; t < secs; t += period) {
    const s0 = Math.floor(t * sr);
    for (let k = 0; k < 0.08 * sr && s0 + k < out.length; k++) out[s0 + k] += 0.8 * Math.exp(-k / (0.015 * sr)) * Math.sin((2 * Math.PI * 80 * k) / sr);
  }
  return out;
}

describe('detectBeats', () => {
  for (const [bpm, off] of [[120, 0.2], [100, 0.35], [140, 0.1]] as const) {
    it(`finds ${bpm} BPM with the first beat near ${off} s`, () => {
      const r = detectBeats(clicks(bpm, off, 14), 22050)!;
      expect(r).not.toBeNull();
      expect(Math.abs(r.bpm - bpm)).toBeLessThan(1.5);
      const period = 60 / bpm;
      // every found beat is on the true grid within 30 ms
      const err = r.beats.map((b) => { const k = Math.round((b - off) / period); return Math.abs(b - (off + k * period)); });
      expect(Math.max(...err)).toBeLessThan(0.03);
      expect(r.beats.length).toBeGreaterThan(14 * (bpm / 60) - 3);
    });
  }
  it('returns null for something too short or silent', () => {
    expect(detectBeats(new Float32Array(22050), 22050)).toBeNull();
    expect(detectBeats(new Float32Array(22050 * 10), 22050)).toBeNull();
  });
});

import { beatPunch, beatTimes, clearBeats, setBeatMarkers, timelineBeats } from './beatOps';
import type { Project } from '../types';

const proj = () => ({
  id: 'p', name: 'p', ratio: '9:16', media: [], musicTrack: [], captions: [], markers: [{ id: 'br-1', time: 3, label: 'B-roll', kind: 'broll' }],
  videoTrack: [{ id: 'a', mediaId: 'm', trackStart: 0, in: 0, out: 6 }, { id: 'b', mediaId: 'm', trackStart: 6, in: 0, out: 4 }],
} as unknown as Project);

describe('beat sync on the project', () => {
  it('maps file beats to the timeline for the used part of the music, with its start and speed', () => {
    const t = timelineBeats({ trackStart: 2, in: 1, out: 4, speed: 1 }, [0.5, 1, 1.5, 2, 3.9, 4.5]);
    expect(t).toEqual([2, 2.5, 3, 4.9]);
    expect(timelineBeats({ trackStart: 0, in: 0, out: 4, speed: 2 }, [1, 2])).toEqual([0.5, 1]);
  });
  it('markers: replaces old beats, keeps the other markers', () => {
    const a = setBeatMarkers(setBeatMarkers(proj(), [1, 2, 3]), [4, 5]);
    expect(beatTimes(a)).toEqual([4, 5]);
    expect(a.markers!.some((m) => m.kind === 'broll')).toBe(true);
  });
  it('zoom pulse: a short zoom range on every Nth beat, inside the clip, ordered, never overlapping', () => {
    const p = setBeatMarkers(proj(), Array.from({ length: 16 }, (_, i) => i * 0.5 + 0.25)); // 0.25 … 7.75
    const q = beatPunch(p, 2, 0.1);
    const ranges = q.videoTrack.flatMap((c) => (c.frames ?? []).map((r) => ({ c: c.id, ...r })));
    expect(ranges.length).toBeGreaterThan(3);
    for (const r of ranges) { expect(r.frame.scale).toBeCloseTo(1.1, 3); expect(r.layerId).toBe('beat'); }
    expect(ranges.filter((r) => r.c === 'a').every((r) => r.start >= 0 && r.end <= 6)).toBe(true);
    ranges.slice(1).forEach((r, i) => { if (r.c === ranges[i].c) expect(r.start).toBeGreaterThanOrEqual(ranges[i].end); });
    // pulsing again replaces the old pulses rather than stacking them
    expect(beatPunch(q, 2, 0.1).videoTrack.flatMap((c) => c.frames ?? []).length).toBe(ranges.length);
  });
  it('keeps your own framing ranges and the clip base zoom', () => {
    const p = setBeatMarkers(proj(), [1, 2, 3, 4]);
    p.videoTrack[0].frame = { scale: 1.5, panX: 0, panY: 0 };
    p.videoTrack[0].frames = [{ start: 1.9, end: 2.5, frame: { scale: 2, panX: 0, panY: 0 } }];
    const q = beatPunch(p, 1, 0.1);
    const fr = q.videoTrack[0].frames!;
    expect(fr.some((r) => r.start === 1.9 && !r.layerId)).toBe(true);
    expect(fr.some((r) => r.start === 2)).toBe(false); // would overlap yours
    expect(fr.find((r) => r.layerId === 'beat')!.frame.scale).toBeCloseTo(1.65, 3);
  });
  it('clear removes beat markers and pulses only', () => {
    const q = clearBeats(beatPunch(setBeatMarkers(proj(), [1, 2, 3]), 1, 0.1));
    expect(beatTimes(q)).toEqual([]);
    expect(q.videoTrack.every((c) => !c.frames?.length)).toBe(true);
    expect(q.markers!.length).toBe(1);
  });
});

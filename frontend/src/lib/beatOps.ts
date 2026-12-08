// Beat sync: find the beats of a music clip, mark them on the ruler, and pulse the picture on them.
import { detectBeats } from '../../../shared/beats.ts';
import type { FrameRange } from '../../../shared/compositor.ts';
import type { AudioClip, Clip, MediaItem, Project } from '../types';
import { clipDur, uid } from './projectOps';

/** Decode an audio / video file to mono 22.05 kHz samples (all in the browser, nothing is uploaded). */
export async function decodeMono(url: string): Promise<{ samples: Float32Array; sr: number }> {
  const buf = await (await fetch(url)).arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, 22050);
  const audio = await ctx.decodeAudioData(buf);
  return { samples: audio.getChannelData(0), sr: audio.sampleRate };
}

export async function findBeats(media: MediaItem): Promise<{ bpm: number; beats: number[] } | null> {
  const { samples, sr } = await decodeMono(media.url);
  const r = detectBeats(samples, sr);
  return r && r.confidence > 1.2 ? { bpm: r.bpm, beats: r.beats } : null;
}

/** Beat times in the music file → times on the timeline, for the part of the file that is used. */
export function timelineBeats(clip: Pick<AudioClip, 'trackStart' | 'in' | 'out' | 'speed'>, srcBeats: number[]): number[] {
  const sp = clip.speed || 1;
  return srcBeats.filter((b) => b >= clip.in && b < clip.out).map((b) => Math.round((clip.trackStart + (b - clip.in) / sp) * 1000) / 1000);
}

export const beatTimes = (p: Project): number[] => (p.markers ?? []).filter((m) => m.kind === 'beat').map((m) => m.time).sort((a, b) => a - b);

/** Replace the beat markers (thin ticks on the ruler; the timeline snaps to them like to any marker). */
export function setBeatMarkers(p: Project, times: number[]): Project {
  const others = (p.markers ?? []).filter((m) => m.kind !== 'beat');
  return { ...p, markers: [...others, ...times.map((time) => ({ id: `bt-${uid('m')}`, time, label: '', kind: 'beat' as const }))] };
}

const PULSE = 'beat';
const strip = (c: Clip): Clip => (c.frames?.some((r) => r.layerId === PULSE) ? { ...c, frames: c.frames.filter((r) => r.layerId !== PULSE) } : c);

/** Remove the beat markers and every zoom pulse made from them. */
export function clearBeats(p: Project): Project {
  return { ...p, markers: (p.markers ?? []).filter((m) => m.kind !== 'beat'), videoTrack: p.videoTrack.map(strip) };
}

/**
 * Zoom pulse: on every `every`-th beat the picture punches in by `strength` and eases back (0.3 s). Uses the clips' framing
 * ranges, so the preview and the export match. Ranges of your own framing are kept and never overlapped.
 */
export function beatPunch(p: Project, every: number, strength: number): Project {
  const beats = beatTimes(p).filter((_, i) => i % Math.max(1, every) === 0);
  return {
    ...p,
    videoTrack: p.videoTrack.map((raw) => {
      const c = strip(raw);
      const end = c.trackStart + clipDur(c);
      const base = c.frame ?? { scale: 1, panX: 0, panY: 0 };
      const own = c.frames ?? [];
      const made: FrameRange[] = [];
      let last = -Infinity;
      for (const b of beats) {
        if (b < c.trackStart || b >= end - 0.1) continue;
        const r: FrameRange = { start: b, end: Math.min(end, b + 0.3), frame: { ...base, scale: Math.round(base.scale * (1 + strength) * 1000) / 1000 }, ease: 0.1, layerId: PULSE };
        if (r.start < last + 0.02) continue;
        if (own.some((o) => r.start < o.end && o.start < r.end)) continue;
        made.push(r); last = r.end;
      }
      const frames = [...own, ...made].sort((a, b2) => a.start - b2.start);
      return frames.length ? { ...c, frames } : c;
    }),
  };
}

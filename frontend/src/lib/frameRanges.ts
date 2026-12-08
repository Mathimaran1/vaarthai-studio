// Time-ranged framing of main clips (`Clip.frames`): ranges in timeline seconds, sorted, non-overlapping.
// The compositor draws a range's frame inside it (eased from / to the base `Clip.frame`).

import { frameRangeAt, normFrame } from '../../../shared/compositor.ts';
import type { Clip, ClipFrame, FrameRange, Project } from '../types';

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const MIN_LEN = 0.05;
const clipEnd = (c: Clip) => c.trackStart + Math.max(0, (c.out - c.in) / (c.speed || 1));

/** "0:07.2" */
export function fmtT(t: number): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(1)}`;
}
export const fmtRange = (r: { start: number; end: number }) => `${fmtT(r.start)}–${fmtT(r.end)}`;

/** Overlay (visual media) layer to frame for: the selected layer, else the topmost one under the playhead. */
export function overlayFor(p: Project, selectedLayerId: string | null | undefined, t: number) {
  const layers = (p.layers ?? []).filter((l) => l.kind === 'media');
  return layers.find((l) => l.id === selectedLayerId) ?? [...layers].reverse().find((l) => t >= l.start && t < l.end);
}

/** Sorted, clipped to the clip, overlaps removed (earlier wins unless `keep` is given), tiny ones dropped. */
function tidy(c: Clip, ranges: FrameRange[], keep?: FrameRange): FrameRange[] | undefined {
  const lo = c.trackStart;
  const hi = clipEnd(c);
  const mapped = ranges.map((r) => ({ ...r, start: r3(Math.max(lo, r.start)), end: r3(Math.min(hi, r.end)) }));
  const k0 = keep ? mapped[ranges.indexOf(keep)] : undefined;
  const clipped = mapped.filter((r) => r.end - r.start >= MIN_LEN);
  const k = k0 && clipped.includes(k0) ? k0 : undefined;
  const out: FrameRange[] = k ? [k] : [];
  for (const r of clipped.sort((a, b) => a.start - b.start)) {
    if (r === k) continue;
    // Trim against everything already kept.
    let s = r.start;
    let e = r.end;
    for (const o of out) {
      if (e <= o.start || s >= o.end) continue;
      if (s >= o.start) s = o.end; else e = o.start;
    }
    if (e - s >= MIN_LEN) out.push({ ...r, start: r3(s), end: r3(e) });
  }
  out.sort((a, b) => a.start - b.start);
  return out.length ? out : undefined;
}

const withFrames = (c: Clip, frames: FrameRange[] | undefined): Clip => {
  if (frames) return { ...c, frames };
  const { frames: _f, ...rest } = c;
  return rest;
};

/** Range on `c` matching a target (same overlay layer, or same start/end). */
export function findRange(c: Clip, t0: { start: number; end: number; layerId?: string }): FrameRange | undefined {
  const target = { ...t0, start: r3(Math.max(c.trackStart, t0.start)), end: r3(Math.min(clipEnd(c), t0.end)) };
  return c.frames?.find((r) => (target.layerId ? r.layerId === target.layerId : !r.layerId && Math.abs(r.start - target.start) < 0.01 && Math.abs(r.end - target.end) < 0.01));
}

/** Main clip holding a time range (the clip under its start). */
export function clipForRange(p: Project, start: number): Clip | undefined {
  const clips = [...p.videoTrack].sort((a, b) => a.trackStart - b.trackStart);
  return clips.find((c, i) => start >= c.trackStart && (start < clipEnd(c) || i === clips.length - 1));
}

/**
 * Edit the frame of a range (created from the base frame on first change). `fn` gets the current frame
 * (range frame, or the base for a new range) and returns the new one.
 */
export function setRangeFrame(p: Project, clipId: string, target: { start: number; end: number; layerId?: string },
  fn: (cur: ClipFrame | undefined, c: Clip) => ClipFrame): Project {
  return {
    ...p,
    videoTrack: p.videoTrack.map((c) => {
      if (c.id !== clipId) return c;
      const old = findRange(c, target);
      if (old) {
        const nr = { ...old, frame: normFrame(fn(old.frame, c)) };
        return { ...c, frames: (c.frames ?? []).map((r) => (r === old ? nr : r)) };
      }
      const nr: FrameRange = { start: r3(target.start), end: r3(target.end), frame: normFrame(fn(c.frame, c)), ...(target.layerId ? { layerId: target.layerId } : {}) };
      return withFrames(c, tidy(c, [...(c.frames ?? []), nr], nr));
    }),
  };
}

/** Remove one range (by its start time). */
export function removeRange(p: Project, clipId: string, start: number): Project {
  return {
    ...p,
    videoTrack: p.videoTrack.map((c) => (c.id !== clipId || !c.frames ? c : withFrames(c, tidy(c, c.frames.filter((r) => Math.abs(r.start - start) > 1e-6))))),
  };
}

/** Edit what a drag on the video edits at time `t`: the range under `t`, else the whole-clip frame. */
export function editFrameAt(p: Project, clipId: string, t: number, fn: (cur: ClipFrame | undefined, c: Clip) => ClipFrame): Project {
  const c = p.videoTrack.find((x) => x.id === clipId);
  if (!c) return p;
  const r = frameRangeAt(c.frames, t);
  if (r) return setRangeFrame(p, clipId, r, fn);
  return { ...p, videoTrack: p.videoTrack.map((x) => (x.id === clipId ? { ...x, frame: normFrame(fn(x.frame, x)) } : x)) };
}

/** Frame a drag at `t` would start from. */
export const editedFrameAt = (c: Clip, t: number): ClipFrame | undefined => frameRangeAt(c.frames, t)?.frame ?? c.frame;

/**
 * Ranges of `old` mapped onto `now` through source time (split / trim / move keep each range on the
 * same picture); parts outside `now` are dropped.
 */
export function remapFrames(old: Clip, now: Clip): Clip {
  if (!old.frames?.length) return now;
  const so = old.speed || 1;
  const sn = now.speed || 1;
  const map = (t: number) => now.trackStart + (old.in + (t - old.trackStart) * so - now.in) / sn;
  return withFrames(now, tidy(now, old.frames.map((r) => ({ ...r, start: map(r.start), end: map(r.end) }))));
}

/** Ranges made from an overlay follow its start/end; they go when the overlay is deleted. Keeps identity. */
export function syncFrameRanges(p: Project): Project {
  if (!p.videoTrack.some((c) => c.frames?.some((r) => r.layerId))) return p;
  const byId = new Map((p.layers ?? []).map((l) => [l.id, l]));
  let changed = false;
  const track = p.videoTrack.map((c) => {
    if (!c.frames?.some((r) => r.layerId)) return c;
    const next = c.frames.flatMap((r) => {
      if (!r.layerId) return [r];
      const l = byId.get(r.layerId);
      if (!l) return [];
      const s = r3(Math.max(c.trackStart, l.start));
      const e = r3(Math.min(clipEnd(c), l.end));
      return Math.abs(s - r.start) < 1e-4 && Math.abs(e - r.end) < 1e-4 ? [r] : [{ ...r, start: s, end: e }];
    });
    if (next.length === c.frames.length && next.every((r, i) => r === c.frames![i])) return c;
    changed = true;
    return withFrames(c, tidy(c, next));
  });
  return changed ? { ...p, videoTrack: track } : p;
}

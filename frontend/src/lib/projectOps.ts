// Pure project operations (no React / store). All return new objects so they
// work with zustand + zundo history. Unit-tested in projectOps.test.ts.

import type { AudioClip, Caption, CaptionStyle, Clip, ClipFrame, MediaItem, Project, Ratio, Word } from '../types';
import { normFrame } from '../../../shared/compositor.ts';
import { remapFrames } from './frameRanges';
import { defaultY } from './presets';

export const uid = (prefix = 'x') => prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);

/** Style fields per Text-tab section ("Apply to all" copies only these). */
export const STYLE_SECTIONS = {
  font: ['font', 'bold', 'italic'],
  size: ['size'],
  colour: ['color'],
  alignment: ['align'],
  stroke: ['stroke', 'strokeWidth'],
  shadow: ['shadow'],
  background: ['bg'],
  spacing: ['lineSpacing'],
  // Whole Text tab: every look field (premium preset + preset name included).
  text: ['font', 'bold', 'italic', 'size', 'color', 'align', 'stroke', 'strokeWidth', 'shadow', 'glow', 'glowColor', 'bg', 'lineSpacing', 'preset', 'premium'],
  animation: ['animation', 'animOut', 'animLoop', 'animInDur', 'animOutDur'],
  highlight: ['wordHighlight', 'highlightColor', 'keywordColor'],
} satisfies Record<string, (keyof CaptionStyle)[]>;

/** Copy the given style fields from one caption to every caption. Text, timing,
 * position and width are never touched. One `update` call = one undo step. */
export function applyStyleToAll(p: Project, sourceId: string, keys: readonly (keyof CaptionStyle)[]): Project {
  const src = p.captions.find((c) => c.id === sourceId);
  if (!src) return p;
  const detach = !keys.includes('preset'); // a partial copy no longer matches the preset name
  return {
    ...p,
    captions: p.captions.map((c) => {
      if (c.id === sourceId) return c;
      const style: CaptionStyle = { ...c.style };
      for (const k of keys) {
        const v = src.style[k];
        if (v === undefined) delete style[k];
        else (style as Record<string, unknown>)[k] = typeof v === 'object' ? structuredClone(v) : v;
      }
      if (detach && keys.some((k) => (STYLE_SECTIONS.text as readonly string[]).includes(k))) style.preset = undefined;
      return { ...c, style };
    }),
  };
}

/** Copy position (x, y) and max width from one caption to every caption. */
export function applyPositionToAll(p: Project, sourceId: string): Project {
  const src = p.captions.find((c) => c.id === sourceId);
  if (!src) return p;
  return { ...p, captions: p.captions.map((c) => (c.id === sourceId ? c : { ...c, x: src.x, y: src.y, maxWidth: src.maxWidth })) };
}

/** "Move with video" on / off for one caption (id) or every caption (id = null). Unchanged captions keep their object. */
export function setFollowVideo(p: Project, id: string | null, on: boolean): Project {
  let changed = false;
  const captions = p.captions.map((c) => {
    if ((id !== null && c.id !== id) || !!c.followVideo === on) return c;
    changed = true;
    const { followVideo: _f, ...rest } = c;
    return on ? { ...rest, followVideo: true } : rest;
  });
  return changed ? { ...p, captions } : p;
}

/** Timeline duration of a clip (source span ÷ speed). */
export const clipDur = (c: Clip) => Math.max(0, (c.out - c.in) / (c.speed || 1));

/** Video track runs back to back from 0 (main-track behaviour). */
export function repack(clips: Clip[]): Clip[] {
  let t = 0;
  return clips.map((c) => {
    const n = { ...c, trackStart: round(t) };
    t += clipDur(c);
    return n;
  });
}

export function videoDuration(p: Pick<Project, 'videoTrack'>): number {
  return p.videoTrack.reduce((a, c) => a + clipDur(c), 0);
}

/** Total timeline length: video track, or captions/layers if longer. Music never extends a project that has a
 *  video (the export cuts it at the video end); without a video, music sets the length. */
export function timelineDuration(p: Project): number {
  const v = videoDuration(p);
  const caps = p.captions.reduce((a, c) => Math.max(a, c.end), 0);
  const mus = v > 0 ? 0 : p.musicTrack.reduce((a, c) => Math.max(a, c.trackStart + clipDur(c)), 0);
  const lay = (p.layers ?? []).reduce((a, l) => Math.max(a, l.end), 0);
  return Math.max(v, caps, mus, lay, 1);
}

export function clipAt(clips: Clip[], t: number): Clip | undefined {
  return clips.find((c, i) => t >= c.trackStart && (t < c.trackStart + clipDur(c) || (i === clips.length - 1 && t <= c.trackStart + clipDur(c))));
}

export const round = (n: number) => Math.round(n * 1000) / 1000;

function shiftWords(words: Word[] | undefined, d: number): Word[] | undefined {
  return words?.map((w) => ({ ...w, start: round(w.start + d), end: round(w.end + d) }));
}

export function shiftCaption(c: Caption, d: number): Caption {
  if (!d) return c;
  return { ...c, start: round(c.start + d), end: round(c.end + d), words: shiftWords(c.words, d) };
}

/**
 * Keep captions attached to the video clip they sit on when clips move,
 * get trimmed or deleted. A caption's anchor is its start time.
 */
export function followClips(before: Clip[], after: Clip[], captions: Caption[]): Caption[] {
  const byId = new Map(after.map((c) => [c.id, c]));
  const out: Caption[] = [];
  for (const cap of captions) {
    const old = clipAt(before, cap.start);
    if (!old) {
      out.push(cap);
      continue;
    }
    const now = byId.get(old.id);
    if (!now) continue; // clip deleted -> its captions go with it
    const so = old.speed || 1;
    const sn = now.speed || 1;
    const srcStart = old.in + (cap.start - old.trackStart) * so;
    const srcEnd = old.in + (cap.end - old.trackStart) * so;
    if (srcEnd <= now.in || srcStart >= now.out) continue; // trimmed away completely
    const newStart = now.trackStart + (srcStart - now.in) / sn;
    const moved = shiftCaption(cap, newStart - cap.start);
    const lo = now.trackStart;
    const hi = now.trackStart + clipDur(now);
    out.push({ ...moved, start: round(Math.max(lo, moved.start)), end: round(Math.min(hi, moved.end)) });
  }
  return out;
}

/** Apply a change to the video track and keep captions in sync. */
export function withVideoTrack(p: Project, next: Clip[]): Project {
  const before = new Map(p.videoTrack.map((c) => [c.id, c]));
  const packed = repack(next).map((c) => { const o = before.get(c.id); return o ? remapFrames(o, c) : c; });
  return { ...p, videoTrack: packed, captions: followClips(p.videoTrack, packed, p.captions) };
}

// ---- Speed ramps ---------------------------------------------------------------------------------------------------
// A ramp cuts one clip into short pieces whose speeds follow a curve, so it reuses per-clip speed (preview and export
// already handle that, captions follow). u runs 0 → 1 over the source span of the clip.
const bump = (u: number) => Math.sin(Math.PI * u) ** 2;
export type RampId = 'slowmo' | 'hype' | 'speedup' | 'slowdown';
export const RAMPS: { id: RampId; label: string; hint: string; at: (u: number) => number }[] = [
  { id: 'slowmo', label: 'Slow-mo dip', hint: 'Normal, eases into slow motion in the middle, back to normal', at: (u) => 1 - 0.7 * bump(u) },
  { id: 'hype', label: 'Fast – slow – fast', hint: 'Quick at both ends with a slow beat in the middle', at: (u) => 2 - 1.7 * bump(u) },
  { id: 'speedup', label: 'Speed up', hint: 'Starts a little slow and accelerates to 3×', at: (u) => 0.8 + 2.2 * u },
  { id: 'slowdown', label: 'Slow down', hint: 'Starts fast and settles into slow motion', at: (u) => 3 - 2.6 * u },
];

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Cut a clip into pieces that follow a speed curve. A clip that already has a ramp is straightened first. */
export function rampClip(p: Project, clipId: string, id: RampId): Project {
  const base = straightenClip(p, clipId);
  const i = base.videoTrack.findIndex((c) => c.id === clipId);
  const def = RAMPS.find((r) => r.id === id);
  if (i < 0 || !def) return p;
  const c = base.videoTrack[i];
  const span = c.out - c.in;
  if (span < 0.6) return p; // too short to ramp
  const n = Math.max(3, Math.min(16, Math.floor(span / 0.12))); // short pieces: the speed changes in small steps, so it looks smooth
  const rid = uid('r');
  const pieces: Clip[] = Array.from({ length: n }, (_, k) => ({
    ...c,
    id: k === 0 ? c.id : uid('v'),
    in: round(c.in + (span * k) / n),
    out: k === n - 1 ? c.out : round(c.in + (span * (k + 1)) / n),
    speed: Math.max(0.25, Math.min(4, round2(def.at((k + 0.5) / n)))),
    ramp: rid,
    transitionIn: k === 0 ? c.transitionIn : undefined,
  }));
  const next = [...base.videoTrack];
  next.splice(i, 1, ...pieces);
  return withVideoTrack(base, next);
}

/** Merge the pieces of a speed ramp back into one clip at normal speed. */
export function straightenClip(p: Project, clipId: string): Project {
  const c = p.videoTrack.find((x) => x.id === clipId);
  if (!c?.ramp) return p;
  const group = p.videoTrack.filter((x) => x.ramp === c.ramp);
  const first = group[0], last = group[group.length - 1];
  const merged: Clip = { ...first, out: last.out, speed: 1, ramp: undefined };
  const next: Clip[] = [];
  for (const x of p.videoTrack) {
    if (x.ramp !== c.ramp) next.push(x);
    else if (x.id === first.id) next.push(merged);
  }
  return withVideoTrack(p, next);
}

export function splitClip(p: Project, clipId: string, t: number): Project {
  const i = p.videoTrack.findIndex((c) => c.id === clipId);
  if (i < 0) return p;
  const c = p.videoTrack[i];
  const at = c.in + (t - c.trackStart) * (c.speed || 1);
  if (at <= c.in + 0.05 || at >= c.out - 0.05) return p;
  const a = { ...c, out: round(at) };
  const b = { ...c, id: uid('v'), in: round(at) };
  const next = [...p.videoTrack];
  next.splice(i, 1, a, b);
  // Framed ranges stay with the part they fall in.
  return { ...p, videoTrack: repack(next).map((x) => (x.id === a.id || x.id === b.id ? remapFrames(c, x) : x)) };
}

/** Merge a frame patch into the given main clips (null = reset to the plain fit). */
export function setClipFrame(p: Project, clipIds: string[], patch: Partial<ClipFrame> | null): Project {
  const ids = new Set(clipIds);
  return {
    ...p,
    videoTrack: p.videoTrack.map((c) => {
      if (!ids.has(c.id)) return c;
      if (!patch) { const { frame: _f, ...rest } = c; return rest; }
      return { ...c, frame: normFrame({ ...c.frame, ...patch }) };
    }),
  };
}

export function trimClip(p: Project, clipId: string, edge: 'in' | 'out', value: number, mediaDuration: number, isImage = false): Project {
  const next = p.videoTrack.map((c) => {
    if (c.id !== clipId) return c;
    if (edge === 'in') return { ...c, in: round(Math.min(Math.max(0, value), c.out - 0.1)) };
    const maxOut = isImage ? 3600 : mediaDuration;
    return { ...c, out: round(Math.max(c.in + 0.1, Math.min(maxOut, value))) };
  });
  return withVideoTrack(p, next);
}

export function deleteClip(p: Project, clipId: string): Project {
  return withVideoTrack(p, p.videoTrack.filter((c) => c.id !== clipId));
}

export function moveClipTo(p: Project, clipId: string, index: number): Project {
  const from = p.videoTrack.findIndex((c) => c.id === clipId);
  if (from < 0) return p;
  const next = [...p.videoTrack];
  const [c] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(index, next.length)), 0, c);
  return withVideoTrack(p, next);
}

/** Insert a media item at the clip boundary nearest to time t. */
export function insertMediaAt(p: Project, media: MediaItem, t: number): Project {
  const clip: Clip = { id: uid('v'), mediaId: media.id, trackStart: 0, in: 0, out: media.kind === 'image' ? 5 : media.duration };
  let index = p.videoTrack.length;
  for (let i = 0; i < p.videoTrack.length; i++) {
    const c = p.videoTrack[i];
    const mid = c.trackStart + clipDur(c) / 2;
    if (t < mid) {
      index = i;
      break;
    }
  }
  const next = [...p.videoTrack];
  next.splice(index, 0, clip);
  // Captions after the insertion point move right with their clips.
  const q = withVideoTrack(p, next);
  // First visual on an empty track sets the project ratio (user can change it).
  return p.videoTrack.length === 0 && media.width && media.height ? { ...q, ratio: ratioFor(media.width, media.height) } : q;
}

/** Fade-out added when music is trimmed to the video end. */
export const FIT_FADE_OUT = 2;

/** Music clip trimmed so it ends at the video end, with a 2 s fade out (unchanged when it already ends inside). */
export function fitMusicClip(c: AudioClip, videoEnd: number): AudioClip {
  const end = c.trackStart + clipDur(c);
  if (videoEnd <= 0 || end <= videoEnd + 0.001 || c.trackStart >= videoEnd - 0.1) return c;
  const out = round(c.in + (videoEnd - c.trackStart));
  const len = out - c.in;
  return { ...c, out, fadeOut: round(Math.min(FIT_FADE_OUT, len)), ...(c.fadeIn ? { fadeIn: round(Math.min(c.fadeIn, len)) } : {}) };
}

export function fitMusicToVideo(p: Project, clipId: string): Project {
  const v = videoDuration(p);
  return { ...p, musicTrack: p.musicTrack.map((c) => (c.id === clipId ? fitMusicClip(c, v) : c)) };
}

/** Music longer than the video is trimmed to end with it (2 s fade out). */
export function addMusicAt(p: Project, media: MediaItem, t: number, volume = 0.3): Project {
  const clip: AudioClip = { id: uid('m'), mediaId: media.id, trackStart: round(Math.max(0, t)), in: 0, out: media.duration, volume, duck: true };
  return { ...p, musicTrack: [...p.musicTrack, fitMusicClip(clip, videoDuration(p))] };
}

/** Split a music clip at timeline time t: the first part keeps the fade in, the second the fade out. */
export function splitMusic(p: Project, clipId: string, t: number): { project: Project; id: string } | null {
  const c = p.musicTrack.find((x) => x.id === clipId);
  if (!c) return null;
  const local = t - c.trackStart;
  if (local <= 0.05 || local >= clipDur(c) - 0.05) return null;
  const at = round(c.in + local);
  const { fadeOut: _o, ...firstBase } = c;
  const { fadeIn: _i, ...secondBase } = c;
  const a: AudioClip = { ...firstBase, out: at, ...(c.fadeIn ? { fadeIn: round(Math.min(c.fadeIn, at - c.in)) } : {}) };
  const b: AudioClip = { ...secondBase, id: uid('m'), in: at, trackStart: round(t), ...(c.fadeOut ? { fadeOut: round(Math.min(c.fadeOut, c.out - at)) } : {}) };
  return { project: { ...p, musicTrack: p.musicTrack.flatMap((x) => (x.id === c.id ? [a, b] : [x])) }, id: b.id };
}

/** Linear fade gain (0–1) of a music clip at timeline time t. */
export function musicFadeGain(c: Pick<AudioClip, 'trackStart' | 'in' | 'out' | 'speed' | 'fadeIn' | 'fadeOut'>, t: number): number {
  const local = t - c.trackStart;
  const len = clipDur(c as Clip);
  if (local < 0 || local > len) return 0;
  let g = 1;
  if (c.fadeIn && c.fadeIn > 0) g = Math.min(g, local / c.fadeIn);
  if (c.fadeOut && c.fadeOut > 0) g = Math.min(g, (len - local) / c.fadeOut);
  return Math.max(0, Math.min(1, g));
}

// ---------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------

export function newCaption(t: number, ratio: Ratio, style: CaptionStyle, text = 'New caption', dur = 2): Caption {
  return withWords({
    id: uid('c'), text, start: round(t), end: round(t + dur), x: 0.5, y: defaultY(ratio), maxWidth: 0.8,
    script: 'tanglish', style: { ...style },
  });
}

export const sortCaptions = (caps: Caption[]) => [...caps].sort((a, b) => a.start - b.start);

export function activeCaptions(caps: Caption[], t: number): Caption[] {
  return caps.filter((c) => c.start <= t && t < c.end);
}

/** Split a caption at time t. Words with timings go to the side they belong. */
export function splitCaption(c: Caption, t: number): [Caption, Caption] | null {
  if (t <= c.start + 0.05 || t >= c.end - 0.05) return null;
  const tokens = c.text.split(/\s+/).filter(Boolean);
  let cut: number;
  let wa: Word[] | undefined;
  let wb: Word[] | undefined;
  if (c.words && c.words.length) {
    cut = c.words.findIndex((w) => (w.start + w.end) / 2 >= t);
    if (cut < 0) cut = c.words.length;
    wa = c.words.slice(0, cut);
    wb = c.words.slice(cut);
  } else {
    cut = Math.round((tokens.length * (t - c.start)) / (c.end - c.start));
  }
  cut = Math.max(tokens.length > 1 ? 1 : 0, Math.min(cut, tokens.length - (tokens.length > 1 ? 1 : 0)));
  const ta = tokens.slice(0, cut).join(' ') || c.text;
  const tb = tokens.slice(cut).join(' ') || c.text;
  return [
    { ...c, text: ta, end: round(t), words: wa && wa.length ? wa : undefined },
    { ...c, id: uid('c'), text: tb, start: round(t), words: wb && wb.length ? wb : undefined },
  ];
}

/** Re-time words proportionally when a caption's start/end changes. */
export function retimeCaption(c: Caption, start: number, end: number): Caption {
  start = round(start);
  end = round(Math.max(start + 0.1, end));
  if (!c.words?.length) return { ...c, start, end };
  const k = (end - start) / Math.max(0.001, c.end - c.start);
  const words = c.words.map((w) => ({ ...w, start: round(start + (w.start - c.start) * k), end: round(start + (w.end - c.start) * k) }));
  return { ...c, start, end, words };
}

const tokensOf = (text: string) => text.split(/\s+/).filter(Boolean);

/**
 * Safety net run on every project change: every caption gets word timings that match its text and sit inside the
 * caption (so word highlight always works and timings are never stale). Returns the same object when they are fine.
 */
export function fixCaptionWords(c: Caption): Caption {
  const ws = c.words;
  const toks = tokensOf(c.text);
  const tol = 0.05;
  if (ws?.length && ws.length === toks.length && ws[0].start >= c.start - tol && ws[ws.length - 1].end <= c.end + tol
    && ws.every((w, i) => w.end >= w.start && w.text === toks[i]) && !squashedWords(ws, c.start, c.end)) return c;
  if (!toks.length) return ws === undefined ? c : { ...c, words: undefined };
  // Same words, only the times are off: keep the text, respace. Otherwise rebuild from the text.
  return withWords(c);
}

/**
 * Word timings that hide words: a zero-length word at the caption end, or words squeezed under 0.05 s while the
 * caption has room for them. Such words are re-spread by length (distributeWords).
 */
export function squashedWords(ws: { start: number; end: number }[], start: number, end: number): boolean {
  if (ws.some((w) => w.end - w.start <= 0.001 && w.start >= end - 0.01)) return true;
  return end - start >= ws.length * 0.05 && ws.some((w) => w.end - w.start < 0.05 - 0.002); // 2 ms slack for rounding
}

/** Caption with fresh word timings spread over its duration. */
export function withWords(c: Caption): Caption {
  return { ...c, words: distributeWords(tokensOf(c.text), c.start, c.end) };
}

/** When caption text is edited, keep word timings only if the word count still matches. */
export function setCaptionText(c: Caption, text: string): Caption {
  const toks = tokensOf(text);
  const words = c.words && toks.length === c.words.length
    ? c.words.map((w, i) => ({ ...w, text: toks[i] }))
    : distributeWords(toks, c.start, c.end);
  return { ...c, text, words: words.length ? words : undefined };
}

export const MIN_WORD = 0.12;

/**
 * Word timings for a caption: each word gets at least 0.12 s, the rest of the time is shared in proportion to word
 * length (longer words stay highlighted longer). Too short for 0.12 s each: equal shares.
 */
export function distributeWords(tokens: string[], start: number, end: number): Word[] {
  const n = tokens.length;
  if (!n) return [];
  const dur = Math.max(0, end - start);
  const len = tokens.map((t) => Math.max(1, t.replace(/[^\p{L}\p{N}]/gu, '').length));
  const sum = len.reduce((a, b) => a + b, 0);
  const base = dur >= n * MIN_WORD ? MIN_WORD : dur / n;
  const extra = dur - base * n;
  let cur = start;
  return tokens.map((t, i) => {
    const d = base + (extra * len[i]) / sum;
    const w = { text: t, start: round(cur), end: round(i === n - 1 ? end : cur + d) };
    cur += d;
    return w;
  });
}

/** Keep a caption inside [0, duration] (duration 0 = no video: unchanged). Words are re-spread by fixCaptionWords. */
export function clampCaption(c: Caption, duration: number): Caption {
  if (!(duration > 0) || (c.start >= 0 && c.end <= duration)) return c;
  const end = round(Math.min(duration, Math.max(0, c.end)));
  const start = round(Math.max(0, Math.min(c.start, end - MIN_CAPTION)));
  return { ...c, start, end: Math.max(end, round(start + Math.min(MIN_CAPTION, duration))) };
}

// ---------------------------------------------------------------------------
// Find & replace
// ---------------------------------------------------------------------------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function findRegex(find: string, wholeWord: boolean): RegExp | null {
  if (!find) return null;
  const body = escapeRe(find);
  // Unicode-aware "whole word": not preceded/followed by a letter/number.
  return new RegExp(wholeWord ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body, 'giu');
}

export function countMatches(caps: Caption[], find: string, wholeWord: boolean): { matches: number; captions: number } {
  const re = findRegex(find, wholeWord);
  if (!re) return { matches: 0, captions: 0 };
  let matches = 0;
  let captions = 0;
  for (const c of caps) {
    const n = (c.text.match(re) || []).length;
    matches += n;
    if (n) captions++;
  }
  return { matches, captions };
}

export function replaceAll(caps: Caption[], find: string, replace: string, wholeWord: boolean): Caption[] {
  const re = findRegex(find, wholeWord);
  if (!re) return caps;
  return caps.map((c) => {
    const t = c.text.replace(re, replace);
    return t === c.text ? c : setCaptionText(c, t);
  });
}

/** Replace the first match at or after caption index `from`. Returns the caption id changed. */
export function replaceNext(caps: Caption[], find: string, replace: string, wholeWord: boolean, fromId?: string | null): { captions: Caption[]; id: string | null } {
  const re = findRegex(find, wholeWord);
  if (!re) return { captions: caps, id: null };
  const sorted = sortCaptions(caps);
  const start = Math.max(0, fromId ? sorted.findIndex((c) => c.id === fromId) : 0);
  const order = [...sorted.slice(start), ...sorted.slice(0, start)];
  for (const c of order) {
    re.lastIndex = 0;
    if (re.test(c.text)) {
      re.lastIndex = 0;
      const single = new RegExp(re.source, 'iu');
      const updated = setCaptionText(c, c.text.replace(single, replace));
      return { captions: caps.map((x) => (x.id === c.id ? updated : x)), id: c.id };
    }
  }
  return { captions: caps, id: null };
}

export function emptyProject(id: string, name: string, ratio: Ratio): Project {
  return { id, name, ratio, media: [], videoTrack: [], musicTrack: [], captions: [], updatedAt: new Date().toISOString() };
}

export function ratioFor(width?: number, height?: number): Ratio {
  if (!width || !height) return '9:16';
  const r = width / height;
  if (r > 1.15) return '16:9';
  if (r < 0.87) return '9:16';
  return '1:1';
}

/** Ids of captions whose time range overlaps another caption. */
export function overlappingIds(caps: Caption[]): Set<string> {
  const sorted = sortCaptions(caps);
  const out = new Set<string>();
  let maxEnd = -1;
  let maxId = '';
  for (const c of sorted) {
    if (c.start < maxEnd - 0.001) {
      out.add(c.id);
      out.add(maxId);
    }
    if (c.end > maxEnd) {
      maxEnd = c.end;
      maxId = c.id;
    }
  }
  return out;
}

export const MIN_CAPTION = 0.3;
export const CAPTION_GAP = 0.05;

/**
 * Make captions a single non-overlapping lane (min length 0.3 s).
 * The earlier caption is trimmed to end before the next one; if that would
 * make it too short, the later caption is pushed right instead.
 */
export function fixOverlaps(caps: Caption[]): Caption[] {
  const sorted = sortCaptions(caps);
  const out: Caption[] = [];
  for (const c0 of sorted) {
    let c = c0.end - c0.start < MIN_CAPTION ? retimeCaption(c0, c0.start, c0.start + MIN_CAPTION) : c0;
    const prev = out[out.length - 1];
    if (prev && c.start < prev.end - 0.001) {
      const trimmedEnd = c.start - CAPTION_GAP;
      if (trimmedEnd - prev.start >= MIN_CAPTION) {
        out[out.length - 1] = retimeCaption(prev, prev.start, trimmedEnd);
      } else {
        const start = prev.end + CAPTION_GAP;
        c = retimeCaption(c, start, Math.max(start + MIN_CAPTION, c.end + (start - c.start)));
      }
    }
    out.push(c);
  }
  return out;
}

/** Free time range around t for a new caption on the single caption lane. */
export function placeNewCaption(caps: Caption[], t: number, want = 2, limit = Infinity): { start: number; end: number; trim?: { id: string; end: number } } | null {
  const sorted = sortCaptions(caps);
  const inside = sorted.find((c) => c.start <= t && t < c.end);
  if (inside) {
    // Try right after the caption under the playhead…
    const next = sorted.find((c) => c.start >= inside.end - 0.001 && c.id !== inside.id);
    const start = round(inside.end + CAPTION_GAP);
    const room = Math.min(next ? next.start - CAPTION_GAP : limit, limit) - start;
    if (room >= MIN_CAPTION) return { start, end: round(start + Math.min(want, room)) };
    // …otherwise split its time: it ends just before the playhead.
    if (t - CAPTION_GAP - inside.start >= MIN_CAPTION && inside.end - t >= MIN_CAPTION) {
      return { start: round(t), end: round(inside.end), trim: { id: inside.id, end: round(t - CAPTION_GAP) } };
    }
    return null;
  }
  const next = sorted.find((c) => c.start > t);
  const room = Math.min(next ? next.start - CAPTION_GAP : limit, limit) - t;
  if (room >= MIN_CAPTION) return { start: round(t), end: round(t + Math.min(want, room)) };
  return null;
}

/**
 * Time range for "Add caption at playhead". In a gap: the gap (placeNewCaption). Inside a caption: split its time,
 * it keeps start→t and the new caption gets t→its end (each >= MIN_CAPTION; t is snapped away from the edges).
 * A caption shorter than 2 × MIN_CAPTION can't be split: the new caption goes right after it, in the next gap.
 */
export function captionSlot(caps: Caption[], t: number, limit = Infinity, want = 2): { start: number; end: number; trim?: { id: string; end: number } } | null {
  const sorted = sortCaptions(caps);
  const inside = sorted.find((c) => c.start <= t && t < c.end);
  if (!inside) return placeNewCaption(caps, t, want, limit);
  if (inside.end - inside.start >= 2 * MIN_CAPTION - 1e-6) {
    const s = round(Math.min(inside.end - MIN_CAPTION, Math.max(inside.start + MIN_CAPTION, t)));
    return { start: s, end: round(inside.end), trim: { id: inside.id, end: s } };
  }
  const next = sorted.find((c) => c.start >= inside.end - 0.001 && c.id !== inside.id);
  const start = round(inside.end + CAPTION_GAP);
  const room = Math.min(next ? next.start - CAPTION_GAP : limit, limit) - start;
  return room >= MIN_CAPTION ? { start, end: round(start + Math.min(want, room)) } : null;
}

/** Like placeNewCaption, but never fails: if there's no room at t, use the first gap
 *  after t, or the end of the last caption. */
export function placeNewCaptionAnywhere(caps: Caption[], t: number, want = 2): { start: number; end: number; trim?: { id: string; end: number } } {
  const here = placeNewCaption(caps, t, want);
  if (here) return here;
  const sorted = sortCaptions(caps);
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    if (c.end < t) continue;
    const start = round(c.end + CAPTION_GAP);
    const next = sorted[i + 1];
    const room = (next ? next.start - CAPTION_GAP : Infinity) - start;
    if (room >= MIN_CAPTION) return { start, end: round(start + Math.min(want, room)) };
  }
  const last = sorted[sorted.length - 1];
  const start = round(last ? last.end + CAPTION_GAP : t);
  return { start, end: round(start + want) };
}

/** Movement limits for a caption so it can't cross its neighbours. */
export function neighbourBounds(caps: Caption[], id: string): { min: number; max: number } {
  const sorted = sortCaptions(caps);
  const i = sorted.findIndex((c) => c.id === id);
  const me = sorted[i];
  const prev = sorted[i - 1];
  const next = sorted[i + 1];
  // Keep a 0.05 s gap, but never force a caption that already touches its neighbour to move.
  const min = prev ? Math.min(me.start, prev.end + CAPTION_GAP) : 0;
  const max = next ? Math.max(me.end, next.start - CAPTION_GAP) : Infinity;
  return { min, max };
}

/** End of the caption before and start of the one after (a resize snapped onto them may touch them exactly). */
export function neighbourEdges(caps: Caption[], id: string): { prevEnd?: number; nextStart?: number } {
  const sorted = sortCaptions(caps);
  const i = sorted.findIndex((c) => c.id === id);
  return { prevEnd: sorted[i - 1]?.end, nextStart: i >= 0 ? sorted[i + 1]?.start : undefined };
}

/** Export reference width for font sizes: 1920 for 16:9, else 1080. */
export const refWidth = (ratio: Ratio) => (ratio === '16:9' ? 1920 : 1080);
/** Default caption size by ratio (export px). */
export const defaultSize = (ratio: Ratio) => (ratio === '16:9' ? 56 : 64);

/** New captions after Paste / Upload: they replace the old ones, clamped to the video, on one non-overlapping lane,
 *  each with word timings (given ones kept when they match the text and sit inside the caption, e.g. matched to the
 *  audio; otherwise spread). Use inside ONE `update` so the replace is one undo step. */
export function replaceCaptions(incoming: Caption[], duration: number): Caption[] {
  return fixOverlaps(incoming.map((c) => clampCaption(c, duration))).map((c) => clampCaption(c, duration)).map(fixCaptionWords);
}

/** "Spread evenly": every line gets the same share of [start, end]. */
export function spreadEvenly(count: number, start: number, end: number): { start: number; end: number }[] {
  if (count <= 0) return [];
  const step = Math.max(0, end - start) / count;
  return Array.from({ length: count }, (_, i) => ({ start: round(start + i * step), end: round(start + (i + 1) * step) }));
}

export const TAP_MAX_LINE = 6;

/**
 * Tap to sync: taps[i] is when line i starts. A line ends at the next tap (at most 6 s); the last tapped line ends at
 * the video end or after 6 s, whichever comes first. Only tapped lines get times.
 */
export function tapSyncTimes(taps: number[], videoEnd: number, maxLine = TAP_MAX_LINE): { start: number; end: number }[] {
  return taps.map((t, i) => {
    const next = taps[i + 1];
    const limit = Math.min(t + maxLine, videoEnd > 0 ? videoEnd : Infinity);
    const end = next !== undefined ? Math.min(next, limit) : limit;
    return { start: round(t), end: round(Math.max(end, Math.min(t + MIN_CAPTION, videoEnd > 0 ? videoEnd : Infinity))) };
  });
}

/** False when the playhead is at or past the end of the video (a new caption there would extend the project). */
export function canAddCaptionAt(p: Pick<Project, 'videoTrack'>, t: number): boolean {
  const v = videoDuration(p);
  return v <= 0 || t < v - MIN_CAPTION;
}

/** Captions that overlap another caption in time AND sit at a similar position (so they would draw on top of each other). */
export function overlappingSimilarIds(caps: Caption[], maxDy = 0.12): Set<string> {
  const sorted = sortCaptions(caps);
  const out = new Set<string>();
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].start < sorted[i].end - 0.001; j++) {
      if (Math.abs(sorted[i].y - sorted[j].y) <= maxDy && Math.abs(sorted[i].x - sorted[j].x) <= 0.5) {
        out.add(sorted[i].id);
        out.add(sorted[j].id);
      }
    }
  }
  return out;
}

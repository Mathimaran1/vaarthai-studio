// Editor commands shared by toolbar buttons, menus and keyboard shortcuts.

import { useEditor } from '../store/editorStore';
import { getProject, useProjectStore } from '../store/projectStore';
import { defaultCaptionStyle } from '../store/settingsStore';
import type { Caption, CaptionStyle, Layer, MediaItem, Project } from '../types';
import { addLayer, addOverlayMedia, newMediaLayer, pruneTracks } from './layerOps';
import { ApiError, getMedia, pollJob, uploadMedia } from './api';
import {
  addMusicAt, canAddCaptionAt, replaceCaptions, clipAt, clipDur, deleteClip, insertMediaAt, newCaption, placeNewCaption, placeNewCaptionAnywhere, retimeCaption, sortCaptions, splitCaption, videoDuration,
  splitClip, trimClip, uid,
} from './projectOps';

const ed = () => useEditor.getState();
const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);

/** S: split the selected caption at the playhead, else the video clip under it. */
export function splitAtPlayhead() {
  const p = getProject();
  if (!p) return;
  const { time, selection } = ed();
  const cap = selection?.kind === 'caption' ? p.captions.find((c) => c.id === selection.id) : undefined;
  const capAt = cap && cap.start < time && time < cap.end ? cap : p.captions.find((c) => c.start < time && time < c.end && selection?.kind !== 'video');
  if (capAt && selection?.kind !== 'video') {
    const parts = splitCaption(capAt, time);
    if (parts) {
      update((q) => ({ ...q, captions: sortCaptions(q.captions.flatMap((c) => (c.id === capAt.id ? parts : [c]))) }));
      ed().select({ kind: 'caption', id: parts[1].id });
      return;
    }
  }
  if (selection?.kind === 'layer') {
    const l = (p.layers ?? []).find((x) => x.id === selection.id);
    if (l && l.start < time - 0.05 && time < l.end - 0.05) {
      const second = { ...l, id: uid('lay'), start: Math.round(time * 1000) / 1000, transIn: undefined, keyframes: undefined } as Layer;
      if (second.kind === 'media') second.in = Math.round((second.in + (time - l.start) * (second.speed || 1)) * 1000) / 1000;
      update((q) => ({ ...q, layers: [...(q.layers ?? []).map((x) => (x.id === l.id ? ({ ...x, end: second.start, transOut: undefined } as Layer) : x)), second] }));
      ed().select({ kind: 'layer', id: second.id });
    }
    return;
  }
  const clip = selection?.kind === 'video' ? p.videoTrack.find((c) => c.id === selection.id) : clipAt(p.videoTrack, time);
  if (clip) update((q) => splitClip(q, clip.id, time));
}

/** Delete the selection (caption, video clip or music clip). */
export function deleteSelection() {
  const { selection } = ed();
  if (!selection) return;
  if (selection.kind === 'caption') update((p) => ({ ...p, captions: p.captions.filter((c) => c.id !== selection.id) }));
  if (selection.kind === 'video') update((p) => deleteClip(p, selection.id));
  if (selection.kind === 'music') update((p) => ({ ...p, musicTrack: p.musicTrack.filter((c) => c.id !== selection.id) }));
  if (selection.kind === 'layer') update((p) => pruneTracks({ ...p, layers: (p.layers ?? []).filter((l) => l.id !== selection.id) }));
  if (selection.kind === 'transition') update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === selection.id ? { ...c, transitionIn: undefined } : c)) }));
  ed().select(null);
}

/** Trim: cut the selected item at the playhead, keeping the longer side. */
export function trimAtPlayhead() {
  const p = getProject();
  const { selection, time } = ed();
  if (!p || !selection) return;
  if (selection.kind === 'caption') {
    const c = p.captions.find((x) => x.id === selection.id);
    if (!c || time <= c.start || time >= c.end) return;
    const keepStart = time - c.start > c.end - time;
    useProjectStore.getState().updateCaption(c.id, (x) => (keepStart ? retimeCaption(x, x.start, time) : retimeCaption(x, time, x.end)));
  } else if (selection.kind === 'video') {
    const c = p.videoTrack.find((x) => x.id === selection.id);
    const m = c && p.media.find((x) => x.id === c.mediaId);
    if (!c || !m) return;
    const local = time - c.trackStart;
    if (local <= 0 || local >= clipDur(c)) return;
    const keepStart = local > clipDur(c) / 2;
    update((q) => (keepStart ? trimClip(q, c.id, 'out', c.in + local, m.duration, m.kind === 'image') : trimClip(q, c.id, 'in', c.in + local, m.duration)));
  } else if (selection.kind === 'music') {
    const c = p.musicTrack.find((x) => x.id === selection.id);
    if (!c) return;
    const local = time - c.trackStart;
    if (local <= 0 || local >= clipDur(c)) return;
    update((q) => ({
      ...q,
      musicTrack: q.musicTrack.map((x) => (x.id !== c.id ? x : local > clipDur(c) / 2 ? { ...x, out: x.in + local } : { ...x, in: x.in + local, trackStart: time })),
    }));
  }
}

/** Replace all captions with `caps` (clamped to the video, one lane, fresh word timings) in ONE update = one undo
 *  step. Used by Paste text, Upload file, Spread evenly and Tap to sync. Returns how many captions were added. */
export function applyCaptions(caps: Caption[]): number {
  const p = getProject();
  if (!p) return 0;
  update((q) => ({ ...q, captions: replaceCaptions(caps, videoDuration(q)) }));
  return caps.length;
}

export const ADD_CAPTION_BLOCKED = 'Move the playhead inside the video';

/** Add a caption at the playhead without overlapping others (single lane). Never extends the project: blocked when the
 *  playhead is at or past the end of the video, and the caption always ends inside the video. Returns false if blocked. */
export function addCaptionAtPlayhead(style?: CaptionStyle, text = 'New caption'): boolean {
  const p = getProject();
  if (!p) return false;
  const t = ed().time;
  const v = videoDuration(p);
  if (!canAddCaptionAt(p, t)) {
    ed().toast({ kind: 'info', text: ADD_CAPTION_BLOCKED });
    return false;
  }
  // Goes at the playhead if there's room, otherwise into the next free gap (inside the video when there is one).
  const slot = v > 0 ? placeNewCaption(p.captions, t, 2, v) : placeNewCaptionAnywhere(p.captions, t, 2);
  if (!slot) {
    ed().toast({ kind: 'info', text: 'No free space for a caption here. Move the playhead to a gap.' });
    return false;
  }
  const c = { ...newCaption(slot.start, p.ratio, style || defaultCaptionStyle(p.ratio), text), end: slot.end };
  update((q) => ({
    ...q,
    captions: sortCaptions([
      ...q.captions.map((x) => (slot.trim && x.id === slot.trim.id ? retimeCaption(x, x.start, slot.trim.end) : x)),
      c,
    ]),
  }));
  ed().select({ kind: 'caption', id: c.id });
  ed().seek(slot.start);
  return true;
}

/** Arrow-key nudge of the selected caption (0.5% of the frame). */
export function nudgeSelected(dx: number, dy: number) {
  const { selection } = ed();
  if (selection?.kind !== 'caption') return;
  useProjectStore.getState().updateCaption(selection.id, (c) => ({
    ...c,
    x: Math.min(1, Math.max(0, +(c.x + dx).toFixed(4))),
    y: Math.min(1, Math.max(0, +(c.y + dy).toFixed(4))),
  }));
}

// ---------------------------------------------------------------------------
// Import media into the open project
// ---------------------------------------------------------------------------

/** Patch a media item without creating an undo step (background info like previews). */
export function patchMediaSilently(id: string, patch: Partial<MediaItem>) {
  const t = useProjectStore.temporal.getState();
  t.pause();
  update((p) => ({ ...p, media: p.media.map((m) => (m.id === id ? { ...m, ...patch, duration: m.duration } : m)) }));
  t.resume();
}

/** Poll media info until the backend finished preview/waveform. */
export async function refreshMediaUntilReady(id: string, tries = 300) {
  for (let i = 0; i < tries; i++) {
    try {
      const m = await getMedia(id);
      if (m.ready) {
        patchMediaSilently(id, m);
        return;
      }
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

export type ImportTarget = 'library' | 'video-end' | 'playhead' | 'music' | 'overlay';

/**
 * Upload files and add them to the project. Video/photos go to the library
 * (and optionally onto the video track); audio goes to the music track.
 */
export async function importFiles(files: File[], target: ImportTarget, previewHeight = 540, at?: number) {
  for (const f of files) {
    const label = `Importing ${f.name}`;
    ed().set({ task: { label, progress: 0 } });
    const up = uploadMedia(f, (p) => ed().set({ task: { label, progress: p, cancel: () => up.abort() } }), previewHeight);
    try {
      const res = await up.promise;
      const media: MediaItem = { ...res.media, duration: res.kind === 'image' ? 5 : res.duration };
      let newLayerId = '';
      update((p) => {
        let q = { ...p, media: [...p.media.filter((m) => m.id !== media.id), media] };
        const t = at ?? ed().time;
        if (media.kind === 'audio') {
          if (target !== 'library') q = addMusicAt(q, media, target === 'music' && at === undefined ? ed().time : t);
        } else if (target === 'overlay') {
          const r = addOverlayMedia(q, media, t);
          q = r.project;
          newLayerId = r.layerId;
        } else if (target === 'video-end') q = insertMediaAt(q, media, Number.MAX_SAFE_INTEGER);
        else if (target === 'playhead') q = insertMediaAt(q, media, t);
        return q;
      });
      if (newLayerId) ed().select({ kind: 'layer', id: newLayerId });
      ed().set({ task: { label: `Preparing ${f.name}`, progress: 1 } });
      pollJob(res.jobId, () => undefined).then((j) => {
        if (j.status === 'done' && j.result) patchMediaSilently(media.id, j.result as MediaItem);
      });
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'aborted')) {
        ed().toast({ kind: 'error', text: e instanceof Error ? `${f.name}: ${e.message}` : 'Import failed' });
      }
    } finally {
      ed().set({ task: null });
    }
  }
}

/** Add media returned by the backend (stock import) to the project; optionally as an overlay at `at`. */
export function addImportedMedia(res: { jobId: string; kind: MediaItem['kind']; duration: number; media: MediaItem }, overlayAt?: number) {
  const media: MediaItem = { ...res.media, duration: res.kind === 'image' ? 5 : res.duration };
  let layerId: string | undefined;
  update((p) => {
    let q = { ...p, media: [...p.media.filter((m) => m.id !== media.id), media] };
    if (overlayAt !== undefined && media.kind !== 'audio') {
      const l = newMediaLayer(media, overlayAt);
      layerId = l.id;
      q = addLayer(q, l, 'overlay');
    }
    return q;
  });
  if (layerId) ed().select({ kind: 'layer', id: layerId });
  pollJob(res.jobId, () => undefined).then((j) => {
    if (j.status === 'done' && j.result) patchMediaSilently(media.id, j.result as MediaItem);
  });
  return media;
}

export function mediaById(p: Project, id: string) {
  return p.media.find((m) => m.id === id);
}

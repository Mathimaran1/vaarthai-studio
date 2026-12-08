// Timeline (CapCut-style): toolbar, track headers (type · lock · hide · mute),
// ruler, Captions / Video (filmstrip + waveform) / Music tracks and playhead.
// Drags use beginGesture/endGesture so each drag is one undo step.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, redo, undo, useHistory, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import { ADD_CAPTION_BLOCKED, addCaptionAtPlayhead, addMusic, deleteSelection, importFiles, splitAtPlayhead } from '../lib/editorActions';
import { PEAKS_PER_SECOND, usePeaks } from '../lib/peaks';
import { MIN_CAPTION, canAddCaptionAt, clipAt, clipDur, insertMediaAt, moveClipTo, neighbourBounds, neighbourEdges, overlappingSimilarIds, retimeCaption, round, shiftCaption, timelineDuration, trimClip } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import { useFilmstrip } from '../lib/thumbs';
import { useViewport } from '../lib/useViewport';
import type { AudioClip, Caption, Clip, MediaItem, TrackFlags, Tracks } from '../types';
import { Icons } from './ui';

const HEAD_W = 120;
const ROW_FULL = { ruler: 26, captions: 36, video: 64, music: 38 };
const ROW_COMPACT = { ruler: 22, captions: 32, video: 48, music: 32 };
const GAP = 6;
const PAD_L = 12;
const MIN_ZOOM = 4;
const MAX_ZOOM = 300;
import { EFFECT_DND, hasType, MEDIA_DND, TRANSITION_DND } from '../lib/dnd';
import { setMediaDropHandler, useMediaDrag } from '../lib/mediaDrag';
import { setTemplateDropHandler, useTemplateDrag } from '../lib/templateDrag';
import { addTemplatePreset } from './StoryPanels';
import { addOverlayMedia } from '../lib/layerOps';
import type { EffectType, TransitionType } from '../../../shared/layers.ts';
import { LayerRow, LayerTrackHead, MainTransitions, NewOverlayZone, ROW_H, ROW_H_COMPACT, RulerMarkers } from './LayerRows';

type DragState =
  | { kind: 'cap-move' | 'cap-start' | 'cap-end'; id: string; px: number; orig: Caption; moved: boolean; bounds?: { min: number; max: number; prevEnd?: number; nextStart?: number } }
  | { kind: 'clip-trim-in' | 'clip-trim-out'; id: string; px: number; orig: Clip; moved: boolean }
  | { kind: 'clip-move'; id: string; px: number; orig: Clip; moved: boolean; dx: number }
  | { kind: 'mus-move' | 'mus-in' | 'mus-out' | 'mus-fade-in' | 'mus-fade-out'; id: string; px: number; orig: AudioClip; moved: boolean }
  | { kind: 'playhead' };

export default function Timeline() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const time = useEditor((s) => s.time);
  const zoom = useEditor((s) => s.zoom);
  const snap = useEditor((s) => s.snap);
  const selection = useEditor((s) => s.selection);
  const group = useEditor((s) => s.group);
  const set = useEditor((s) => s.set);
  const seek = useEditor((s) => s.seek);
  const select = useEditor((s) => s.select);
  const playing = useEditor((s) => s.playing);
  const canAddCap = useProjectStore((s) => (s.project ? canAddCaptionAt(s.project, time) : false));
  const previewQuality = useSettings((s) => s.previewQuality);
  const { canUndo, canRedo } = useHistory();
  const { compact } = useViewport();
  const ROW = compact ? ROW_COMPACT : ROW_FULL;
  const LROW = compact ? ROW_H_COMPACT : ROW_H;
  const layerTracks = project.layerTracks ?? [];
  const textTracks = layerTracks.filter((t) => t.kind === 'text');
  const overlayTracks = layerTracks.filter((t) => t.kind === 'overlay');
  const sfxTracks = layerTracks.filter((t) => t.kind === 'sfx');

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const overlayPick = useRef(false);
  const vRef = useRef<HTMLDivElement>(null);
  const headBottomRef = useRef<HTMLDivElement>(null);
  const contBottomRef = useRef<HTMLDivElement>(null);
  /** Keep the Main/Music/SFX block visible: when it would be below the visible area, shift it up over the scrolled tracks. */
  const pinBottom = () => {
    const v = vRef.current, hb = headBottomRef.current, cb = contBottomRef.current;
    if (!v || !hb || !cb) return;
    hb.style.transform = cb.style.transform = '';
    const shift = Math.min(0, v.getBoundingClientRect().bottom - hb.getBoundingClientRect().bottom - 4);
    hb.style.transform = cb.style.transform = shift ? `translateY(${shift}px)` : '';
  };
  useLayoutEffect(pinBottom);
  useEffect(() => {
    const v = vRef.current;
    if (!v) return;
    const ro = new ResizeObserver(pinBottom);
    ro.observe(v);
    return () => ro.disconnect();
  }, []);
  const [addMenu, setAddMenu] = useState(false);
  const musicRef = useRef<HTMLInputElement>(null);
  const drag = useRef<DragState | null>(null);
  const [clipDrag, setClipDrag] = useState<{ id: string; dx: number } | null>(null);
  const duration = timelineDuration(project);
  // Music past the video end stays visible (dimmed) without extending the project.
  const musicEnd = project.musicTrack.reduce((a, c) => Math.max(a, c.trackStart + clipDur(c)), 0);
  const width = Math.max(Math.max(duration, musicEnd) * zoom + 200, 400);
  const tracks: Tracks = project.tracks || {};
  const flags = (k: keyof Tracks): TrackFlags => tracks[k] || {};
  const setFlag = (k: keyof Tracks, f: keyof TrackFlags) =>
    update((p) => ({ ...p, tracks: { ...(p.tracks || {}), [k]: { ...((p.tracks || {})[k] || {}), [f]: !((p.tracks || {})[k] || {})[f] } } }));

  const fitTimeline = () => {
    const el = scrollRef.current;
    if (!el) return;
    set({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (el.clientWidth - 130) / Math.max(1, duration))) });
    el.scrollLeft = 0;
  };

  // Fit the whole project on first open.
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (fitted.current || !scrollRef.current) return;
    fitted.current = true;
    fitTimeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl + wheel zooms around the pointer.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = useEditor.getState().zoom;
      const r = el.getBoundingClientRect();
      const t = (e.clientX - r.left + el.scrollLeft - PAD_L) / z;
      const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      useEditor.getState().set({ zoom: nz });
      requestAnimationFrame(() => { el.scrollLeft = Math.max(0, t * nz + PAD_L - (e.clientX - r.left)); });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keep the playhead visible while playing.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const x = time * zoom;
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 80);
  }, [time, zoom, playing]);

  const timeAt = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + el.scrollLeft - PAD_L) / zoom);
  };

  // Snap targets in seconds (playhead, caption edges, clip boundaries).
  const snapTargets = useMemo(() => {
    const s = [0, time];
    project.videoTrack.forEach((c) => s.push(c.trackStart, c.trackStart + clipDur(c)));
    project.captions.forEach((c) => s.push(c.start, c.end));
    (project.layers ?? []).forEach((l) => s.push(l.start, l.end));
    (project.markers ?? []).forEach((m) => s.push(m.time));
    return s;
  }, [project.videoTrack, project.captions, project.layers, project.markers, time]);
  const snapT = (t: number, exclude: number[] = []) => {
    if (!snap) return t;
    const thr = 8 / zoom;
    let best = t;
    let bd = thr;
    for (const s of snapTargets) {
      if (exclude.some((e) => Math.abs(e - s) < 1e-6)) continue;
      const d = Math.abs(s - t);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };

  const startDrag = (e: React.PointerEvent, d: DragState, track?: keyof Tracks) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (track && flags(track).locked) return; // locked track: select only
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (d.kind === 'cap-move' || d.kind === 'cap-start' || d.kind === 'cap-end') d.bounds = { ...neighbourBounds(project.captions, d.id), ...neighbourEdges(project.captions, d.id) };
    drag.current = d;
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'playhead') {
      seek(timeAt(e.clientX));
      return;
    }
    const dxPx = e.clientX - d.px;
    if (!d.moved && Math.abs(dxPx) < 3) return;
    if (!d.moved) {
      d.moved = true;
      if (d.kind !== 'clip-move') beginGesture();
    }
    const dt = dxPx / zoom;
    switch (d.kind) {
      case 'cap-move': {
        // Captions share one lane: stop at the neighbours (0.05 s gap).
        const { min, max } = d.bounds!;
        const len = d.orig.end - d.orig.start;
        let s = Math.max(0, d.orig.start + dt);
        const snapped = snapT(s, [d.orig.start, d.orig.end]);
        const snappedEnd = snapT(s + len, [d.orig.start, d.orig.end]);
        if (snapped !== s) s = snapped;
        else if (snappedEnd !== s + len) s = snappedEnd - len;
        s = Math.min(Math.max(s, min), max - len);
        updateCaption(d.id, () => shiftCaption(d.orig, round(s - d.orig.start)));
        break;
      }
      // Snapped onto the neighbour's edge: touch it exactly (not 0.05 s short, e.g. 5.95 for a next start of 6).
      case 'cap-start': {
        const raw = d.orig.start + dt, sn = snapT(raw, [d.orig.start]);
        const min = d.bounds!.prevEnd !== undefined && sn !== raw && Math.abs(sn - d.bounds!.prevEnd) < 1e-6 ? sn : d.bounds!.min;
        const s = Math.min(d.orig.end - MIN_CAPTION, Math.max(min, sn));
        updateCaption(d.id, () => retimeCaption(d.orig, s, d.orig.end));
        break;
      }
      case 'cap-end': {
        const raw = d.orig.end + dt, sn = snapT(raw, [d.orig.end]);
        const max = d.bounds!.nextStart !== undefined && sn !== raw && Math.abs(sn - d.bounds!.nextStart) < 1e-6 ? sn : d.bounds!.max;
        const en = Math.max(d.orig.start + MIN_CAPTION, Math.min(max, sn));
        updateCaption(d.id, () => retimeCaption(d.orig, d.orig.start, en));
        break;
      }
      case 'clip-trim-in':
      case 'clip-trim-out': {
        const m = project.media.find((x) => x.id === d.orig.mediaId);
        if (!m) break;
        update((p) => {
          // Re-apply from the pre-drag clip each move so edits don't accumulate.
          const base = { ...p, videoTrack: p.videoTrack.map((c) => (c.id === d.id ? { ...c, in: d.orig.in, out: d.orig.out } : c)) };
          return d.kind === 'clip-trim-in'
            ? trimClip(base, d.id, 'in', d.orig.in + dt, m.duration)
            : trimClip(base, d.id, 'out', d.orig.out + dt, m.duration, m.kind === 'image');
        });
        break;
      }
      case 'clip-move':
        d.dx = dxPx;
        setClipDrag({ id: d.id, dx: dxPx });
        break;
      case 'mus-move':
        update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === d.id ? { ...c, trackStart: round(Math.max(0, snapT(d.orig.trackStart + dt))) } : c)) }));
        break;
      case 'mus-in': {
        const delta = Math.min(d.orig.out - 0.2 - d.orig.in, Math.max(-d.orig.in, Math.max(-d.orig.trackStart, dt)));
        update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === d.id ? { ...c, in: round(d.orig.in + delta), trackStart: round(d.orig.trackStart + delta) } : c)) }));
        break;
      }
      case 'mus-out': {
        const m = project.media.find((x) => x.id === d.orig.mediaId);
        const out = Math.min(m?.duration ?? d.orig.out, Math.max(d.orig.in + 0.2, d.orig.out + dt));
        update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === d.id ? { ...c, out: round(out) } : c)) }));
        break;
      }
      case 'mus-fade-in':
      case 'mus-fade-out': {
        const key = d.kind === 'mus-fade-in' ? 'fadeIn' : 'fadeOut';
        const v = (d.orig[key] ?? 0) + (d.kind === 'mus-fade-in' ? dt : -dt);
        const f = Math.round(Math.min(5, clipDur(d.orig), Math.max(0, v)) * 10) / 10;
        update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === d.id ? { ...c, [key]: f } : c)) }));
        break;
      }
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.kind === 'playhead') return;
    if (d.kind === 'clip-move') {
      setClipDrag(null);
      if (d.moved) {
        // New index: compare the dragged clip's centre with the midpoints of
        // the other clips laid out without it.
        const t = d.orig.trackStart + clipDur(d.orig) / 2 + d.dx / zoom;
        const others = project.videoTrack.filter((c) => c.id !== d.id);
        let idx = others.length;
        let acc = 0;
        for (let i = 0; i < others.length; i++) {
          if (t < acc + clipDur(others[i]) / 2) {
            idx = i;
            break;
          }
          acc += clipDur(others[i]);
        }
        update((p) => moveClipTo(p, d.id, idx));
      } else seek(timeAt(e.clientX));
      return;
    }
    if (d.moved) endGesture();
    else if (d.kind === 'cap-move' || d.kind === 'mus-move') seek(timeAt(e.clientX));
  };

  const onDropMedia = (track: 'video' | 'music') => (e: React.DragEvent) => {
    e.preventDefault();
    if (flags(track).locked) return;
    if (track === 'video' && hasType(e, TRANSITION_DND)) {
      // Onto the nearest cut between two clips.
      const type = e.dataTransfer.getData(TRANSITION_DND) as TransitionType;
      const t = timeAt(e.clientX);
      const cuts = project.videoTrack.slice(1);
      const near = cuts.reduce<(typeof cuts)[number] | null>((b, c) => (!b || Math.abs(c.trackStart - t) < Math.abs(b.trackStart - t) ? c : b), null);
      if (!near) {
        useEditor.getState().toast({ kind: 'info', text: 'Transitions go between two clips. Split the video (S) or add another clip first.' });
        return;
      }
      update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === near.id ? { ...c, transitionIn: { type, duration: c.transitionIn?.duration ?? 0.3 } } : c)) }));
      select({ kind: 'transition', id: near.id });
      return;
    }
    if (track === 'video' && hasType(e, EFFECT_DND)) {
      const type = e.dataTransfer.getData(EFFECT_DND) as EffectType;
      const c = clipAt(project.videoTrack, timeAt(e.clientX));
      if (!c) return;
      update((p) => ({ ...p, videoTrack: p.videoTrack.map((x) => (x.id === c.id ? { ...x, effects: [...(x.effects ?? []).filter((f) => f.type !== type), { type, amount: 0.6 }] } : x)) }));
      select({ kind: 'video', id: c.id });
      return;
    }
    const id = e.dataTransfer.getData(MEDIA_DND);
    if (!id) {
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) void importFiles(files, track === 'music' ? 'music' : 'playhead', previewQuality, timeAt(e.clientX));
      return;
    }
    const m = project.media.find((x) => x.id === id);
    if (!m) return;
    const t = timeAt(e.clientX);
    if (track === 'music' && m.kind === 'audio') addMusic(m, t);
    else if (track === 'video' && m.kind !== 'audio') update((p) => insertMediaAt(p, m, t));
  };

  // Pointer-based drop from the Media panel.
  const dragItem = useMediaDrag((d) => d.item);
  useEffect(() => {
    setMediaDropHandler((m, x, y) => {
      const sc = scrollRef.current;
      if (!sc) return;
      const r = sc.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      const t = Math.max(0, timeAt(x));
      if (m.kind === 'audio') {
        if (!flags('music').locked) addMusic(m, t);
        return;
      }
      const main = sc.querySelector('[data-main-row]')?.getBoundingClientRect();
      if (main && y >= main.top && y <= main.bottom) {
        if (!flags('video').locked) update((p) => insertMediaAt(p, m, t));
        return;
      }
      if (main && y > main.bottom) return;
      const row = document.elementsFromPoint(x, y).find((el) => el.getAttribute('data-kind') === 'overlay');
      const trackId = row?.getAttribute('data-layer-row') ?? undefined;
      if (trackId && project.layerTracks?.find((tr) => tr.id === trackId)?.locked) return;
      let id = '';
      update((p) => { const res = addOverlayMedia(p, m, t, trackId); id = res.layerId; return res.project; });
      select({ kind: 'layer', id });
    });
    return () => setMediaDropHandler(null);
  });

  // Pointer-based drop of text templates from the Text tab.
  const tplDrag = useTemplateDrag((d) => d.item);
  useEffect(() => {
    setTemplateDropHandler((key, x, y) => {
      const sc = scrollRef.current;
      if (!sc) return false;
      const r = sc.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      const row = document.elementsFromPoint(x, y).find((el) => el.getAttribute('data-kind') === 'text');
      const trackId = row?.getAttribute('data-layer-row') ?? undefined;
      if (trackId && project.layerTracks?.find((tr) => tr.id === trackId)?.locked) return false;
      addTemplatePreset(key, Math.max(0, timeAt(x)), trackId);
      return true;
    });
    return () => setTemplateDropHandler(null);
  });

  // Ruler ticks.
  const tickStep = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => s * zoom >= 70) ?? 600;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + tickStep * 2; t += tickStep) ticks.push(t);

  const tb = 'w-8 h-8 rounded-md text-ink flex items-center justify-center hover:bg-sel disabled:opacity-40';
  const sel = (k: string, id: string) => selection?.kind === k && selection.id === id;
  const videoEnd = project.videoTrack.reduce((a, c) => a + clipDur(c), 0);
  const capRowH = ROW.captions;
  const clashing = useMemo(() => overlappingSimilarIds(project.captions), [project.captions]);
  const capH = ROW.captions;
  const emptyClick = (e: React.PointerEvent) => {
    if (e.target === e.currentTarget) {
      select(null);
      seek(timeAt(e.clientX));
    }
  };

  return (
    <section aria-label="Timeline" className="h-full bg-bar flex flex-col select-none text-xs min-h-0">
      {/* Toolbar */}
      <div className={`${compact ? 'h-9' : 'h-10'} shrink-0 flex items-center gap-1 px-2 border-b border-line text-muted`}>
        <div className="relative mr-1">
          <button type="button" aria-haspopup="menu" aria-expanded={addMenu} onClick={() => setAddMenu((v) => !v)} className="btn-primary h-7 px-2.5 rounded-md text-xs"><Icons.Plus size={13} strokeWidth={2.6} />Add media</button>
          {addMenu && (
            <div role="menu" className="absolute left-0 top-8 z-50 w-44 rounded-lg bg-raised border border-line shadow-xl p-1 text-ink" onPointerLeave={() => setAddMenu(false)}>
              <button type="button" role="menuitem" className="w-full text-left h-8 px-2 rounded-md hover:bg-sel" onClick={() => { setAddMenu(false); overlayPick.current = false; fileRef.current?.click(); }}>Add to main video</button>
              <button type="button" role="menuitem" className="w-full text-left h-8 px-2 rounded-md hover:bg-sel" onClick={() => { setAddMenu(false); overlayPick.current = true; fileRef.current?.click(); }}>Add as overlay</button>
            </div>
          )}
        </div>
        <button type="button" aria-label="Select tool" aria-pressed="true" title="Select" className={`${tb} bg-sel text-mint`}><Icons.Pointer size={14} /></button>
        <span className="w-px h-4 bg-line2 mx-1" />
        <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo} className={tb}><Icons.Undo size={15} /></button>
        <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo} className={tb}><Icons.Redo size={15} /></button>
        <span className="w-px h-4 bg-line2 mx-1" />
        <button type="button" aria-label="Split (S)" title="Split at playhead (S)" onClick={splitAtPlayhead} className={tb}><Icons.Split size={15} /></button>
        <button type="button" aria-label="Delete selected" title="Delete (Del)" onClick={deleteSelection} disabled={!selection} className={tb}><Icons.Trash size={15} /></button>
        <span title={canAddCap ? 'Add caption at playhead (C)' : ADD_CAPTION_BLOCKED} className="inline-flex">
          <button type="button" aria-label="Add caption at playhead" disabled={!canAddCap} onClick={() => addCaptionAtPlayhead()} className={tb}><Icons.Text size={15} /></button>
        </span>
        <div className="flex-1" />
        <button type="button" aria-pressed={snap} onClick={() => set({ snap: !snap })} title="Snap to playhead and edges"
          className={`h-8 px-2.5 rounded-md font-semibold ${snap ? 'bg-sel text-mint' : 'text-muted hover:text-ink'}`}>Snap</button>
        <label className="flex items-center gap-1.5 ml-2"><span className="sr-only">Timeline zoom</span>
          <button type="button" aria-label="Zoom out" title="Zoom out (Ctrl+wheel)" className={tb} onClick={() => set({ zoom: Math.max(MIN_ZOOM, zoom / 1.3) })}>−</button>
          <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} value={zoom} onChange={(e) => set({ zoom: Number(e.target.value) })} className="w-24" />
          <button type="button" aria-label="Zoom in" title="Zoom in (Ctrl+wheel)" className={tb} onClick={() => set({ zoom: Math.min(MAX_ZOOM, zoom * 1.3) })}>+</button>
        </label>
        <button type="button" onClick={fitTimeline} title="Fit timeline (show the whole project)" className="h-8 px-2 rounded-md flex items-center gap-1 hover:bg-sel text-ink"><Icons.Fit size={14} />Fit</button>
        <input ref={fileRef} type="file" multiple accept="video/*,image/*,audio/*,.mp4,.mov,.mkv,.webm,.gif,.webp,.png,.jpg,.jpeg" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; void importFiles(f, overlayPick.current ? 'overlay' : 'video-end', previewQuality); overlayPick.current = false; }} />
        <input ref={musicRef} type="file" multiple accept="audio/*" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; void importFiles(f, 'music', previewQuality); }} />
      </div>

      <div ref={vRef} onScroll={pinBottom} className="flex-1 min-h-0 overflow-y-auto flex">
        {/* Track headers */}
        <div className="shrink-0 flex flex-col border-r border-line pb-3 bg-panel self-start min-h-full" style={{ width: HEAD_W, gap: GAP }}>
          <div className="shrink-0" style={{ height: ROW.ruler }} />
          {textTracks.map((t) => <LayerTrackHead key={t.id} track={t} h={LROW.text} />)}
          <TrackHead h={capRowH} icon={<Icons.Text size={14} />} name="Captions" f={flags('captions')} onToggle={(k) => setFlag('captions', k)} canMute={false} />
          {overlayTracks.map((t) => <LayerTrackHead key={t.id} track={t} h={LROW.overlay} />)}
          <div className="shrink-0" style={{ height: LROW.newZone }} />
          <div ref={headBottomRef} className="relative z-20 flex flex-col bg-panel" style={{ gap: GAP }}>
          <TrackHead h={ROW.video} icon={<Icons.Film size={14} />} name="Main" f={flags('video')} onToggle={(k) => setFlag('video', k)} canMute />
          <TrackHead h={ROW.music} icon={<Icons.Audio size={14} />} name="Music" f={flags('music')} onToggle={(k) => setFlag('music', k)} canMute canHide={false} />
          {sfxTracks.map((t) => <LayerTrackHead key={t.id} track={t} h={LROW.sfx} />)}
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden relative pb-3 self-start min-h-full" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="relative flex flex-col" style={{ width, gap: GAP, paddingLeft: PAD_L, paddingRight: 12 }}>
            {/* Ruler */}
            <div className="relative border-b border-[#222228] cursor-pointer" style={{ height: ROW.ruler }}
              onPointerDown={(e) => { seek(timeAt(e.clientX)); startDrag(e, { kind: 'playhead' }); }}>
              {ticks.map((t) => {
                // Labels on whole seconds only; half-second ticks are minor marks.
                const major = Math.abs(t - Math.round(t)) < 1e-6;
                return (
                  <span key={t} className={`absolute bottom-0 text-[10px] text-faint pl-1 border-l border-line2 leading-none pointer-events-none ${major ? 'h-2.5' : 'h-1.5'}`} style={{ left: t * zoom }}>
                    {major && <span className="relative -top-3">{formatShort(t)}</span>}
                  </span>
                );
              })}
              <RulerMarkers zoom={zoom} />
            </div>

            <div className="relative flex flex-col" style={{ gap: GAP }} data-above-main>
              {dragItem && dragItem.kind !== 'audio' && (
                <div aria-hidden="true" className="absolute -inset-x-3 -inset-y-0.5 z-20 pointer-events-none rounded-md border-2 border-dashed border-mint bg-mint/10 flex items-center justify-center text-mint text-xs font-semibold">
                  Drop here to add as overlay (drop on a track to use it, or in empty space for a new track)
                </div>
              )}
              {tplDrag && (
                <div aria-hidden="true" className="absolute -inset-x-3 -inset-y-0.5 z-20 pointer-events-none rounded-md border-2 border-dashed border-mint bg-mint/10 flex items-center justify-center text-mint text-xs font-semibold">
                  Drop to add “{tplDrag.label}” here
                </div>
              )}
            {textTracks.map((t) => <LayerRow key={t.id} track={t} h={LROW.text} zoom={zoom} timeAt={timeAt} snapT={snapT} />)}

            {/* Captions track */}
            <div className={`relative ${flags('captions').hidden ? 'opacity-40' : ''}`} style={{ height: capRowH }} onPointerDown={emptyClick}>
              {project.captions.map((c) => {
                const on = sel('caption', c.id) || (group.length > 1 && group.includes(c.id)); // Ctrl+A: every selected caption is lit
                const overlaps = clashing.has(c.id);
                return (
                  <div key={c.id} role="button" tabIndex={0} aria-label={`Caption ${formatShort(c.start)}: ${c.text.replace(/\n/g, ' ')}`}
                    onPointerDown={(e) => { select({ kind: 'caption', id: c.id }); startDrag(e, { kind: 'cap-move', id: c.id, px: e.clientX, orig: c, moved: false }, 'captions'); }}
                    onDoubleClick={() => !flags('captions').locked && set({ editingId: c.id, playing: false })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { select({ kind: 'caption', id: c.id }); seek(c.start); } }}
                    title={`${overlaps ? 'Overlaps another caption. ' : ''}${formatShort(c.start)} – ${formatShort(c.end)}: ${c.text.replace(/\n/g, ' ')}`}
                    className={`absolute rounded-md text-[11px] flex items-center overflow-hidden whitespace-nowrap bg-capblock text-[#fbe3ec] ${on ? 'ring-2 ring-mint z-10' : ''} ${flags('captions').locked ? 'cursor-default' : 'cursor-grab'}`}
                    style={{ left: c.start * zoom, width: Math.max(4, (c.end - c.start) * zoom - 2), height: capH }}>
                    {overlaps && (
                      <span aria-label="Overlaps another caption" title="Overlaps another caption" className="absolute left-1 top-0.5 z-10 text-[10px] leading-none text-[#ffd23f]">⚠</span>
                    )}
                    {(c.end - c.start) * zoom > 60 && (
                      <span className={`${overlaps ? 'pl-5 pr-2' : 'px-2'} truncate pointer-events-none`}>{c.text.replace(/\n/g, ' ')}</span>
                    )}
                    {!flags('captions').locked && (
                      <>
                        <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30"
                          onPointerDown={(e) => { select({ kind: 'caption', id: c.id }); startDrag(e, { kind: 'cap-start', id: c.id, px: e.clientX, orig: c, moved: false }, 'captions'); }} />
                        <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30"
                          onPointerDown={(e) => { select({ kind: 'caption', id: c.id }); startDrag(e, { kind: 'cap-end', id: c.id, px: e.clientX, orig: c, moved: false }, 'captions'); }} />
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {overlayTracks.map((t) => <LayerRow key={t.id} track={t} h={LROW.overlay} zoom={zoom} timeAt={timeAt} snapT={snapT} />)}
            <NewOverlayZone h={LROW.newZone} timeAt={timeAt} />
            </div>

            {/* Main, Music and sound effects stay pinned to the bottom edge while the tracks above scroll. */}
            <div ref={contBottomRef} className="relative z-20 flex flex-col bg-bar" style={{ gap: GAP, marginLeft: -PAD_L, paddingLeft: PAD_L, marginRight: -12, paddingRight: 12, boxShadow: '0 -8px 8px -8px rgba(0,0,0,.6)' }}>
            {/* Video track */}
            <div data-main-row className={`relative ${flags('video').hidden ? 'opacity-40' : ''}`} style={{ height: ROW.video }} onDragOver={(e) => e.preventDefault()} onDrop={onDropMedia('video')} onPointerDown={emptyClick}>
              {project.videoTrack.map((c) => {
                const m = project.media.find((x) => x.id === c.mediaId);
                const dragging = clipDrag?.id === c.id;
                const on = sel('video', c.id);
                const w = Math.max(6, clipDur(c) * zoom - 2);
                return (
                  <div key={c.id} role="button" tabIndex={0} aria-label={`Clip ${m?.name ?? ''}`}
                    onPointerDown={(e) => { select({ kind: 'video', id: c.id }); startDrag(e, { kind: 'clip-move', id: c.id, px: e.clientX, orig: c, moved: false, dx: 0 }, 'video'); }}
                    className={`absolute top-0 rounded-md overflow-hidden bg-vclip ${on ? 'ring-2 ring-mint z-10' : 'ring-1 ring-[#2b6c80]'} ${dragging ? 'opacity-80 z-20 shadow-2xl' : ''} ${flags('video').locked ? 'cursor-default' : 'cursor-grab'}`}
                    style={{ left: c.trackStart * zoom + (dragging ? clipDrag!.dx : 0), width: w, height: ROW.video }}>
                    {m && <Filmstrip media={m} clip={c} zoom={zoom} width={w} height={ROW.video - 14} />}
                    {m?.kind === 'video' && <Waveform media={m} clip={c} zoom={zoom} width={w} />}
                    <span className="absolute left-1.5 top-1 text-[10px] text-white whitespace-nowrap pointer-events-none bg-black/55 px-1 rounded">{m?.name ?? 'Missing file'} · {formatShort(clipDur(c))}</span>
                    {!flags('video').locked && (
                      <>
                        <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[7px] cursor-ew-resize hover:bg-white/40"
                          onPointerDown={(e) => { select({ kind: 'video', id: c.id }); startDrag(e, { kind: 'clip-trim-in', id: c.id, px: e.clientX, orig: c, moved: false }, 'video'); }} />
                        <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-[7px] cursor-ew-resize hover:bg-white/40"
                          onPointerDown={(e) => { select({ kind: 'video', id: c.id }); startDrag(e, { kind: 'clip-trim-out', id: c.id, px: e.clientX, orig: c, moved: false }, 'video'); }} />
                      </>
                    )}
                  </div>
                );
              })}
              <button type="button" aria-label="Add video at the end" title="Add video or photo at the end" onClick={() => fileRef.current?.click()}
                className="absolute top-0 w-10 rounded-md border-[1.5px] border-dashed border-line3 text-mint text-xl font-semibold flex items-center justify-center hover:bg-raised"
                style={{ left: videoEnd * zoom + 4, height: ROW.video }}>+</button>
              <MainTransitions h={ROW.video} zoom={zoom} />
            </div>

            {/* Music track */}
            <div className="relative" style={{ height: ROW.music }} onDragOver={(e) => e.preventDefault()} onDrop={onDropMedia('music')} onPointerDown={emptyClick}>
              {project.musicTrack.map((c) => {
                const m = project.media.find((x) => x.id === c.mediaId);
                const on = sel('music', c.id);
                return (
                  <div key={c.id} role="button" tabIndex={0} aria-label={`Music ${m?.name ?? ''}`}
                    onPointerDown={(e) => { select({ kind: 'music', id: c.id }); startDrag(e, { kind: 'mus-move', id: c.id, px: e.clientX, orig: c, moved: false }, 'music'); }}
                    className={`absolute top-0 rounded-md flex items-center px-2 text-[11px] text-[#e4dcfb] overflow-hidden whitespace-nowrap bg-mclip ${on ? 'ring-2 ring-mint z-10' : 'ring-1 ring-[#5b4a8a]'} ${flags('music').muted ? 'opacity-50' : ''} ${flags('music').locked ? 'cursor-default' : 'cursor-grab'}`}
                    style={{ left: c.trackStart * zoom, width: Math.max(6, clipDur(c) * zoom - 2), height: ROW.music }}>
                    {m && <Waveform media={m} clip={c} zoom={zoom} width={Math.max(6, clipDur(c) * zoom - 2)} color="rgba(196,180,255,0.45)" tall />}
                    <Icons.Audio size={12} className="mr-1 shrink-0 relative" /><span className="truncate pointer-events-none relative">{m?.name} · {Math.round(c.volume * 100)}%</span>
                    {/* Fade ramps: darkened triangles at the start / end. */}
                    {(c.fadeIn ?? 0) > 0 && (
                      <svg aria-hidden="true" className="absolute left-0 top-0 pointer-events-none" width={c.fadeIn! * zoom} height={ROW.music} preserveAspectRatio="none" viewBox="0 0 1 1">
                        <polygon points="0,0 1,0 0,1" fill="rgba(0,0,0,0.45)" /><line x1="0" y1="1" x2="1" y2="0" stroke="#e4dcfb" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                      </svg>
                    )}
                    {(c.fadeOut ?? 0) > 0 && (
                      <svg aria-hidden="true" className="absolute right-0 top-0 pointer-events-none" width={c.fadeOut! * zoom} height={ROW.music} preserveAspectRatio="none" viewBox="0 0 1 1">
                        <polygon points="0,0 1,0 1,1" fill="rgba(0,0,0,0.45)" /><line x1="0" y1="0" x2="1" y2="1" stroke="#e4dcfb" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                      </svg>
                    )}
                    {/* Past the video end: not exported. */}
                    {videoEnd > 0 && c.trackStart + clipDur(c) > videoEnd && (
                      <div aria-hidden="true" title="Past the end of the video: not exported" className="absolute top-0 bottom-0 right-0 bg-black/55 pointer-events-none"
                        style={{ left: Math.max(0, (videoEnd - c.trackStart) * zoom) }} />
                    )}
                    {!flags('music').locked && (
                      <>
                        <span aria-hidden="true" title="Drag to set the fade in" className="absolute top-0 w-[8px] h-[8px] rounded-full bg-[#e4dcfb] cursor-ew-resize z-[1]"
                          style={{ left: Math.min((c.fadeIn ?? 0) * zoom, Math.max(0, clipDur(c) * zoom - 16)) + 4 }}
                          onPointerDown={(e) => { select({ kind: 'music', id: c.id }); startDrag(e, { kind: 'mus-fade-in', id: c.id, px: e.clientX, orig: c, moved: false }, 'music'); }} />
                        <span aria-hidden="true" title="Drag to set the fade out" className="absolute top-0 w-[8px] h-[8px] rounded-full bg-[#e4dcfb] cursor-ew-resize z-[1]"
                          style={{ right: Math.min((c.fadeOut ?? 0) * zoom, Math.max(0, clipDur(c) * zoom - 16)) + 4 }}
                          onPointerDown={(e) => { select({ kind: 'music', id: c.id }); startDrag(e, { kind: 'mus-fade-out', id: c.id, px: e.clientX, orig: c, moved: false }, 'music'); }} />
                        <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30"
                          onPointerDown={(e) => { select({ kind: 'music', id: c.id }); startDrag(e, { kind: 'mus-in', id: c.id, px: e.clientX, orig: c, moved: false }, 'music'); }} />
                        <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30"
                          onPointerDown={(e) => { select({ kind: 'music', id: c.id }); startDrag(e, { kind: 'mus-out', id: c.id, px: e.clientX, orig: c, moved: false }, 'music'); }} />
                      </>
                    )}
                  </div>
                );
              })}
              <button type="button" onClick={() => musicRef.current?.click()}
                className="absolute top-0 px-2.5 rounded-md border-[1.5px] border-dashed border-line3 text-mint font-semibold whitespace-nowrap hover:bg-raised"
                style={{ left: Math.max(videoEnd, ...project.musicTrack.map((c) => c.trackStart + clipDur(c))) * zoom + 4, height: ROW.music }}>+ Add music</button>
            </div>

            {sfxTracks.map((t) => <LayerRow key={t.id} track={t} h={LROW.sfx} zoom={zoom} timeAt={timeAt} snapT={snapT} />)}
            </div>

            {/* Playhead: white line with a handle on the ruler */}
            <div className="absolute top-0 bottom-0 w-px bg-white z-30 pointer-events-none" style={{ left: PAD_L + time * zoom }}>
              <span className="absolute -top-px -left-[6px] w-[13px] h-[14px] bg-white rounded-[3px] pointer-events-auto cursor-ew-resize"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%)' }}
                onPointerDown={(e) => startDrag(e, { kind: 'playhead' })} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TrackHead({ h, icon, name, f, onToggle, canMute, canHide = true }: {
  h: number; icon: ReactNode; name: string; f: TrackFlags; onToggle: (k: keyof TrackFlags) => void; canMute: boolean; canHide?: boolean;
}) {
  // Icons show on hover/focus; an active state (locked/hidden/muted) always shows.
  // Inactive toggles take no space until hover/focus, so the track name is never cut.
  const btn = (on: boolean) => `w-6 h-6 shrink-0 rounded items-center justify-center ${on ? 'flex text-mint' : 'hidden group-hover:flex group-focus-within:flex text-faint hover:text-ink'}`;
  return (
    <div className="group flex items-center gap-1 pl-3 pr-1 text-muted shrink-0 hover:bg-[#1a1a1f]" style={{ height: h }}>
      <span className="text-ink shrink-0" aria-hidden="true">{icon}</span>
      <span className="flex-1 min-w-0 truncate text-xs text-ink" title={name}>{name}</span>
      <button type="button" aria-label={`${f.locked ? 'Unlock' : 'Lock'} ${name} track`} aria-pressed={!!f.locked} title={f.locked ? 'Unlock track' : 'Lock track'} onClick={() => onToggle('locked')} className={btn(!!f.locked)}>
        {f.locked ? <Icons.Lock size={12} /> : <Icons.Unlock size={12} />}
      </button>
      {canHide && (
        <button type="button" aria-label={`${f.hidden ? 'Show' : 'Hide'} ${name} track`} aria-pressed={!!f.hidden} title={f.hidden ? 'Show track' : 'Hide track'} onClick={() => onToggle('hidden')} className={btn(!!f.hidden)}>
          {f.hidden ? <Icons.EyeOff size={12} /> : <Icons.Eye size={12} />}
        </button>
      )}
      {canMute && (
        <button type="button" aria-label={`${f.muted ? 'Unmute' : 'Mute'} ${name} track`} aria-pressed={!!f.muted} title={f.muted ? 'Unmute' : 'Mute'} onClick={() => onToggle('muted')} className={btn(!!f.muted)}>
          {f.muted ? <Icons.Mute size={12} /> : <Icons.Volume size={12} />}
        </button>
      )}
    </div>
  );
}

/** Thumbnails tiled across the visible part (in..out) of a clip. */
function Filmstrip({ media, clip, zoom, width, height }: { media: MediaItem; clip: Clip; zoom: number; width: number; height: number }) {
  const strip = useFilmstrip(media.kind === 'audio' ? undefined : media.id, media.ready);
  if (!strip || !strip.urls.length) {
    return media.thumbUrl ? <img src={media.thumbUrl} alt="" className="absolute inset-0 w-full object-cover opacity-60 pointer-events-none" style={{ height }} draggable={false} /> : null;
  }
  const aspect = media.width && media.height ? media.width / media.height : 16 / 9;
  const tileW = Math.max(24, Math.round(height * aspect));
  const tiles: { x: number; url: string }[] = [];
  for (let x = 0; x < width; x += tileW) {
    const t = clip.in + (x + tileW / 2) / zoom;
    const i = strip.interval > 0 ? Math.min(strip.urls.length - 1, Math.max(0, Math.floor(t / strip.interval))) : 0;
    tiles.push({ x, url: strip.urls[i] });
  }
  return (
    <div className="absolute left-0 top-0 right-0 overflow-hidden pointer-events-none" style={{ height }} aria-hidden="true">
      {tiles.map((tile) => (
        <img key={tile.x} src={tile.url} alt="" draggable={false} className="absolute top-0 object-cover" style={{ left: tile.x, width: tileW, height }} />
      ))}
    </div>
  );
}

/** Thin waveform strip at the bottom of a clip (or behind a music clip). */
function Waveform({ media, clip, zoom, width, color = 'rgba(111,199,220,0.85)', tall = false }: {
  media: MediaItem; clip: Clip; zoom: number; width: number; color?: string; tall?: boolean;
}) {
  const peaks = usePeaks(media.peaksUrl);
  const ref = useRef<HTMLCanvasElement>(null);
  const H = tall ? 30 : 14;
  const w = Math.max(6, Math.floor(width));
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !peaks) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, H);
    ctx.fillStyle = color;
    const bar = 2;
    for (let x = 0; x < w; x += bar) {
      const t0 = clip.in + x / zoom;
      const t1 = clip.in + (x + bar) / zoom;
      let v = 0;
      for (let i = Math.floor(t0 * PEAKS_PER_SECOND); i <= Math.floor(t1 * PEAKS_PER_SECOND) && i < peaks.length; i++) v = Math.max(v, peaks[i]);
      const h = Math.max(1, Math.min(1, v * 1.6) * (H - 2));
      ctx.fillRect(x, (H - h) / 2, bar - 0.5, h);
    }
  }, [peaks, w, H, clip.in, zoom, color]);
  if (!media.peaksUrl) return null;
  return <canvas ref={ref} aria-hidden="true" className={`absolute left-0 bottom-0 pointer-events-none ${tall ? '' : 'bg-black/40'}`} style={{ width: w, height: H }} />;
}

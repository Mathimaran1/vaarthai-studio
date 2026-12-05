// Project operations for storytelling layers and tracks (pure; used with the
// zustand store so every call is one undo step).

import {
  FULL_FRAME, layoutFor, motionKeyframes, setKeyframe,
  type Animatable, type Ease, type Layer, type LayoutId, type MediaLayer, type MotionPreset, type SfxLayer, type TemplateId,
  type TextLayer, type Track, type TrackKind, type Transition, type VisualLayer,
} from '../../../shared/layers.ts';
import { templateDef } from '../../../shared/textTemplates.ts';
import type { MediaItem, Project } from '../types';
import { uid } from './projectOps';

export const layersOf = (p: Project) => p.layers ?? [];
export const tracksOf = (p: Project) => p.layerTracks ?? [];
const r3 = (n: number) => Math.round(n * 1000) / 1000;

const DEFAULT_NAME: Record<TrackKind, string> = { text: 'Text', overlay: 'Overlay', sfx: 'Sound effects' };

/** Add a track. Display order top → bottom: text tracks, overlays (newest on top), sound effects. */
export function addTrack(p: Project, kind: TrackKind): { project: Project; track: Track } {
  const tracks = tracksOf(p);
  const n = tracks.filter((t) => t.kind === kind).length + 1;
  const track: Track = { id: uid('trk'), kind, name: kind === 'sfx' ? DEFAULT_NAME.sfx : `${DEFAULT_NAME[kind]} ${n}` };
  let at = tracks.length;
  if (kind === 'text') at = 0; // newest text track on top
  if (kind === 'overlay') at = tracks.findIndex((t) => t.kind === 'overlay') >= 0 ? tracks.findIndex((t) => t.kind === 'overlay') : tracks.filter((t) => t.kind === 'text').length;
  const next = [...tracks];
  next.splice(at, 0, track);
  return { project: { ...p, layerTracks: next }, track };
}

/** Is [start,end) free on this track (excluding layer `ignore`)? */
export function trackFree(p: Project, trackId: string, start: number, end: number, ignore?: string): boolean {
  return !layersOf(p).some((l) => l.trackId === trackId && l.id !== ignore && start < l.end - 1e-3 && end > l.start + 1e-3);
}

/** First track of `kind` with room at [start,end), creating one if needed. */
export function trackWithRoom(p: Project, kind: TrackKind, start: number, end: number, prefer?: string): { project: Project; trackId: string } {
  if (prefer && tracksOf(p).some((t) => t.id === prefer) && trackFree(p, prefer, start, end)) return { project: p, trackId: prefer };
  const t = tracksOf(p).filter((x) => x.kind === kind).reverse().find((x) => trackFree(p, x.id, start, end)); // lowest overlay first
  if (t) return { project: p, trackId: t.id };
  const { project, track } = addTrack(p, kind);
  return { project, trackId: track.id };
}

/** New text layers that overlap others in time get a free vertical slot, so stacked headlines don't cover each other (or the whole video). */
function freeTextY(p: Project, layer: TextLayer): number {
  const others = layersOf(p).filter((l): l is TextLayer => l.kind === 'text' && l.start < layer.end - 1e-3 && l.end > layer.start + 1e-3);
  const y0 = layer.transform.y;
  const free = (y: number) => others.every((o) => Math.abs(o.transform.y - y) >= 0.16);
  if (free(y0)) return y0;
  return [0.2, 0.8, 0.5, 0.65, 0.35, 0.12, 0.9].find(free) ?? y0;
}

export function addLayer(p: Project, layer: Layer, kind: TrackKind, preferTrack?: string): Project {
  const { project, trackId } = trackWithRoom(p, kind, layer.start, layer.end, preferTrack);
  const placed = layer.kind === 'text' ? { ...layer, transform: { ...layer.transform, y: freeTextY(p, layer) } } : layer;
  return { ...project, layers: [...layersOf(project), { ...placed, trackId }] };
}

export function updateLayer(p: Project, id: string, fn: (l: Layer) => Layer): Project {
  return { ...p, layers: layersOf(p).map((l) => (l.id === id ? fn(l) : l)) };
}

export function removeLayer(p: Project, id: string): Project {
  return { ...p, layers: layersOf(p).filter((l) => l.id !== id) };
}

/** Remove empty overlay/text tracks (keeps at least the ones with layers). */
export function pruneTracks(p: Project): Project {
  const used = new Set(layersOf(p).map((l) => l.trackId));
  return { ...p, layerTracks: tracksOf(p).filter((t) => used.has(t.id)) };
}

// ---- Factories ---------------------------------------------------------------

const visualBase = { opacity: 1, blend: 'normal' as const, blur: 0 };

export function newMediaLayer(m: MediaItem, start: number, layout: LayoutId = 'full', ratio = 9 / 16, forceDur?: number): MediaLayer {
  const src = m.duration || 4;
  // Animated GIF/WebP loop: at least 3 s on the timeline. Videos: up to 4 s.
  const dur = forceDur ?? (m.kind === 'image' ? 3 : m.animated ? Math.max(3, src) : Math.min(4, src));
  const lay = layoutFor(layout);
  // Transparent media (logos, stickers, alpha video) keep their shape: half the frame wide, centred.
  let transform = lay.transform;
  if ((m.alpha || m.animated) && layout === 'full' && m.width && m.height) {
    const w = 0.5;
    const h = Math.min(0.9, (w * (m.height / m.width)) * ratio);
    transform = { ...transform, w, h };
  }
  return {
    kind: 'media', id: uid('lay'), trackId: '', mediaId: m.id, start: r3(start), end: r3(start + dur),
    in: 0, out: m.kind === 'image' ? dur : m.animated ? src : dur,
    speed: 1, volume: 1, muted: true, loop: m.animated || undefined,
    ...visualBase, transform, mask: lay.mask, transIn: lay.transIn,
  };
}

export function newTextLayer(template: TemplateId, start: number, data: Record<string, string> = {}): TextLayer {
  const def = templateDef(template);
  return {
    kind: 'text', id: uid('txt'), trackId: '', template, data: { ...def.defaults, ...data }, start: r3(start), end: r3(start + def.duration),
    ...visualBase, transform: { ...FULL_FRAME, y: def.y },
  };
}

export function newAdjustLayer(start: number, dur = 3): VisualLayer {
  return { kind: 'adjust', id: uid('adj'), trackId: '', start: r3(start), end: r3(start + dur), ...visualBase, transform: { ...FULL_FRAME }, effects: [] };
}

export function newSfx(sfx: string, start: number, duration: number, volume = 1, auto?: string): SfxLayer {
  return { kind: 'sfx', id: uid('sfx'), trackId: '', sfx, start: r3(start), end: r3(start + Math.max(0.1, duration)), volume, auto };
}

// ---- Keyframes -------------------------------------------------------------------

/** Set a property: with keyframes, write a keyframe at the playhead; without, change the base value. */
export function setProp(l: VisualLayer, prop: Animatable, v: number, t: number): VisualLayer {
  const kfs = l.keyframes?.[prop];
  if (kfs && kfs.length) return { ...l, keyframes: { ...l.keyframes, [prop]: setKeyframe(kfs, t - l.start, v) } };
  if (prop === 'opacity') return { ...l, opacity: v };
  if (prop === 'blur') return { ...l, blur: v };
  return { ...l, transform: { ...l.transform, [prop]: v } };
}

/** Diamond button: add a keyframe at the playhead, or remove the one that's there. */
export function toggleKeyframe(l: VisualLayer, prop: Animatable, current: number, t: number, ease: Ease = 'easeInOut'): VisualLayer {
  const lt = t - l.start;
  const kfs = l.keyframes?.[prop] ?? [];
  const hit = kfs.find((k) => Math.abs(k.t - lt) <= 1 / 30);
  const next = hit ? kfs.filter((k) => k !== hit) : setKeyframe(kfs, lt, current, ease);
  const keyframes = { ...l.keyframes, [prop]: next };
  if (!next.length) delete keyframes[prop];
  return { ...l, keyframes };
}

export function applyMotion(l: MediaLayer, preset: MotionPreset): MediaLayer {
  return { ...l, keyframes: { ...motionKeyframes(preset, l.end - l.start) } };
}

export function applyLayout(l: MediaLayer, id: LayoutId, edgeType: 'straight' | 'wave' | 'torn' = 'straight', color = '#e3191b'): MediaLayer {
  const lay = layoutFor(id, edgeType, color);
  return { ...l, transform: lay.transform, mask: lay.mask, transIn: lay.transIn ?? l.transIn, keyframes: undefined };
}

export function setTransition(l: VisualLayer, where: 'in' | 'out', tr: Transition | undefined): VisualLayer {
  return where === 'in' ? { ...l, transIn: tr } : { ...l, transOut: tr };
}

/**
 * Add media as an overlay clip at `start`. Images are 5 s, videos use their full length.
 * `trackId` puts it on that track when there is room; otherwise (or with no trackId) a NEW track above Main is made.
 */
export function addOverlayMedia(p: Project, m: MediaItem, start: number, trackId?: string): { project: Project; layerId: string } {
  const ratio = p.ratio === '9:16' ? 9 / 16 : p.ratio === '1:1' ? 1 : 16 / 9;
  const dur = m.kind === 'image' ? 5 : m.animated ? Math.max(3, m.duration || 3) : m.duration || 4;
  let l = newMediaLayer(m, Math.max(0, start), 'full', ratio, dur);
  // Opaque media: fit inside the frame at 80% so the video stays visible around it (alpha/animated media keep their own shape).
  if (!m.alpha && !m.animated) {
    const f = fitLayer(l, m, p.ratio, 'fit');
    l = { ...f, transform: { ...f.transform, w: r3(f.transform.w * 0.8), h: r3(f.transform.h * 0.8) } };
  }
  if (trackId && tracksOf(p).some((t) => t.id === trackId && t.kind === 'overlay') && trackFree(p, trackId, l.start, l.end)) {
    return { project: { ...p, layers: [...layersOf(p), { ...l, trackId }] }, layerId: l.id };
  }
  const r = addTrack(p, 'overlay');
  return { project: { ...r.project, layers: [...layersOf(r.project), { ...l, trackId: r.track.id }] }, layerId: l.id };
}

/** Fit (contain) / Fill (cover) / Original size of a media layer inside the frame, centred. */
export function fitLayer(l: MediaLayer, m: MediaItem | undefined, ratio: Project['ratio'], mode: 'fit' | 'fill' | 'original'): MediaLayer {
  if (!m?.width || !m.height) return l;
  const [fw, fh] = ratio === '9:16' ? [1080, 1920] : ratio === '1:1' ? [1080, 1080] : [1920, 1080];
  const fa = fw / fh, ar = m.width / m.height;
  let w: number, h: number;
  if (mode === 'original') { w = Math.min(1.5, m.width / fw); h = Math.min(1.5, m.height / fh); }
  else if ((mode === 'fit') === (ar > fa)) { w = 1; h = fa / ar; }
  else { h = 1; w = ar / fa; }
  const base = { ...l.transform, w: r3(w), h: r3(h), x: 0.5, y: 0.5, scale: 1, rotation: 0, panX: 0, panY: 0, cropL: 0, cropR: 0, cropT: 0, cropB: 0 };
  return { ...l, transform: base };
}

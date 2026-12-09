// Project operations for storytelling layers and tracks (pure; used with the
// zustand store so every call is one undo step).

import {
  DEFAULT_CHROMA, FULL_FRAME, layoutFor, layoutPlan, motionKeyframes, setKeyframe, type Mask, type Placement,
  type Animatable, type Ease, type Effect, type Layer, type LayoutId, type MediaLayer, type MotionPreset, type SfxLayer, type TemplateId,
  type TextLayer, type Track, type TrackKind, type Transition, type VisualLayer, SPLIT_TOP, SPLIT_BOTTOM } from '../../../shared/layers.ts';
import { hexToRgb } from '../../../shared/fx.ts';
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

/** Apply a motion preset (replaces keyframes). Remembers the pre-motion transform/keyframes so removeMotion can restore them. */
export function applyMotion<L extends VisualLayer>(l: L, preset: MotionPreset): L {
  const base = l.motionBase ?? { transform: { ...l.transform }, keyframes: l.keyframes };
  return { ...l, keyframes: { ...motionKeyframes(preset, l.end - l.start, base.transform) }, motionBase: { ...base, preset } };
}

/** Remove the motion: restore the transform/keyframes from before it, or (no record) just clear the keyframes. */
export function removeMotion<L extends VisualLayer>(l: L): L {
  const { motionBase, ...rest } = l;
  if (!motionBase) return { ...rest, keyframes: undefined } as L;
  const kfs = motionBase.keyframes && Object.keys(motionBase.keyframes).length ? motionBase.keyframes : undefined;
  return { ...rest, transform: { ...motionBase.transform }, keyframes: kfs } as L;
}

export const frameAspect = (ratio: Project['ratio']) => (ratio === '9:16' ? 9 / 16 : ratio === '1:1' ? 1 : 16 / 9);

export function applyLayout(l: MediaLayer, id: LayoutId, edgeType: 'straight' | 'wave' | 'torn' = 'straight', color = '#e3191b', size?: number, aspect = 9 / 16): MediaLayer {
  return placeLayer(l, layoutFor(id, edgeType, color, size, aspect), id);
}

/** Put a layer at a placement (transform + mask + entry transition); clears keyframes. */
export function placeLayer(l: MediaLayer, pl: Placement, layout?: LayoutId): MediaLayer {
  return { ...l, transform: { ...pl.transform }, mask: pl.mask, transIn: pl.transIn ?? l.transIn, keyframes: undefined, layout };
}

/** Main-video clip playing at timeline time t. */
export function mainClipAt(p: Project, t: number) {
  return p.videoTrack.find((c) => t >= c.trackStart - 1e-3 && t < c.trackStart + (c.out - c.in) / (c.speed || 1) - 1e-3);
}

/**
 * A muted overlay copy of the main video that stays in sync with it over [start, end) (clipped to the clip under `start`).
 * `mediaId` swaps in another file with the same timing (e.g. a person cut-out made from this clip range, starting at `fileIn`).
 */
export function speakerLayer(p: Project, start: number, end: number, opts: { mediaId?: string; fileIn?: number } = {}): MediaLayer | null {
  const c = mainClipAt(p, start);
  if (!c) return null;
  const speed = c.speed || 1;
  const clipEnd = c.trackStart + (c.out - c.in) / speed;
  const s = Math.max(start, c.trackStart);
  const e = Math.min(end, clipEnd);
  if (e - s < 0.1) return null;
  const srcIn = c.in + (s - c.trackStart) * speed;
  const inn = opts.fileIn != null ? srcIn - opts.fileIn : srcIn;
  return {
    kind: 'media', id: uid('lay'), trackId: '', mediaId: opts.mediaId ?? c.mediaId, start: r3(s), end: r3(e),
    in: r3(inn), out: r3(inn + (e - s) * speed), speed, volume: 0, muted: true,
    ...visualBase, transform: { ...FULL_FRAME },
  };
}

/** Box of the main video as the compositor draws it (contain-fit), so a copy lines up exactly. */
export function mainVideoBox(p: Project, mediaId: string): Placement['transform'] {
  const m = p.media.find((x) => x.id === mediaId);
  if (!m?.width || !m.height) return { ...FULL_FRAME };
  const fa = frameAspect(p.ratio), ar = m.width / m.height;
  return ar > fa ? { ...FULL_FRAME, h: r3(fa / ar) } : { ...FULL_FRAME, w: r3(ar / fa) };
}

export type LayoutBuild = { project: Project; layerIds: string[]; missingSpeaker: boolean };

/**
 * Apply layout `id` in one go: B-roll slots get `media` (or `target` for the first slot), then the
 * blurred background and the in-sync speaker copy when the layout has them. All layers share one time span.
 */
export function buildLayout(p: Project, id: LayoutId, o: {
  start: number; media: MediaItem[]; target?: MediaLayer; edge?: 'straight' | 'wave' | 'torn'; color?: string; size?: number; dur?: number;
}): LayoutBuild {
  const aspect = frameAspect(p.ratio);
  const plan = layoutPlan(id, o.edge ?? 'straight', o.color ?? '#e3191b', aspect, o.size);
  const start = o.target ? o.target.start : Math.max(0, o.start);
  const firstMedia = o.media[0];
  const dur = o.target ? o.target.end - o.target.start
    : o.dur ?? (firstMedia ? newMediaLayer(firstMedia, start).end - start : 5);
  const end = start + dur;
  let q = p;
  const ids: string[] = [];
  let mi = 0;
  plan.broll.forEach((pl, i) => {
    if (i === 0 && o.target) {
      q = updateLayer(q, o.target.id, (l) => placeLayer(l as MediaLayer, pl, id));
      ids.push(o.target.id);
      return;
    }
    const m = o.media[mi++];
    if (!m) return;
    const l = placeLayer(newMediaLayer(m, start, 'full', aspect, dur), pl, id);
    q = addLayer(q, l, 'overlay');
    ids.push(l.id);
  });
  let missingSpeaker = false;
  if (plan.speaker) {
    const sp = speakerLayer(q, start, end);
    if (!sp) missingSpeaker = true;
    else {
      if (plan.blurBackground) {
        const bg: VisualLayer = { ...newAdjustLayer(sp.start, sp.end - sp.start), blur: 40, effects: [] };
        q = addLayer(q, bg, 'overlay');
        ids.push(bg.id);
      }
      const l = placeLayer(sp, plan.speaker, id);
      q = addLayer(q, l, 'overlay');
      ids.push(l.id);
    }
  }
  return { project: q, layerIds: ids, missingSpeaker };
}

/** A layout the user saved (geometry + shape of one overlay), reusable in any project. */
export type SavedLayout = { id: string; name: string; layout?: LayoutId; transform: Placement['transform']; mask?: Mask; transIn?: Transition };

export function saveLayoutFrom(l: MediaLayer, name: string): SavedLayout {
  return { id: uid('myl'), name: name.trim() || 'My layout', layout: l.layout, transform: { ...l.transform }, mask: l.mask, transIn: l.transIn };
}

export function applySavedLayout(l: MediaLayer, s: SavedLayout): MediaLayer {
  return placeLayer(l, { transform: s.transform, mask: s.mask, transIn: s.transIn }, s.layout);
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

/**
 * Replace the background of main-clip range [start, end): `backdrop` fills the frame (videos and GIFs loop), and the
 * person cut-out (`cut`, made from the main clip, its file time 0 = `srcStart`) is drawn above it. Backdrop goes in first,
 * so the cut-out lands on a track above it. One project update = one undo step. Returns null when no main clip is there.
 */
export function replaceBackground(p: Project, o: { start: number; end: number; cut: MediaItem; srcStart: number; backdrop: MediaItem }): { project: Project; backdropId: string; cutId: string } | null {
  const sp = speakerLayer(p, o.start, o.end, { mediaId: o.cut.id, fileIn: o.srcStart });
  if (!sp) return null;
  const span = r3(sp.end - sp.start);
  const clip = mainClipAt(p, sp.start)!;
  const media = [...p.media.filter((x) => x.id !== o.cut.id && x.id !== o.backdrop.id), o.cut, o.backdrop];
  const base = fitLayer(newMediaLayer(o.backdrop, sp.start, 'full', frameAspect(p.ratio), span), o.backdrop, p.ratio, 'fill');
  const back: MediaLayer = {
    ...base, transform: { ...base.transform }, mask: undefined, transIn: undefined, start: sp.start, end: sp.end, volume: 0, muted: true,
    in: 0, out: o.backdrop.kind === 'video' ? r3(Math.min(span, o.backdrop.duration || span)) : span,
    loop: o.backdrop.kind === 'video' && (o.backdrop.duration || 0) < span ? true : base.loop,
  };
  const cutLayer: MediaLayer = { ...sp, front: true, transform: mainVideoBox(p, clip.mediaId), mask: undefined };
  let q: Project = { ...p, media };
  q = addLayer(q, back, 'overlay');
  q = addLayer(q, cutLayer, 'overlay');
  return { project: q, backdropId: back.id, cutId: cutLayer.id };
}

/**
 * Spotlight the speaker: the person cut-out (`cut`) sits above a copy of the same video whose background is dimmed, blurred
 * and/or black & white, with an optional glow round the person. One project update = one undo step. Null when no main clip is there.
 */
export type SpotlightLook = { dim: number; blur: number; bw: boolean; glow: number; outline: number; outlineColor: string };
export const DEFAULT_SPOTLIGHT: SpotlightLook = { dim: 0.55, blur: 14, bw: false, glow: 0.3, outline: 0.5, outlineColor: '#ff2a2a' };
export function spotlightPerson(p: Project, o: { start: number; end: number; cut: MediaItem; srcStart: number; look: SpotlightLook }): { project: Project; backId: string; cutId: string } | null {
  const sp = speakerLayer(p, o.start, o.end, { mediaId: o.cut.id, fileIn: o.srcStart });
  const back = speakerLayer(p, o.start, o.end);
  if (!sp || !back) return null;
  const clip = mainClipAt(p, sp.start)!;
  const fx: Effect[] = [];
  if (o.look.bw) fx.push({ type: 'bw', amount: 1 });
  if (o.look.dim > 0) fx.push({ type: 'dim', amount: o.look.dim });
  const cutFx: Effect[] = [];
  if (o.look.outline > 0) cutFx.push({ type: 'outline', amount: o.look.outline, color: o.look.outlineColor });
  if (o.look.glow > 0) cutFx.push({ type: 'glow', amount: o.look.glow });
  const backLayer: MediaLayer = { ...back, transform: mainVideoBox(p, clip.mediaId), blur: o.look.blur, effects: fx.length ? fx : undefined, auto: 'spotlight-back' };
  const cutLayer: MediaLayer = { ...sp, front: true, transform: mainVideoBox(p, clip.mediaId), mask: undefined, effects: cutFx.length ? cutFx : undefined, auto: 'spotlight' };
  let q: Project = { ...p, media: [...p.media.filter((x) => x.id !== o.cut.id), o.cut] };
  q = addLayer(q, backLayer, 'overlay');
  q = addLayer(q, cutLayer, 'overlay');
  return { project: q, backId: backLayer.id, cutId: cutLayer.id };
}

/** Remove a spotlight: the cut-out and the dimmed copy under it (same time span). */
export function removeSpotlight(p: Project, cutId: string): Project {
  const cut = layersOf(p).find((l) => l.id === cutId);
  if (!cut) return p;
  return layersOf(p).filter((l) => l.kind !== 'sfx' && l.auto === 'spotlight-back' && l.start === cut.start && l.end === cut.end)
    .reduce((q, l) => removeLayer(q, l.id), removeLayer(p, cutId));
}
export const spotlights = (p: Project): MediaLayer[] => layersOf(p).filter((l): l is MediaLayer => l.kind === 'media' && l.auto === 'spotlight');

/**
 * Highlight one item (an overlay, text layer or caption): an adjustment layer over its time span, on a new track just
 * beneath it, dims / blurs / greys everything drawn below (video, other overlays). The item itself stays untouched.
 * Captions are drawn above all layers, so their adjustment goes on the top track. One update = one undo step.
 */
export type HighlightLook = Pick<SpotlightLook, 'dim' | 'blur' | 'bw'>;
export function highlightItem(p: Project, o: { target: { kind: 'layer' | 'caption'; id: string }; look: HighlightLook }): { project: Project; id: string } | null {
  let start: number, end: number, kind: TrackKind, at: number;
  const tracks = tracksOf(p);
  if (o.target.kind === 'caption') {
    const c = p.captions.find((x) => x.id === o.target.id);
    if (!c || c.end - c.start < 0.1) return null;
    start = c.start; end = c.end; kind = 'text'; at = 0;
  } else {
    const l = layersOf(p).find((x) => x.id === o.target.id);
    if (!l || l.kind === 'sfx' || l.kind === 'adjust') return null;
    const i = tracks.findIndex((t) => t.id === l.trackId);
    if (i < 0) return null;
    start = l.start; end = l.end; kind = tracks[i].kind; at = i + 1; // array order is top first: just beneath the item's track
  }
  const fx: Effect[] = [];
  if (o.look.bw) fx.push({ type: 'bw', amount: 1 });
  if (o.look.dim > 0) fx.push({ type: 'dim', amount: o.look.dim });
  const dur = r3(end - start), fade = Math.min(0.3, dur / 4);
  const adj: VisualLayer = { ...newAdjustLayer(start, dur), blur: o.look.blur, effects: fx, auto: 'highlight', transIn: { type: 'dissolve', duration: fade }, transOut: { type: 'dissolve', duration: fade } };
  const track: Track = { id: uid('trk'), kind, name: 'Highlight' };
  const next = [...tracks];
  next.splice(at, 0, track);
  return { project: { ...p, layerTracks: next, layers: [...layersOf(p), { ...adj, trackId: track.id }] }, id: adj.id };
}
export const highlights = (p: Project): VisualLayer[] => layersOf(p).filter((l): l is VisualLayer => l.kind !== 'sfx' && l.auto === 'highlight');
export const removeHighlight = (p: Project, id: string): Project => pruneTracks(removeLayer(p, id));

/** The backdrop under a person cut-out made by replaceBackground: the muted, non-front media layer with the same span. */
export function backdropOf(p: Project, cut: MediaLayer): MediaLayer | undefined {
  return layersOf(p).find((l): l is MediaLayer => l.kind === 'media' && !l.front && l.id !== cut.id && l.muted === true
    && l.start === cut.start && l.end === cut.end && l.transform.h >= 1 - 1e-3);
}

/** Remove a replaced background: the cut-out and its backdrop. */
export function removeReplacedBackground(p: Project, cutId: string): Project {
  const cut = layersOf(p).find((l): l is MediaLayer => l.id === cutId && l.kind === 'media');
  const back = cut && backdropOf(p, cut);
  return removeLayer(back ? removeLayer(p, back.id) : p, cutId);
}

/**
 * Chroma-key settings that fit a screen colour. The key works on colour distance from the screen colour, and a dull
 * olive screen is much closer to a grey shirt than pure #00ff00 is, so the tolerance scales with how colourful the screen is.
 */
export function keySettingsFor(color: string): { color: string; strength: number; softness: number; spill: number } {
  const [r, g, b] = hexToRgb(color);
  const cb = (-0.168736 * r - 0.331264 * g + 0.5 * b) / 255, cr = (0.5 * r - 0.418688 * g - 0.081312 * b) / 255;
  const d = Math.hypot(cb, cr); // how far the screen is from a neutral grey
  const lo = 0.3 * d, hi = 0.65 * d; // keyed fully below lo, kept fully above hi
  const clamp = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v));
  return { color, strength: r3(clamp((lo - 0.02) / 0.4, 0.02, 0.6)), softness: r3(clamp((hi - lo - 0.01) / 0.3, 0.05, 0.6)), spill: 0.7 };
}

/** Green / blue screen version of replaceBackground: no cut-out file, the speaker is the main clip itself with its screen colour keyed out (instant, live in preview and export). */
export function replaceBackgroundKey(p: Project, o: { start: number; end: number; backdrop: MediaItem; color: string }): { project: Project; backdropId: string; cutId: string } | null {
  const sp = speakerLayer(p, o.start, o.end);
  if (!sp) return null;
  const span = r3(sp.end - sp.start);
  const clip = mainClipAt(p, sp.start)!;
  const base = fitLayer(newMediaLayer(o.backdrop, sp.start, 'full', frameAspect(p.ratio), span), o.backdrop, p.ratio, 'fill');
  const back: MediaLayer = {
    ...base, mask: undefined, transIn: undefined, start: sp.start, end: sp.end, volume: 0, muted: true,
    in: 0, out: o.backdrop.kind === 'video' ? r3(Math.min(span, o.backdrop.duration || span)) : span,
    loop: o.backdrop.kind === 'video' && (o.backdrop.duration || 0) < span ? true : base.loop,
  };
  const person: MediaLayer = { ...sp, front: true, transform: mainVideoBox(p, clip.mediaId), mask: undefined, chroma: { ...DEFAULT_CHROMA, ...keySettingsFor(o.color) } };
  let q: Project = { ...p, media: [...p.media.filter((x) => x.id !== o.backdrop.id), o.backdrop] };
  q = addLayer(q, back, 'overlay');
  q = addLayer(q, person, 'overlay');
  return { project: q, backdropId: back.id, cutId: person.id };
}

/** Give the layers `ids` the entrance animation `anim` ('none' removes it). Used when a layout is applied. */
export function withEntrance(p: Project, ids: string[], anim: Transition['type'] | 'none', duration = 0.35): Project {
  const t: Transition | undefined = anim === 'none' ? undefined : { type: anim, duration };
  return { ...p, layers: layersOf(p).map((l) => (ids.includes(l.id) && l.kind !== 'sfx' ? { ...l, transIn: t } : l)) };
}

/** Centres of the two panels of a side-by-side or split layout (left / top panel first), or null for other layouts. */
export function panelCentres(l: MediaLayer): { x: number; y: number }[] | null {
  const t = l.transform;
  if (l.layout === 'side') return [{ x: (1 - t.w) / 2, y: 0.82 }, { x: 1 - t.w / 2, y: 0.82 }];
  const top = l.layout && SPLIT_TOP.includes(l.layout) ? t.h : l.layout && SPLIT_BOTTOM.includes(l.layout) ? 1 - t.h : null;
  return top == null ? null : [{ x: 0.5, y: top - 0.06 }, { x: 0.5, y: 0.82 }];
}

/** Text of the two panel labels of a layout clip ('' = no label). */
export const panelLabels = (p: Project, layerId: string): string[] =>
  [0, 1].map((i) => (layersOf(p).find((x) => x.kind === 'text' && x.data.panelOf === `${layerId}:${i}`) as TextLayer | undefined)?.data.word ?? '');

/** Add, rename or (empty text) remove the label on one panel; it lasts as long as the layout clip. */
export function setPanelLabel(p: Project, layerId: string, i: number, word: string): Project {
  const l = layersOf(p).find((x) => x.id === layerId);
  const at = l?.kind === 'media' ? panelCentres(l)?.[i] : undefined;
  if (!l || !at) return p;
  const key = `${layerId}:${i}`;
  const old = layersOf(p).find((x) => x.kind === 'text' && x.data.panelOf === key) as TextLayer | undefined;
  if (old) {
    return word.trim() ? updateLayer(p, old.id, (x) => ({ ...(x as TextLayer), data: { ...(x as TextLayer).data, word } })) : pruneTracks(removeLayer(p, old.id));
  }
  if (!word.trim()) return p;
  const made = newTextLayer('keyword', l.start, { word, box: '#111114', text: '#ffffff', panelOf: key });
  const q = addLayer(p, { ...made, end: l.end }, 'text');
  // addLayer moves text out of the way of other text; a panel label belongs in its panel.
  return updateLayer(q, made.id, (x) => ({ ...(x as TextLayer), transform: { ...(x as TextLayer).transform, x: r3(at.x), y: r3(at.y), scale: 0.6 } }));
}

/** The layer with a motion around its current box ('none' removes it). */
export function setLayoutMotion<L extends VisualLayer>(l: L, motion: MotionPreset | 'none'): L {
  const still = l.motionBase ? removeMotion(l) : l;
  return motion === 'none' ? still : applyMotion(still, motion);
}

export const withMotion = (p: Project, ids: string[], motion: MotionPreset | 'none'): Project =>
  ids.reduce((q, id) => updateLayer(q, id, (l) => (l.kind === 'media' ? setLayoutMotion(l, motion) : l)), p);

/** Change a layout clip's box (size, corner) and keep its motion going around the new place. */
export function moveLayout(l: MediaLayer, fn: (l: MediaLayer) => MediaLayer): MediaLayer {
  const motion = l.motionBase?.preset;
  return motion ? applyMotion(fn(removeMotion(l)), motion) : fn(l);
}

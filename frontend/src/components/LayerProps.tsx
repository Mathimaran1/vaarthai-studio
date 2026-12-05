// Properties for storytelling items: overlay / text / adjustment / sound layers,
// main-track transitions, and the speed + effects of main clips.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  animatedProps, DEFAULT_CHROMA, DEFAULT_SHADOW, EFFECTS, keyframeAt, layerSourceTime, LAYOUTS, MOTION_PRESETS, TRANSITIONS,
  type Chroma, type MaskShape, type Shadow,
  type Animatable, type Blend, type Ease, type Effect, type EffectType, type Layer, type MediaLayer, type Transition, type TransitionType, type VisualLayer,
} from '../../../shared/layers.ts';
import { templateDef } from '../../../shared/textTemplates.ts';
import { deleteSelection } from '../lib/editorActions';
import { applyLayout, applyMotion, fitLayer, setProp, toggleKeyframe } from '../lib/layerOps';
import { ApiError, pollJob, removeBackground, reverseMedia } from '../lib/api';
import { followClips, repack, uid } from '../lib/projectOps';
import { formatTenths } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { MediaItem, Project } from '../types';
import { Icons } from './ui';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);
const fieldCls = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center gap-2 text-xs"><span className="text-muted w-[78px] shrink-0">{label}</span><div className="min-w-0 flex-1 flex items-center gap-1.5">{children}</div></div>
);
const H = ({ children }: { children: ReactNode }) => <h3 className="m-0 mt-1 text-[12px] font-semibold text-ink">{children}</h3>;

/** A slider that is one undo step per drag. */
function Slider({ value, min, max, step, onChange, label, fmt }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; fmt?: (v: number) => string }) {
  return (
    <>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} className="flex-1 min-w-0"
        onPointerDown={beginGesture} onPointerUp={endGesture} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="tabular-nums w-11 text-right text-muted">{fmt ? fmt(value) : value}</span>
    </>
  );
}

const updateLayer = (id: string, fn: (l: Layer) => Layer) => update((p) => ({ ...p, layers: (p.layers ?? []).map((l) => (l.id === id ? fn(l) : l)) }));

// ---------------------------------------------------------------------------

export function LayerProps({ id }: { id: string }) {
  const layer = useProjectStore((s) => s.project?.layers?.find((l) => l.id === id));
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  if (!layer) return null;
  const title = layer.kind === 'text' ? templateDef(layer.template).label : layer.kind === 'media' ? 'Overlay' : layer.kind === 'adjust' ? 'Adjustment layer' : 'Sound effect';

  return (
    <aside aria-label="Properties" className="h-full bg-panel flex flex-col min-w-0 text-[13px]">
      <div className="panel-head border-b border-line">{title}</div>
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5 [&>*]:shrink-0">
        {layer.kind === 'media' && <p className="m-0 text-muted break-all text-xs">{project.media.find((m) => m.id === layer.mediaId)?.name ?? 'Missing file'}</p>}
        <Row label="Time"><span className="tabular-nums text-muted">{formatTenths(layer.start)} → {formatTenths(layer.end)} ({formatTenths(layer.end - layer.start)})</span></Row>
        {layer.kind === 'text' && <TemplateFields layer={layer} />}
        {layer.kind === 'sfx' ? (
          <Row label="Volume"><Slider label="Volume" value={layer.volume} min={0} max={1.5} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateLayer(id, (l) => ({ ...l, volume: v }))} /></Row>
        ) : (
          <>
            {layer.kind === 'media' && <MediaFields layer={layer} />}
            {layer.kind !== 'adjust' && <TransformFields layer={layer} time={time} />}
            <EffectsFields effects={layer.effects ?? []} onChange={(effects) => updateLayer(id, (l) => ({ ...(l as VisualLayer), effects }))} />
            <H>Transitions</H>
            <TransitionPick label="In" value={layer.transIn} onChange={(t) => updateLayer(id, (l) => ({ ...(l as VisualLayer), transIn: t }))} />
            <TransitionPick label="Out" value={layer.transOut} onChange={(t) => updateLayer(id, (l) => ({ ...(l as VisualLayer), transOut: t }))} />
          </>
        )}
        <button type="button" className="btn-icon h-8 mt-2 text-xs font-normal text-[#ffb4b4] hover:bg-[#2a1a1d]" onClick={deleteSelection}>
          <Icons.Trash size={14} />Delete
        </button>
      </div>
    </aside>
  );
}

// ---- Text template fields -----------------------------------------------------

const FIELD_LABELS: Record<string, string> = {
  l1: 'Line 1', l2: 'Line 2 (big)', l3: 'Line 3', number: 'Number', label: 'Label', word: 'Word', box: 'Box colour', text: 'Text colour',
  handle: 'Handle', subtitle: 'Subtitle', logo: 'Logo', cta: 'Button', bg: 'Background', button: 'Button colour', masthead: 'Masthead',
  title: 'Title', body: 'Body', highlight: 'Highlight', image: 'Image',
};

function TemplateFields({ layer }: { layer: Extract<Layer, { kind: 'text' }> }) {
  const media = useProjectStore((s) => s.project?.media ?? []);
  const brand = useSettings((s) => s.brand);
  const keys = Object.keys(templateDef(layer.template).defaults);
  const timer = useRef(0);
  const set = (k: string, v: string) => {
    // Typing = one undo step per pause.
    if (!timer.current) beginGesture();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { endGesture(); timer.current = 0; }, 600);
    updateLayer(layer.id, (l) => ({ ...(l as typeof layer), data: { ...(l as typeof layer).data, [k]: v } }));
  };
  useEffect(() => () => { if (timer.current) { window.clearTimeout(timer.current); endGesture(); } }, []);
  const images = media.filter((m) => m.kind === 'image');
  return (
    <>
      <H>Text</H>
      {keys.map((k) => {
        const v = layer.data[k] ?? '';
        if (k === 'logo' || k === 'image') {
          return (
            <Row key={k} label={FIELD_LABELS[k] ?? k}>
              <select className={fieldCls} value={v} onChange={(e) => updateLayer(layer.id, (l) => ({ ...(l as typeof layer), data: { ...(l as typeof layer).data, [k]: e.target.value } }))}>
                <option value="">{k === 'logo' ? 'Letter (no logo)' : 'No image'}</option>
                {k === 'logo' && brand.logo && <option value={brand.logo}>My brand logo</option>}
                {images.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Row>
          );
        }
        if (/^#[0-9a-f]{6}$/i.test(templateDef(layer.template).defaults[k] ?? '')) {
          return <Row key={k} label={FIELD_LABELS[k] ?? k}><input type="color" value={v || '#000000'} onChange={(e) => set(k, e.target.value)} className="w-10 h-7 rounded bg-transparent" /></Row>;
        }
        const long = k === 'body' || k === 'title';
        return (
          <label key={k} className="flex flex-col gap-1 text-xs text-muted">{FIELD_LABELS[k] ?? k}
            {long ? <textarea rows={k === 'body' ? 4 : 2} value={v} onChange={(e) => set(k, e.target.value)} className="rounded-md bg-field p-2 text-[13px] text-ink resize-y" />
              : <input value={v} onChange={(e) => set(k, e.target.value)} className={`${fieldCls} text-ink`} />}
          </label>
        );
      })}
      {(layer.template === 'lowerthird' || layer.template === 'endcard') && (
        <button type="button" className="btn-soft h-7 text-xs" title="Settings → My brand"
          onClick={() => updateLayer(layer.id, (l) => ({ ...(l as typeof layer), data: { ...(l as typeof layer).data, handle: brand.handle, ...(layer.template === 'lowerthird' ? { subtitle: brand.subtitle, logo: brand.logo } : { cta: brand.cta }) } }))}>
          Use My brand
        </button>
      )}
    </>
  );
}

// ---- Overlay media fields --------------------------------------------------------

function MediaFields({ layer }: { layer: MediaLayer }) {
  const m = useProjectStore((s) => s.project?.media.find((x) => x.id === layer.mediaId));
  const time = useEditor((s) => s.time);
  const pickKey = useEditor((s) => s.pickKey);
  const cropMode = useEditor((s) => s.cropMode);
  const edSet = useEditor((s) => s.set);
  const mask = layer.mask;
  const edge = mask?.edge;
  const setL = (fn: (l: MediaLayer) => MediaLayer) => updateLayer(layer.id, (l) => fn(l as MediaLayer));
  const setMask = (patch: Partial<NonNullable<MediaLayer['mask']>>) => setL((l) => ({ ...l, mask: { shape: 'rect', ...l.mask, ...patch } }));
  const shadow: Shadow | null = !mask?.shadow ? null : mask.shadow === true ? DEFAULT_SHADOW : mask.shadow;
  const chroma = layer.chroma;
  const setChroma = (patch: Partial<Chroma>) => setL((l) => ({ ...l, chroma: { ...DEFAULT_CHROMA, ...l.chroma, ...patch } }));
  const shapeValue = edge ? 'wave' : mask?.shape ?? 'rect';
  const inside = time > layer.start && time < layer.end;

  return (
    <>
      <div className="flex gap-1">
        <button type="button" aria-pressed={!!layer.flipX} onClick={() => setL((l) => ({ ...l, flipX: !l.flipX }))}
          className={`flex-1 h-8 rounded-md text-xs ${layer.flipX ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>⇋ Flip H</button>
        <button type="button" aria-pressed={!!layer.flipY} onClick={() => setL((l) => ({ ...l, flipY: !l.flipY }))}
          className={`flex-1 h-8 rounded-md text-xs ${layer.flipY ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>⇵ Flip V</button>
        <button type="button" aria-pressed={cropMode === layer.id} onClick={() => edSet({ cropMode: cropMode === layer.id ? null : layer.id, pickKey: null })}
          title="Drag the yellow handles on the video. Enter or Esc to finish."
          className={`flex-1 h-8 rounded-md text-xs ${cropMode === layer.id ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>✂ Crop</button>
      </div>

      <H>Mask</H>
      <Row label="Shape">
        <select aria-label="Mask shape" className={fieldCls} value={shapeValue} onChange={(e) => {
          const v = e.target.value;
          if (v === 'wave') setMask({ shape: 'rect', edge: edge ?? { side: 'bottom', type: 'wave', color: '#e3191b', thickness: 8, amplitude: 14, wavelength: 180 } });
          else setMask({ shape: v as MaskShape, edge: undefined, radius: v === 'round' ? mask?.radius ?? 24 : mask?.radius });
        }}>
          <option value="rect">None</option><option value="circle">Circle</option><option value="round">Rounded rectangle</option>
          <option value="heart">Heart</option><option value="star">Star</option><option value="wave">Wave edge</option>
        </select>
      </Row>
      {shapeValue === 'round' && <Row label="Radius"><Slider label="Corner radius" value={mask?.radius ?? 24} min={4} max={120} step={1} onChange={(v) => setMask({ radius: v })} /></Row>}
      {edge && (
        <>
          <Row label="Edge">
            <select aria-label="Edge type" className={fieldCls} value={edge.type} onChange={(e) => setMask({ edge: { ...edge, type: e.target.value as never } })}>
              <option value="straight">Straight</option><option value="wave">Wave</option><option value="torn">Torn paper</option>
            </select>
            <select aria-label="Edge side" className={fieldCls} value={edge.side} onChange={(e) => setMask({ edge: { ...edge, side: e.target.value as never } })}>
              <option value="bottom">Bottom</option><option value="top">Top</option>
            </select>
            <input type="color" aria-label="Divider colour" value={edge.color} onChange={(e) => setMask({ edge: { ...edge, color: e.target.value } })} className="w-9 h-7 rounded bg-transparent shrink-0" />
          </Row>
          <Row label="Thickness"><Slider label="Divider thickness" value={edge.thickness} min={0} max={14} step={1} onChange={(v) => setMask({ edge: { ...edge, thickness: v } })} /></Row>
          {edge.type !== 'straight' && (
            <>
              <Row label="Amplitude"><Slider label="Wave amplitude" value={edge.amplitude} min={4} max={40} step={1} onChange={(v) => setMask({ edge: { ...edge, amplitude: v } })} /></Row>
              <Row label="Wavelength"><Slider label="Wavelength" value={edge.wavelength} min={60} max={400} step={10} onChange={(v) => setMask({ edge: { ...edge, wavelength: v } })} /></Row>
            </>
          )}
        </>
      )}
      <Row label="Feather"><Slider label="Mask feather" value={mask?.feather ?? 0} min={0} max={50} step={1} fmt={(v) => `${v}px`} onChange={(v) => setMask({ feather: v })} /></Row>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!mask?.invert} onChange={(e) => setMask({ invert: e.target.checked })} />Invert mask</label>

      <H>Border and shadow</H>
      <Row label="Border">
        <Slider label="Border width" value={mask?.border?.width ?? 0} min={0} max={24} step={1} fmt={(v) => `${v}px`} onChange={(v) => setMask({ border: { color: mask?.border?.color ?? '#ffffff', width: v } })} />
        <input type="color" aria-label="Border colour" value={mask?.border?.color ?? '#ffffff'} onChange={(e) => setMask({ border: { width: mask?.border?.width || 6, color: e.target.value } })} className="w-9 h-7 rounded bg-transparent shrink-0" />
      </Row>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!shadow} onChange={(e) => setMask({ shadow: e.target.checked ? { ...DEFAULT_SHADOW } : false })} />Drop shadow</label>
      {shadow && (
        <>
          <Row label="Blur"><Slider label="Shadow blur" value={shadow.blur} min={0} max={100} step={1} onChange={(v) => setMask({ shadow: { ...shadow, blur: v } })} /></Row>
          <Row label="Offset X"><Slider label="Shadow offset X" value={shadow.dx} min={-60} max={60} step={1} onChange={(v) => setMask({ shadow: { ...shadow, dx: v } })} /></Row>
          <Row label="Offset Y"><Slider label="Shadow offset Y" value={shadow.dy} min={-60} max={60} step={1} onChange={(v) => setMask({ shadow: { ...shadow, dy: v } })} /></Row>
          <Row label="Colour">
            <input type="color" aria-label="Shadow colour" value={rgbHex(shadow.color)} onChange={(e) => setMask({ shadow: { ...shadow, color: withAlpha(e.target.value, shadowAlpha(shadow.color)) } })} className="w-9 h-7 rounded bg-transparent shrink-0" />
            <Slider label="Shadow opacity" value={shadowAlpha(shadow.color)} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setMask({ shadow: { ...shadow, color: withAlpha(rgbHex(shadow.color), v) } })} />
          </Row>
        </>
      )}

      <H>Chroma key</H>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!chroma?.on} onChange={(e) => setChroma({ on: e.target.checked })} />Remove a green / blue screen</label>
      {chroma?.on && (
        <>
          <Row label="Key colour">
            <input type="color" aria-label="Key colour" value={chroma.color} onChange={(e) => setChroma({ color: e.target.value })} className="w-9 h-7 rounded bg-transparent shrink-0" />
            <button type="button" aria-pressed={pickKey === layer.id} disabled={!inside} onClick={() => edSet({ pickKey: pickKey === layer.id ? null : layer.id, cropMode: null })}
              title={inside ? 'Click the screen colour on the video' : 'Move the playhead onto this overlay first'}
              className={`h-7 px-2 rounded-md text-xs disabled:opacity-40 ${pickKey === layer.id ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>Pick on video</button>
          </Row>
          <Row label="Strength"><Slider label="Key strength" value={chroma.strength} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setChroma({ strength: v })} /></Row>
          <Row label="Edge softness"><Slider label="Edge softness" value={chroma.softness} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setChroma({ softness: v })} /></Row>
          <Row label="Spill removal"><Slider label="Spill removal" value={chroma.spill} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setChroma({ spill: v })} /></Row>
        </>
      )}

      {m?.kind === 'image' && <RemoveBackground layer={layer} />}

      <H>Layout</H>
      <select aria-label="Layout" className={fieldCls} value="" onChange={(e) => e.target.value && setL((l) => applyLayout(l, e.target.value as never, edge?.type ?? 'straight', edge?.color ?? '#e3191b'))}>
        <option value="">Apply a layout…</option>
        {LAYOUTS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      <H>Motion</H>
      <div className="grid grid-cols-3 gap-1">
        {MOTION_PRESETS.map((p) => (
          <button key={p.id} type="button" className="h-8 rounded-md bg-raised hover:bg-hover text-[11px]" onClick={() => setL((l) => applyMotion(l, p.id))}>{p.label}</button>
        ))}
      </div>
      {m?.kind === 'video' && <VideoFields layer={layer} duration={m.duration} hasAudio={!!m.hasAudio} />}
    </>
  );
}

const rgbHex = (c: string) => {
  const mm = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return mm ? `#${[mm[1], mm[2], mm[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : c.slice(0, 7);
};
const shadowAlpha = (c: string) => {
  const mm = c.match(/rgba\([^)]*,\s*([\d.]+)\)/);
  return mm ? Number(mm[1]) : 1;
};
const withAlpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(2)})`;
};

/** Photos: cut out the subject with rembg on this computer; keeps the original for "Restore". */
function RemoveBackground({ layer }: { layer: MediaLayer }) {
  const [busy, setBusy] = useState<{ p: number; step: string } | null>(null);
  const toast = useEditor((s) => s.toast);
  const run = async () => {
    setBusy({ p: 0, step: 'Starting' });
    try {
      const { jobId } = await removeBackground(layer.mediaId);
      const j = await pollJob<MediaItem>(jobId, (x) => setBusy({ p: x.progress, step: x.step }), undefined, 700);
      if (j.status === 'done' && j.result) {
        const media = j.result;
        update((p) => ({
          ...p, media: [...p.media.filter((x) => x.id !== media.id), media],
          layers: (p.layers ?? []).map((l) => (l.id === layer.id && l.kind === 'media' ? { ...l, mediaId: media.id, originalMediaId: l.originalMediaId ?? l.mediaId } : l)),
        }));
        toast({ kind: 'success', text: 'Background removed. Undo (Ctrl+Z) or "Restore original" brings it back.' });
      } else if (j.error) toast({ kind: 'error', text: j.error.message });
    } catch (e) {
      toast({ kind: 'error', text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <H>Background</H>
      {busy ? (
        <div role="status" className="flex flex-col gap-1 text-xs">
          <span className="text-muted">{busy.step}… {Math.round(busy.p * 100)}%</span>
          <div className="h-1.5 rounded bg-raised overflow-hidden"><div className="h-full bg-mint" style={{ width: `${Math.round(busy.p * 100)}%` }} /></div>
        </div>
      ) : (
        <div className="flex gap-1">
          <button type="button" className="btn-soft h-8 flex-1 text-xs" onClick={() => void run()}><Icons.Wand size={13} />Remove background</button>
          {layer.originalMediaId && (
            <button type="button" className="btn-soft h-8 text-xs" onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), mediaId: layer.originalMediaId!, originalMediaId: undefined }))}>Restore original</button>
          )}
        </div>
      )}
      <p className="m-0 -mt-1 text-faint text-[11px]">Runs on this computer. The first time downloads the model (about 170 MB).</p>
    </>
  );
}

/** Video overlays: speed, sound, freeze frame, reverse, loop. */
function VideoFields({ layer, duration, hasAudio }: { layer: MediaLayer; duration: number; hasAudio: boolean }) {
  const time = useEditor((s) => s.time);
  const toast = useEditor((s) => s.toast);
  const [busy, setBusy] = useState<string | null>(null);
  const inside = time > layer.start + 0.05 && time < layer.end - 0.05;

  const freeze = () => {
    // Split at the playhead and insert a 2 s still of that frame; later items on the track move right.
    const FREEZE = 2;
    const t = Math.round(time * 1000) / 1000;
    const src = layerSourceTime(layer, t);
    update((p) => {
      const layers = (p.layers ?? []).map((l) => (l.trackId === layer.trackId && l.id !== layer.id && l.start >= layer.end - 1e-3 ? { ...l, start: l.start + FREEZE, end: l.end + FREEZE } : l));
      const first: MediaLayer = { ...layer, end: t, transOut: undefined, keyframes: undefined };
      const still: MediaLayer = { ...layer, id: uid('lay'), start: t, end: t + FREEZE, freeze: src, transIn: undefined, transOut: undefined, keyframes: undefined };
      const rest: MediaLayer = { ...layer, id: uid('lay'), start: t + FREEZE, end: layer.end + FREEZE, in: layer.loop ? layer.in : src, transIn: undefined, keyframes: undefined };
      return { ...p, layers: [...layers.filter((l) => l.id !== layer.id), first, still, rest] };
    });
    toast({ kind: 'success', text: 'Added a 2 s freeze frame at the playhead.' });
  };

  const reverse = async () => {
    if (layer.reverseOf) {
      // Back to the original: map the source range back.
      const d = duration;
      updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), mediaId: layer.reverseOf!, reverseOf: undefined, in: Math.max(0, d - layer.out), out: Math.min(d, d - layer.in) }));
      return;
    }
    setBusy('Reversing');
    try {
      const { jobId } = await reverseMedia(layer.mediaId);
      const j = await pollJob<MediaItem>(jobId, (x) => setBusy(`${x.step || 'Reversing'} ${Math.round(x.progress * 100)}%`), undefined, 700);
      if (j.status === 'done' && j.result) {
        const media = j.result;
        update((p) => ({
          ...p, media: [...p.media.filter((x) => x.id !== media.id), media],
          layers: (p.layers ?? []).map((l) => (l.id === layer.id && l.kind === 'media'
            ? { ...l, mediaId: media.id, reverseOf: l.mediaId, in: Math.max(0, duration - l.out), out: Math.min(duration, duration - l.in) } : l)),
        }));
      } else if (j.error) toast({ kind: 'error', text: j.error.message });
    } catch (e) {
      toast({ kind: 'error', text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <H>Video</H>
      <Row label="Speed">
        <Slider label="Speed" value={layer.speed} min={0.25} max={4} step={0.05} fmt={(v) => `${v.toFixed(2)}×`}
          onChange={(v) => updateLayer(layer.id, (l) => {
            const x = l as MediaLayer;
            if (x.loop || x.freeze != null) return { ...x, speed: v };
            // Keep the same source span: the length on the timeline changes with speed.
            const span = x.out - x.in;
            const maxEnd = x.start + (duration - x.in) / v;
            return { ...x, speed: v, end: Math.round(Math.min(maxEnd, x.start + span / v) * 1000) / 1000 };
          })} />
      </Row>
      <p className="m-0 -mt-1 text-faint text-[11px]">Below 1× = slow motion. Pitch is kept.</p>
      {hasAudio && (
        <Row label="Sound">
          <button type="button" aria-pressed={!layer.muted} aria-label={layer.muted ? 'Unmute overlay' : 'Mute overlay'} onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), muted: !(l as MediaLayer).muted }))}
            className={`w-8 h-7 shrink-0 rounded-md flex items-center justify-center ${layer.muted ? 'bg-raised text-faint' : 'bg-sel text-mint'}`}>
            {layer.muted ? <Icons.Mute size={14} /> : <Icons.Volume size={14} />}
          </button>
          <Slider label="Overlay volume" value={layer.volume} min={0} max={1.5} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), volume: v, muted: v > 0 ? false : (l as MediaLayer).muted }))} />
        </Row>
      )}
      <div className="grid grid-cols-3 gap-1">
        <button type="button" disabled={!inside || layer.freeze != null} onClick={freeze} title={inside ? 'Insert a 2 s still at the playhead' : 'Move the playhead onto this overlay'}
          className="h-8 rounded-md bg-raised hover:bg-hover text-[11px] disabled:opacity-40">❚❚ Freeze frame</button>
        <button type="button" disabled={!!busy || layer.freeze != null} aria-pressed={!!layer.reverseOf} onClick={() => void reverse()}
          className={`h-8 rounded-md text-[11px] disabled:opacity-40 ${layer.reverseOf ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>{busy ?? '⟲ Reverse'}</button>
        <button type="button" aria-pressed={!!layer.loop} disabled={layer.freeze != null}
          onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), loop: !(l as MediaLayer).loop || undefined, ...(!(l as MediaLayer).loop ? { in: 0, out: duration } : {}) }))}
          className={`h-8 rounded-md text-[11px] disabled:opacity-40 ${layer.loop ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>↻ Loop</button>
      </div>
      {layer.freeze != null && (
        <button type="button" className="btn-soft h-7 text-xs" onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), freeze: undefined }))}>Unfreeze (play this part)</button>
      )}
    </>
  );
}

// ---- Transform with keyframe diamonds ------------------------------------------------

const PROPS: { key: Animatable; label: string; min: number; max: number; step: number; fmt?: (v: number) => string; media?: boolean }[] = [
  { key: 'x', label: 'Position X', min: -0.5, max: 1.5, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'y', label: 'Position Y', min: -0.5, max: 1.5, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'w', label: 'Width', min: 0.05, max: 1.5, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'h', label: 'Height', min: 0.05, max: 1.5, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'scale', label: 'Scale', min: 0.2, max: 4, step: 0.01, fmt: (v) => `${v.toFixed(2)}×` },
  { key: 'rotation', label: 'Rotation', min: -180, max: 180, step: 1, fmt: (v) => `${Math.round(v)}°` },
  { key: 'panX', label: 'Pan X', min: -1, max: 1, step: 0.01, media: true },
  { key: 'panY', label: 'Pan Y', min: -1, max: 1, step: 0.01, media: true },
  { key: 'cropL', label: 'Crop left', min: 0, max: 0.9, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'cropR', label: 'Crop right', min: 0, max: 0.9, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'cropT', label: 'Crop top', min: 0, max: 0.9, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'cropB', label: 'Crop bottom', min: 0, max: 0.9, step: 0.005, fmt: (v) => `${Math.round(v * 100)}%`, media: true },
  { key: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'blur', label: 'Blur', min: 0, max: 40, step: 0.5 },
];

function TransformFields({ layer, time }: { layer: VisualLayer; time: number }) {
  const a = animatedProps(layer, time);
  const inside = time >= layer.start && time <= layer.end;
  const seek = useEditor((s) => s.seek);
  const kfTimes = [...new Set(Object.values(layer.keyframes ?? {}).flatMap((k) => (k ?? []).map((x) => x.t)))].sort((x, y) => x - y);
  const firstEase: Ease = Object.values(layer.keyframes ?? {}).flat()[0]?.ease ?? 'easeInOut';
  return (
    <>
      <H>Transform</H>
      {layer.kind === 'media' && (
        <Row label="Size">
          {(['fit', 'fill', 'original'] as const).map((mode) => (
            <button key={mode} type="button" className="btn-soft h-7 px-2 text-xs capitalize flex-1"
              onClick={() => { const pr = useProjectStore.getState().project!; updateLayer(layer.id, (l) => fitLayer(l as MediaLayer, pr.media.find((x) => x.id === (l as MediaLayer).mediaId), pr.ratio, mode)); }}>{mode}</button>
          ))}
        </Row>
      )}
      {!inside && <p className="m-0 text-faint text-[11px]">Move the playhead inside this layer to set keyframes.</p>}
      {PROPS.filter((p) => !p.media || layer.kind === 'media').map((p) => {
        const kfs = layer.keyframes?.[p.key];
        const onKf = !!keyframeAt(kfs, time - layer.start);
        const v = a[p.key];
        return (
          <Row key={p.key} label={p.label}>
            <Slider label={p.label} value={v} min={p.min} max={p.max} step={p.step} fmt={p.fmt}
              onChange={(nv) => updateLayer(layer.id, (l) => setProp(l as VisualLayer, p.key, nv, time))} />
            <button type="button" disabled={!inside} aria-pressed={onKf}
              aria-label={`${onKf ? 'Remove' : 'Add'} ${p.label} keyframe at the playhead`}
              title={kfs?.length ? (onKf ? 'Remove keyframe here' : 'Add keyframe here') : 'Add keyframe (animate this)'}
              onClick={() => updateLayer(layer.id, (l) => toggleKeyframe(l as VisualLayer, p.key, v, time, firstEase))}
              className={`w-6 h-6 shrink-0 flex items-center justify-center rounded disabled:opacity-30 ${onKf ? 'text-[#ffd34d]' : kfs?.length ? 'text-[#c9a43a]' : 'text-faint hover:text-ink'}`}>
              <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 0.8 11.2 6 6 11.2 0.8 6z" fill={onKf ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" /></svg>
            </button>
          </Row>
        );
      })}
      {kfTimes.length > 0 && (
        <>
          <Row label="Easing">
            <select className={fieldCls} value={firstEase} onChange={(e) => updateLayer(layer.id, (l) => {
              const x = l as VisualLayer;
              const ease = e.target.value as Ease;
              return { ...x, keyframes: Object.fromEntries(Object.entries(x.keyframes ?? {}).map(([k, list]) => [k, (list ?? []).map((kf) => ({ ...kf, ease }))])) };
            })}>
              <option value="linear">Linear</option><option value="easeInOut">Ease in-out</option><option value="spring">Spring</option>
            </select>
          </Row>
          <div className="flex flex-wrap gap-1 items-center text-[11px] text-muted">
            Keyframes:
            {kfTimes.map((t) => (
              <button key={t} type="button" onClick={() => seek(layer.start + t)} className="h-6 px-1.5 rounded bg-raised hover:bg-hover tabular-nums flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-[#ffd34d] rotate-45 inline-block" />{formatTenths(layer.start + t)}
              </button>
            ))}
            <button type="button" className="h-6 px-1.5 rounded text-[#ffb4b4] hover:bg-[#2a1a1d]" onClick={() => updateLayer(layer.id, (l) => ({ ...(l as VisualLayer), keyframes: undefined }))}>Clear all</button>
          </div>
        </>
      )}
      <Row label="Blend">
        <select className={fieldCls} value={layer.blend} onChange={(e) => updateLayer(layer.id, (l) => ({ ...(l as VisualLayer), blend: e.target.value as Blend }))}>
          {['normal', 'screen', 'multiply', 'overlay', 'lighten', 'darken'].map((b) => <option key={b} value={b}>{b[0].toUpperCase() + b.slice(1)}</option>)}
        </select>
      </Row>
    </>
  );
}

// ---- Effects + transitions -----------------------------------------------------------

export function EffectsFields({ effects, onChange }: { effects: Effect[]; onChange: (e: Effect[]) => void }) {
  const free = EFFECTS.filter((e) => !effects.some((x) => x.type === e.type));
  return (
    <>
      <H>Effects</H>
      {effects.map((fx) => (
        <Row key={fx.type} label={EFFECTS.find((e) => e.type === fx.type)?.label ?? fx.type}>
          <Slider label={`${fx.type} amount`} value={fx.amount} min={0} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onChange(effects.map((x) => (x.type === fx.type ? { ...x, amount: v } : x)))} />
          {fx.color !== undefined && <input type="color" aria-label="Effect colour" value={fx.color} onChange={(e) => onChange(effects.map((x) => (x.type === fx.type ? { ...x, color: e.target.value } : x)))} className="w-7 h-6 rounded bg-transparent shrink-0" />}
          <button type="button" aria-label={`Remove ${fx.type}`} className="w-6 h-6 shrink-0 text-faint hover:text-[#ffb4b4]" onClick={() => onChange(effects.filter((x) => x.type !== fx.type))}><Icons.Close size={12} /></button>
        </Row>
      ))}
      {free.length > 0 && (
        <select aria-label="Add effect" className={fieldCls} value="" onChange={(e) => {
          const def = EFFECTS.find((x) => x.type === e.target.value);
          if (def) onChange([...effects, { type: def.type as EffectType, amount: 0.6, ...(def.color ? { color: def.color } : {}) }]);
        }}>
          <option value="">+ Add effect…</option>
          {free.map((e) => <option key={e.type} value={e.type}>{e.label}</option>)}
        </select>
      )}
    </>
  );
}

function TransitionPick({ label, value, onChange }: { label: string; value?: Transition; onChange: (t?: Transition) => void }) {
  return (
    <Row label={label}>
      <select className={fieldCls} value={value?.type ?? ''} onChange={(e) => onChange(e.target.value ? { type: e.target.value as TransitionType, duration: value?.duration ?? 0.3 } : undefined)}>
        <option value="">None</option>
        {TRANSITIONS.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
      </select>
      {value && (
        <input type="number" aria-label={`${label} duration (ms)`} min={100} max={2000} step={50} value={Math.round(value.duration * 1000)}
          onChange={(e) => onChange({ ...value, duration: Math.min(2, Math.max(0.1, Number(e.target.value) / 1000)) })} className="h-8 w-16 rounded-md bg-field px-1 text-[12px] tabular-nums shrink-0" />
      )}
    </Row>
  );
}

// ---------------------------------------------------------------------------
// Main-track transition + clip extras
// ---------------------------------------------------------------------------

export function TransitionProps({ clipId }: { clipId: string }) {
  const clip = useProjectStore((s) => s.project?.videoTrack.find((c) => c.id === clipId));
  if (!clip?.transitionIn) return null;
  const set = (t?: Transition) => update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === clipId ? { ...c, transitionIn: t } : c)) }));
  return (
    <aside aria-label="Properties" className="h-full bg-panel flex flex-col min-w-0 text-[13px]">
      <div className="panel-head border-b border-line">Transition</div>
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
        <TransitionPick label="Type" value={clip.transitionIn} onChange={set} />
        <p className="m-0 text-faint text-[11px] leading-snug">Duration is in milliseconds (default 300). You can also drag the right edge of the transition on the timeline.</p>
        <button type="button" className="btn-icon h-8 text-xs font-normal text-[#ffb4b4] hover:bg-[#2a1a1d]" onClick={deleteSelection}><Icons.Trash size={14} />Remove transition</button>
      </div>
    </aside>
  );
}

/** Speed + effects for a main-track video clip (rendered inside ClipProps). */
export function MainClipExtras({ id }: { id: string }) {
  const clip = useProjectStore((s) => s.project?.videoTrack.find((c) => c.id === id));
  const media = useProjectStore((s) => s.project?.media.find((m) => m.id === clip?.mediaId));
  if (!clip) return null;
  const setSpeed = (v: number) => update((p) => {
    const next = repack(p.videoTrack.map((c) => (c.id === id ? { ...c, speed: Math.round(v * 100) / 100 } : c)));
    return { ...p, videoTrack: next, captions: followClips(p.videoTrack, next, p.captions) };
  });
  return (
    <>
      {media?.kind === 'video' && (
        <>
          <H>Speed</H>
          <Row label="Speed"><Slider label="Clip speed" value={clip.speed ?? 1} min={0.25} max={4} step={0.05} fmt={(v) => `${v.toFixed(2)}×`} onChange={setSpeed} /></Row>
          <div className="flex gap-1">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button key={v} type="button" onClick={() => setSpeed(v)} className={`flex-1 h-7 rounded-md text-xs ${(clip.speed ?? 1) === v ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>{v}×</button>
            ))}
          </div>
          <p className="m-0 -mt-1 text-faint text-[11px]">Below 1× = slow motion. Voice pitch is kept. Captions move with the clip.</p>
        </>
      )}
      <EffectsFields effects={clip.effects ?? []} onChange={(effects) => update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === id ? { ...c, effects } : c)) }))} />
    </>
  );
}

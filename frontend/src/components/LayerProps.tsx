// Properties for storytelling items: overlay / text / adjustment / sound layers,
// main-track transitions, and the speed + effects of main clips.

import { useEffect, useRef, useState } from 'react';
import {
  animatedProps, DEFAULT_CHROMA, DEFAULT_SHADOW, EFFECTS, newEffect, keyframeAt, layerSourceTime, LAYOUTS, MOTION_PRESETS, LAYER_TRANSITIONS, transDur,
  type Chroma, type MaskShape, type Shadow,
  type Animatable, type Blend, type Ease, type Effect, type EffectType, type Layer, type MediaLayer, type Transition, type TransitionType, type VisualLayer,
} from '../../../shared/layers.ts';
import { templateDef } from '../../../shared/textTemplates.ts';
import { deleteSelection } from '../lib/editorActions';
import { applyLayout, applyMotion, fitLayer, setProp, toggleKeyframe } from '../lib/layerOps';
import { ApiError, pollJob, removeBackground, reverseMedia } from '../lib/api';
import { followClips, RAMPS, rampClip, repack, straightenClip, uid } from '../lib/projectOps';
import { formatTenths } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { MediaItem, Project } from '../types';
import { DangerButton, FieldRow, Icons, PanelHeader, Section } from './ui';
import NumberField from './NumberField';
import SliderField, { type SliderFieldProps } from './SliderField';
import { frameOf } from '../lib/stackOps';
import { FrameFields } from './MainFrame';
import AppliedFx from './AppliedFx';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);
const fieldCls = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
const Row = FieldRow;

/** Slider + number box, one undo step per drag. Unit defaults to px (radius, blur, offsets…). */
function Slider({ unit = 'px', ...p }: SliderFieldProps) {
  return <SliderField className="flex-1" unit={unit} {...p} />;
}

const updateLayer = (id: string, fn: (l: Layer) => Layer) => update((p) => ({ ...p, layers: (p.layers ?? []).map((l) => (l.id === id ? fn(l) : l)) }));

// ---------------------------------------------------------------------------

export function LayerProps({ id }: { id: string }) {
  const layer = useProjectStore((s) => s.project?.layers?.find((l) => l.id === id));
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  if (!layer) return null;
  const title = layer.kind === 'text' ? templateDef(layer.template).label : layer.kind === 'media' ? 'Overlay' : layer.kind === 'adjust' ? 'Adjustment layer' : 'Sound effect';

  const file = layer.kind === 'media' ? project.media.find((m) => m.id === layer.mediaId)?.name ?? 'Missing file' : undefined;

  return (
    <aside aria-label="Properties" className="h-full bg-panel flex flex-col min-w-0 text-[13px]">
      <PanelHeader title={title} detail={`· ${formatTenths(layer.start)}–${formatTenths(layer.end)}`} />
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 flex flex-col gap-3 [&>*]:shrink-0">
        <Section id="layer.basics" title="Basics" open>
          {file && <Row label="File"><span className="truncate text-ink" title={file}>{file}</span></Row>}
          <Row label="Length"><span className="tabular-nums text-muted">{formatTenths(layer.end - layer.start)}</span></Row>
          {layer.kind === 'text' && <TemplateFields layer={layer} />}
          {layer.kind === 'sfx' && (
            <Row label="Volume"><Slider label="Volume" value={layer.volume} min={0} max={1.5} step={0.05} unit="%" scale={100}
              onChange={(v) => updateLayer(id, (l) => ({ ...l, volume: v }))} /></Row>
          )}
          {layer.kind === 'media' && <MediaQuick layer={layer} />}
          {layer.kind === 'text' && (
            <button type="button" className="btn-soft h-8 text-xs" onClick={() => useEditor.getState().set({ panel: 'behind' })}
              title="Cut the person out so this text looks like it is behind them"><Icons.Behind size={13} />Put behind person…</button>
          )}
          {layer.kind === 'media' && layer.front && (
            <p className="m-0 text-xs text-faint truncate" title="Person cut-out: drawn above text and Premium captions">Person cut-out · <button type="button" className="underline" onClick={() => useEditor.getState().set({ panel: 'behind' })}>Manage in Behind</button></p>
          )}
        </Section>
        {layer.kind !== 'sfx' && <AppliedFx target={{ kind: 'layer', id }} />}
        {layer.kind !== 'sfx' && (
          <>
            {layer.kind !== 'adjust' && <Section id="layer.transform" title="Position & size" help="Move, scale and rotate this item. You can also drag it on the video."><TransformFields layer={layer} time={time} /></Section>}
            {layer.kind === 'media' && <MediaFields layer={layer} />}
            <Section id="layer.effects" title="Effects" help="Effects applied to this item. Add more from the Effects tab."><EffectsFields effects={layer.effects ?? []} onChange={(effects) => updateLayer(id, (l) => ({ ...(l as VisualLayer), effects }))} /></Section>
            <Section id="layer.transitions" title="Transitions">
              <TransitionPick label="In" value={layer.transIn} onChange={(t) => updateLayer(id, (l) => ({ ...(l as VisualLayer), transIn: t }))} />
              <TransitionPick label="Out" value={layer.transOut} onChange={(t) => updateLayer(id, (l) => ({ ...(l as VisualLayer), transOut: t }))} />
            </Section>
          </>
        )}
        <DangerButton onClick={deleteSelection} className="mt-1"><Icons.Trash size={14} />{DELETE_LABEL[layer.kind]}</DangerButton>
      </div>
    </aside>
  );
}

const DELETE_LABEL: Record<Layer['kind'], string> = { media: 'Delete this overlay', text: 'Delete text', adjust: 'Delete adjustment layer', sfx: 'Delete sound effect' };

// ---- Text template fields -----------------------------------------------------

const FIELD_LABELS: Record<string, string> = {
  l1: 'Line 1', l2: 'Line 2 (big)', l3: 'Line 3', number: 'Number', label: 'Label', word: 'Word', box: 'Box colour', text: 'Text colour',
  handle: 'Handle', subtitle: 'Subtitle', logo: 'Logo', cta: 'Button', bg: 'Background', button: 'Button colour', masthead: 'Masthead',
  title: 'Title', body: 'Body', highlight: 'Highlight', image: 'Image',
  name: 'Name', flag: 'Flag or emoji', accent: 'Accent colour', status: 'Status', slide: 'Button text',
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

/** Flip H / Flip V / Crop: the quick overlay tools shown in Basics. */
function MediaQuick({ layer }: { layer: MediaLayer }) {
  const cropMode = useEditor((s) => s.cropMode);
  const edSet = useEditor((s) => s.set);
  const setL = (fn: (l: MediaLayer) => MediaLayer) => updateLayer(layer.id, (l) => fn(l as MediaLayer));
  return (
    <div className="flex gap-1">
      <button type="button" aria-pressed={!!layer.flipX} onClick={() => setL((l) => ({ ...l, flipX: !l.flipX }))}
        className={`flex-1 h-8 rounded-md text-xs ${layer.flipX ? 'bg-sel text-mint' : 'bg-field hover:bg-hover'}`}>⇋ Flip H</button>
      <button type="button" aria-pressed={!!layer.flipY} onClick={() => setL((l) => ({ ...l, flipY: !l.flipY }))}
        className={`flex-1 h-8 rounded-md text-xs ${layer.flipY ? 'bg-sel text-mint' : 'bg-field hover:bg-hover'}`}>⇵ Flip V</button>
      <button type="button" aria-pressed={cropMode === layer.id} onClick={() => edSet({ cropMode: cropMode === layer.id ? null : layer.id, pickKey: null })}
        title="Drag the yellow handles on the video. Enter or Esc to finish."
        className={`flex-1 h-8 rounded-md text-xs ${cropMode === layer.id ? 'bg-sel text-mint' : 'bg-field hover:bg-hover'}`}>✂ Crop</button>
    </div>
  );
}

function MediaFields({ layer }: { layer: MediaLayer }) {
  const m = useProjectStore((s) => s.project?.media.find((x) => x.id === layer.mediaId));
  const time = useEditor((s) => s.time);
  const pickKey = useEditor((s) => s.pickKey);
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
      <Section id="layer.mask" title="Mask" help="Shows only part of this item, in a shape you choose.">
      <Row label="Shape">
        <select aria-label="Mask shape" className={fieldCls} value={shapeValue} onChange={(e) => {
          const v = e.target.value;
          if (v === 'wave') setMask({ shape: 'rect', edge: edge ?? { side: 'bottom', type: 'wave', color: '#e3191b', thickness: 8, amplitude: 14, wavelength: 180, speed: 0.5 } });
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
              {edge.type === 'wave' && <Row label="Move"><Slider label="Wave speed" value={edge.speed ?? 0} min={-2} max={2} step={0.1} onChange={(v) => setMask({ edge: { ...edge, speed: v } })} /></Row>}
            </>
          )}
        </>
      )}
      <Row label="Feather"><Slider label="Mask feather" value={mask?.feather ?? 0} min={0} max={50} step={1} unit="px" onChange={(v) => setMask({ feather: v })} /></Row>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!mask?.invert} onChange={(e) => setMask({ invert: e.target.checked })} />Invert mask</label>
      </Section>

      <Section id="layer.border" title="Border & shadow" help="Adds an outline and a soft shadow around this item.">
      <Row label="Border">
        <Slider label="Border width" value={mask?.border?.width ?? 0} min={0} max={24} step={1} unit="px" onChange={(v) => setMask({ border: { color: mask?.border?.color ?? '#ffffff', width: v } })} />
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
            <Slider label="Shadow opacity" value={shadowAlpha(shadow.color)} min={0} max={1} step={0.05} unit="%" scale={100} onChange={(v) => setMask({ shadow: { ...shadow, color: withAlpha(rgbHex(shadow.color), v) } })} />
          </Row>
        </>
      )}
      </Section>

      <Section id="layer.chroma" title="Chroma key" help="Removes one colour, like a green screen, so what is behind shows through.">
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!chroma?.on} onChange={(e) => setChroma({ on: e.target.checked })} />Remove a green / blue screen</label>
      {chroma?.on && (
        <>
          <Row label="Key colour">
            <input type="color" aria-label="Key colour" value={chroma.color} onChange={(e) => setChroma({ color: e.target.value })} className="w-9 h-7 rounded bg-transparent shrink-0" />
            <button type="button" aria-pressed={pickKey === layer.id} disabled={!inside} onClick={() => edSet({ pickKey: pickKey === layer.id ? null : layer.id, cropMode: null })}
              title={inside ? 'Click the screen colour on the video' : 'Move the playhead onto this overlay first'}
              className={`h-7 px-2 rounded-md text-xs disabled:opacity-40 ${pickKey === layer.id ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>Pick on video</button>
          </Row>
          <Row label="Strength"><Slider label="Key strength" value={chroma.strength} min={0} max={1} step={0.01} unit="%" scale={100} onChange={(v) => setChroma({ strength: v })} /></Row>
          <Row label="Edge softness"><Slider label="Edge softness" value={chroma.softness} min={0} max={1} step={0.01} unit="%" scale={100} onChange={(v) => setChroma({ softness: v })} /></Row>
          <Row label="Spill removal"><Slider label="Spill removal" value={chroma.spill} min={0} max={1} step={0.01} unit="%" scale={100} onChange={(v) => setChroma({ spill: v })} /></Row>
        </>
      )}
      </Section>

      {m?.kind === 'image' && <RemoveBackground layer={layer} />}

      <Section id="layer.layout" title="Layout" help="Snaps this item into a ready-made place on the screen.">
      <select aria-label="Layout" className={fieldCls} value="" onChange={(e) => e.target.value && setL((l) => applyLayout(l, e.target.value as never, edge?.type ?? 'straight', edge?.color ?? '#e3191b'))}>
        <option value="">Apply a layout…</option>
        {LAYOUTS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      </Section>
      <Section id="layer.motion" title="Motion" help="Moves / zooms the item. Remove it under Applied effects if it goes off place.">
      <div className="grid grid-cols-3 gap-1">
        {MOTION_PRESETS.map((p) => (
          <button key={p.id} type="button" aria-pressed={layer.motionBase?.preset === p.id}
            className={`h-8 rounded-md text-[11px] ${layer.motionBase?.preset === p.id ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`} onClick={() => setL((l) => applyMotion(l, p.id))}>{p.label}</button>
        ))}
      </div>
      </Section>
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
    <Section id="layer.rembg" title="Remove background" help="Runs on this computer. The first time downloads the model (about 170 MB).">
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
    </Section>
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
    <Section id="layer.video" title="Video" help="Below 1× = slow motion. Pitch is kept.">
      <Row label="Speed">
        <Slider label="Speed" value={layer.speed} min={0.25} max={4} step={0.05} unit="×"
          onChange={(v) => updateLayer(layer.id, (l) => {
            const x = l as MediaLayer;
            if (x.loop || x.freeze != null) return { ...x, speed: v };
            // Keep the same source span: the length on the timeline changes with speed.
            const span = x.out - x.in;
            const maxEnd = x.start + (duration - x.in) / v;
            return { ...x, speed: v, end: Math.round(Math.min(maxEnd, x.start + span / v) * 1000) / 1000 };
          })} />
      </Row>
      {hasAudio && (
        <Row label="Sound">
          <button type="button" aria-pressed={!layer.muted} aria-label={layer.muted ? 'Unmute overlay' : 'Mute overlay'} onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), muted: !(l as MediaLayer).muted }))}
            className={`w-8 h-7 shrink-0 rounded-md flex items-center justify-center ${layer.muted ? 'bg-raised text-faint' : 'bg-sel text-mint'}`}>
            {layer.muted ? <Icons.Mute size={14} /> : <Icons.Volume size={14} />}
          </button>
          <Slider label="Overlay volume" value={layer.volume} min={0} max={1.5} step={0.05} unit="%" scale={100}
            onChange={(v) => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), volume: v, muted: v > 0 ? false : (l as MediaLayer).muted }))} />
        </Row>
      )}
      <div className="grid grid-cols-3 gap-1">
        <button type="button" disabled={!inside || layer.freeze != null} onClick={freeze} title={inside ? 'Insert a 2 s still at the playhead' : 'Move the playhead onto this overlay'}
          className="h-8 rounded-md bg-field hover:bg-hover text-[11px] disabled:opacity-40">❚❚ Freeze frame</button>
        <button type="button" disabled={!!busy || layer.freeze != null} aria-pressed={!!layer.reverseOf} onClick={() => void reverse()}
          className={`h-8 rounded-md text-[11px] disabled:opacity-40 ${layer.reverseOf ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>{busy ?? '⟲ Reverse'}</button>
        <button type="button" aria-pressed={!!layer.loop} disabled={layer.freeze != null}
          onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), loop: !(l as MediaLayer).loop || undefined, ...(!(l as MediaLayer).loop ? { in: 0, out: duration } : {}) }))}
          className={`h-8 rounded-md text-[11px] disabled:opacity-40 ${layer.loop ? 'bg-sel text-mint' : 'bg-raised hover:bg-hover'}`}>↻ Loop</button>
      </div>
      {layer.freeze != null && (
        <button type="button" className="btn-soft h-7 text-xs" onClick={() => updateLayer(layer.id, (l) => ({ ...(l as MediaLayer), freeze: undefined }))}>Unfreeze (play this part)</button>
      )}
    </Section>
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

/** Number field units per transform prop: shown = value * scale (x / y in export-frame px). */
function propUnit(key: Animatable, W: number, H: number): { unit: string; scale: number; step: number; digits: number } {
  if (key === 'x') return { unit: 'px', scale: W, step: 1, digits: 0 };
  if (key === 'y') return { unit: 'px', scale: H, step: 1, digits: 0 };
  if (key === 'rotation') return { unit: '°', scale: 1, step: 1, digits: 1 };
  if (key === 'blur') return { unit: 'px', scale: 1, step: 0.5, digits: 1 };
  return { unit: '%', scale: 100, step: 1, digits: 1 }; // w, h, scale, pan, crop, opacity
}

function TransformFields({ layer, time }: { layer: VisualLayer; time: number }) {
  const a = animatedProps(layer, time);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const { W: FW, H: FH } = frameOf(ratio);
  const [uniform, setUniform] = useState(true);
  const inside = time >= layer.start && time <= layer.end;
  const seek = useEditor((s) => s.seek);
  const kfTimes = [...new Set(Object.values(layer.keyframes ?? {}).flatMap((k) => (k ?? []).map((x) => x.t)))].sort((x, y) => x - y);
  const firstEase: Ease = Object.values(layer.keyframes ?? {}).flat()[0]?.ease ?? 'easeInOut';
  return (
    <>
      {layer.kind === 'media' && (
        <Row label="Size">
          {(['fit', 'fill', 'original'] as const).map((mode) => (
            <button key={mode} type="button" className="btn-soft h-7 px-2 text-xs capitalize flex-1"
              onClick={() => { const pr = useProjectStore.getState().project!; updateLayer(layer.id, (l) => fitLayer(l as MediaLayer, pr.media.find((x) => x.id === (l as MediaLayer).mediaId), pr.ratio, mode)); }}>{mode}</button>
          ))}
        </Row>
      )}
      {!inside && <p className="m-0 text-faint text-[11px]">Move the playhead inside this layer to set keyframes.</p>}
      {layer.kind === 'media' && (
        <label className="flex items-center gap-2 text-xs" title="On: one Scale value. Off: separate width and height.">
          <input type="checkbox" className="w-4 h-4" checked={uniform} onChange={(e) => setUniform(e.target.checked)} />Uniform scale
        </label>
      )}
      {PROPS.filter((p) => (!p.media || layer.kind === 'media') && !(layer.kind === 'media' && (uniform ? p.key === 'w' || p.key === 'h' : p.key === 'scale'))).map((p) => {
        const u = propUnit(p.key, FW, FH);
        const kfs = layer.keyframes?.[p.key];
        const onKf = !!keyframeAt(kfs, time - layer.start);
        const v = a[p.key];
        return (
          <Row key={p.key} label={p.label}>
            <input type="range" aria-label={p.label} min={p.min} max={p.max} step={p.step} value={v} className="flex-1 min-w-0"
              onPointerDown={beginGesture} onPointerUp={endGesture} onChange={(e) => updateLayer(layer.id, (l) => setProp(l as VisualLayer, p.key, Number(e.target.value), time))} />
            <NumberField className="w-[86px] shrink-0" label="↔" ariaLabel={`${p.label} value`} unit={u.unit} value={v} scale={u.scale} step={u.step} digits={u.digits}
              min={p.key === 'x' || p.key === 'y' ? undefined : p.min * u.scale} max={p.key === 'x' || p.key === 'y' ? undefined : p.max * u.scale}
              title={`${p.label}: type a value, ↑ / ↓ (Shift = ×10)`}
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
  const free = EFFECTS.filter((e) => e.type !== 'lut' && e.type !== 'filter' && !effects.some((x) => x.type === e.type)); // LUTs are imported in the Effects tab
  return (
    <>
      {effects.length > 0 && <p className="m-0 text-faint text-xs truncate" title="Adjust or remove effects under Applied effects">Adjust or remove them under Applied effects.</p>}
      {free.length === 0 && <p className="m-0 text-faint text-xs">All effects are applied.</p>}
      {free.length > 0 && (
        <select aria-label="Add effect" className={fieldCls} value="" onChange={(e) => {
          const def = EFFECTS.find((x) => x.type === e.target.value);
          if (def) onChange([...effects, newEffect(def.type as EffectType)]);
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
    <>
      <Row label={label}>
        <select aria-label={`Transition ${label}`} className={fieldCls} value={value?.type ?? ''} onChange={(e) => onChange(e.target.value ? { type: e.target.value as TransitionType, duration: value?.duration ?? transDur(e.target.value as TransitionType) } : undefined)}>
          <option value="">None</option>
          {LAYER_TRANSITIONS.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
        </select>
      </Row>
      {value && (
        <Row label="Length">
          <Slider label={`${label} transition length (seconds)`} value={Math.min(1, value.duration)} min={0.1} max={1} step={0.1} unit="s"
            onChange={(v) => onChange({ ...value, duration: Math.round(v * 10) / 10 })} />
        </Row>
      )}
    </>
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
      <PanelHeader title="Transition" />
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 flex flex-col gap-3">
        <Section id="transition.basics" title="Basics" open help="Length in seconds (default 0.3 s). You can also drag the right edge of the transition on the timeline.">
          <TransitionPick label="Type" value={clip.transitionIn} onChange={set} />
        </Section>
        <AppliedFx target={{ kind: 'clip', id: clipId }} />
        <DangerButton onClick={deleteSelection} className="mt-1"><Icons.Trash size={14} />Remove transition</DangerButton>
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
      <Section id="clip.frame" title="Frame" help="Zoom and move the picture. On the preview: drag to move the video, scroll to zoom.">
        <FrameFields clip={clip} ids={[clip.id]} />
      </Section>
      {media?.kind === 'video' && (
        <Section id="clip.speed" title="Speed" help="Below 1× = slow motion. Voice pitch is kept. Captions move with the clip.">
          <Row label="Speed"><Slider label="Clip speed" value={clip.speed ?? 1} min={0.25} max={4} step={0.05} unit="×" onChange={setSpeed} /></Row>
          <div className="flex gap-1">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button key={v} type="button" onClick={() => setSpeed(v)} className={`flex-1 h-7 rounded-md text-xs ${(clip.speed ?? 1) === v ? 'bg-sel text-mint' : 'bg-field hover:bg-hover'}`}>{v}×</button>
            ))}
          </div>
          <div role="group" aria-label="Speed ramp" className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">{clip.ramp ? 'This clip has a speed ramp.' : 'Speed ramp: the speed changes smoothly during the clip.'}</span>
            <div className="grid grid-cols-2 gap-1">
              {RAMPS.map((r) => (
                <button key={r.id} type="button" title={r.hint} aria-label={`Speed ramp: ${r.label}`} onClick={() => update((p) => rampClip(p, id, r.id))}
                  className="h-8 rounded-md text-xs bg-field hover:bg-hover px-1 truncate">{r.label}</button>
              ))}
            </div>
            {clip.ramp && <button type="button" className="btn-soft h-8 text-xs" onClick={() => { const first = useProjectStore.getState().project?.videoTrack.find((x) => x.ramp === clip.ramp); update((p) => straightenClip(p, id)); if (first) useEditor.getState().select({ kind: 'video', id: first.id }); }}>Straighten (back to one clip)</button>}
          </div>
        </Section>
      )}
      <Section id="clip.effects" title="Effects">
        <EffectsFields effects={clip.effects ?? []} onChange={(effects) => update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === id ? { ...c, effects } : c)) }))} />
      </Section>
    </>
  );
}

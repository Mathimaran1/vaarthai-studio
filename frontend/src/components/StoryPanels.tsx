// Storytelling tools in the left panel: text templates, layouts, effects &
// transitions, sounds, and B-roll helpers (stock search, suggestions).

import { useEffect, useRef, useState } from 'react';
import {
  EFFECTS, GRADE_EFFECTS, newEffect, type Effect, MOTION_PRESETS, TRANSITIONS,
  type EffectType, type MediaLayer, type TemplateId, type TransitionType,
} from '../../../shared/layers.ts';
import FxThumb, { sampleEffect } from './FxThumb';
import { parseCube } from '../../../shared/grade.ts';
import { FILTERS } from '../../../shared/filters.ts';
import { presetByKey, templateThumb, TEMPLATE_GROUPS, TEXT_TEMPLATE_PRESETS, type TextTemplatePreset } from '../lib/textTemplatePresets';
import { startTemplateDrag, templateJustDragged, useTemplateDrag } from '../lib/templateDrag';
import { ApiError, listSfx, stockImport, stockSearch, stockStatus, suggestBroll, type SfxItem, type StockResult } from '../lib/api';
import { EFFECT_DND, MEDIA_DND, SFX_DND, TRANSITION_DND } from '../lib/dnd';
import { addImportedMedia } from '../lib/editorActions';
import { addLayer, applyMotion, newAdjustLayer, newMediaLayer, newSfx, newTextLayer, pruneTracks } from '../lib/layerOps';
import { addEffects, appliedItems, appliedKeysFor, removeFx, targetName, targetOf, type FxTarget } from '../lib/itemFx';
import { clipAt, uid } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { getProject, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { Project } from '../types';
import { Icons, PanelGroup } from './ui';
import SliderField from './SliderField';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);
const ed = () => useEditor.getState();
const toast = (text: string, kind: 'info' | 'error' | 'success' = 'info') => ed().toast({ kind, text });

/** The selected media layer, or the topmost one under the playhead. */
function targetMediaLayer(p: Project): MediaLayer | undefined {
  const { selection, time } = ed();
  const layers = p.layers ?? [];
  if (selection?.kind === 'layer') {
    const l = layers.find((x) => x.id === selection.id);
    if (l?.kind === 'media') return l;
  }
  const order = (p.layerTracks ?? []).filter((t) => t.kind === 'overlay').map((t) => t.id);
  return layers
    .filter((l): l is MediaLayer => l.kind === 'media' && time >= l.start && time < l.end)
    .sort((a, b) => order.indexOf(a.trackId) - order.indexOf(b.trackId))[0];
}

const Section = PanelGroup;

// ---------------------------------------------------------------------------
// Text templates
// ---------------------------------------------------------------------------

function brandData(id: TemplateId): Record<string, string> {
  const b = useSettings.getState().brand;
  if (id === 'lowerthird') return { handle: b.handle, subtitle: b.subtitle, logo: b.logo };
  if (id === 'endcard') return { handle: b.handle, cta: b.cta || 'Follow' };
  return {};
}

export function addTemplate(id: TemplateId, at?: number, data: Record<string, string> = {}) {
  const l = newTextLayer(id, at ?? ed().time, { ...brandData(id), ...data });
  update((p) => addLayer(p, l, 'text'));
  ed().select({ kind: 'layer', id: l.id });
  return l;
}

/** Add a template preset (Text tab). `at` defaults to the playhead; `trackId` picks a text track. */
export function addTemplatePreset(key: string, at?: number, trackId?: string) {
  const p = presetByKey(key);
  if (!p) return;
  const l = newTextLayer(p.template, at ?? ed().time, { ...brandData(p.template), ...p.data });
  update((q) => addLayer(q, l, 'text', trackId));
  ed().select({ kind: 'layer', id: l.id });
}

function useTemplateThumb(p: TextTemplatePreset): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void templateThumb(p, brandData(p.template)).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [p]);
  return url;
}

function TemplateTile({ p }: { p: TextTemplatePreset }) {
  const url = useTemplateThumb(p);
  return (
    <div className="group flex flex-col gap-1 min-w-0">
      <div role="button" tabIndex={0} aria-label={p.label} title={`${p.label}: click to add at the playhead, or drag onto the timeline`}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addTemplatePreset(p.key); } }}
        className="relative aspect-square rounded-lg bg-[#1a1a1f] border border-line overflow-hidden cursor-grab group-hover:border-line3 touch-none"
        onPointerDown={(e) => startTemplateDrag(e, { key: p.key, label: p.label, thumb: url ?? undefined })}
        onClick={() => { if (!templateJustDragged()) addTemplatePreset(p.key); }}>
        {url ? <img src={url} alt="" draggable={false} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />
          : <span className="absolute inset-0 flex items-center justify-center text-faint text-[11px]">Loading…</span>}
        <button type="button" aria-label={`Add ${p.label} at the playhead`} title={`Add ${p.label} at the playhead`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); addTemplatePreset(p.key); }}
          className="absolute right-2 bottom-2 w-8 h-8 rounded-md bg-mint text-bg flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 shadow-lg">
          <Icons.Plus size={16} strokeWidth={2.6} />
        </button>
      </div>
      <span className="text-xs text-muted truncate" title={p.label}>{p.label}</span>
    </div>
  );
}

/** Floating preview that follows the pointer while a template is dragged. */
function TemplateDragGhost() {
  const { item, x, y } = useTemplateDrag();
  if (!item) return null;
  return (
    <div aria-hidden="true" className="fixed z-[100] pointer-events-none w-20 h-20 rounded-lg bg-[#1a1a1f] border border-mint shadow-2xl overflow-hidden" style={{ left: x - 40, top: y - 40 }}>
      {item.thumb && <img src={item.thumb} alt="" className="w-full h-full object-contain" />}
    </div>
  );
}

export function TemplatesSection() {
  return (
    <div className="flex flex-col gap-4">
      {TEMPLATE_GROUPS.map((g) => (
        <section key={g} className="flex flex-col gap-2">
          <h3 className="sec-head">{g}</h3>
          <div className="grid grid-cols-2 gap-2">
            {TEXT_TEMPLATE_PRESETS.filter((p) => p.group === g).map((p) => <TemplateTile key={p.key} p={p} />)}
          </div>
        </section>
      ))}
      <TemplateDragGhost />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------

export { LayoutsPanel } from './LayoutsPanel';

// ---------------------------------------------------------------------------
// Effects, transitions, motion
// ---------------------------------------------------------------------------

function applyTransition(type: TransitionType) {
  const p = getProject()!;
  const { selection, time } = ed();
  if (selection?.kind === 'layer') {
    const l = p.layers?.find((x) => x.id === selection.id);
    if (l && l.kind !== 'sfx') {
      const where = time - l.start < l.end - time ? 'transIn' : 'transOut';
      update((q) => ({ ...q, layers: (q.layers ?? []).map((x) => (x.id === l.id ? { ...x, [where]: { type, duration: 0.3 } } : x)) }));
      toast(`${TRANSITIONS.find((t) => t.type === type)!.label} added to the ${where === 'transIn' ? 'start' : 'end'} of the layer.`, 'success');
      return;
    }
  }
  const cuts = p.videoTrack.slice(1);
  const sel = selection?.kind === 'video' || selection?.kind === 'transition' ? cuts.find((c) => c.id === selection.id) : undefined;
  if (sel) {
    update((q) => ({ ...q, videoTrack: q.videoTrack.map((c) => (c.id === sel.id ? { ...c, transitionIn: { type, duration: c.transitionIn?.duration ?? 0.3 } } : c)) }));
    return;
  }
  if (!cuts.length) {
    toast('Transitions go between two clips. Split the video (S) first, or select an overlay to transition it in.');
    return;
  }
  const near = cuts.reduce((b, c) => (Math.abs(c.trackStart - time) < Math.abs(b.trackStart - time) ? c : b));
  update((q) => ({ ...q, videoTrack: q.videoTrack.map((c) => (c.id === near.id ? { ...c, transitionIn: { type, duration: c.transitionIn?.duration ?? 0.3 } } : c)) }));
  ed().select({ kind: 'transition', id: near.id });
}

function applyEffect(type: EffectType, extra?: Partial<Effect>) {
  const p = getProject()!;
  const { selection, time } = ed();
  const fx = { ...newEffect(type), ...extra };
  if (selection?.kind === 'layer') {
    const l = p.layers?.find((x) => x.id === selection.id);
    if (l && l.kind !== 'sfx') {
      update((q) => ({ ...q, layers: (q.layers ?? []).map((x) => (x.id === l.id && x.kind !== 'sfx' ? { ...x, effects: [...(x.effects ?? []).filter((f) => f.type !== type), fx] } : x)) }));
      return;
    }
  }
  const c = selection?.kind === 'video' ? p.videoTrack.find((x) => x.id === selection.id) : clipAt(p.videoTrack, time);
  if (!c) {
    toast('Select a clip or an overlay first.');
    return;
  }
  update((q) => ({ ...q, videoTrack: q.videoTrack.map((x) => (x.id === c.id ? { ...x, effects: [...(x.effects ?? []).filter((f) => f.type !== type), fx] } : x)) }));
  ed().select({ kind: 'video', id: c.id });
}


/** Mint check shown on tiles already applied to the selected item. */
const AppliedBadge = () => (
  <span className="absolute right-0.5 top-0.5 h-4 px-1 rounded bg-mint text-bg text-[11px] font-bold flex items-center gap-0.5" aria-hidden="true">
    <Icons.Check size={9} strokeWidth={3} />Applied
  </span>
);

const shortName = (n: string) => (n.length > 18 ? `${n.slice(0, 17)}…` : n);

/** Click a tile: if it's already on the item, remove it (one undo step + Undo toast); otherwise apply it. */
function toggleTile(target: FxTarget | null, what: 'transition' | 'effect' | 'motion', type: string, name: string, apply: () => void) {
  const keys = target ? appliedKeysFor(getProject()!, target, what, type) : [];
  if (target && keys.length) removeFx(target, keys, name);
  else apply();
}

async function importLut(file: File) {
  try {
    const lut = parseCube(await file.text(), file.name.replace(/\.cube$/i, ''));
    applyEffect('lut', { lut });
  } catch (err) {
    ed().toast({ kind: 'error', text: (err as Error).message });
  }
}

const thumbTile = (active: boolean) => `relative flex flex-col gap-1 p-1 rounded-md bg-raised text-[11px] leading-tight text-ink text-center ring-1 ${active ? 'ring-mint' : 'ring-line2 hover:ring-mint'}`;
const thumbName = 'truncate w-full';

export function EffectsPanel({ view }: { view: 'filters' | 'transitions' | 'effects' }) {
  const project = useProjectStore((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const sel = targetOf(selection, project);
  const target = targetMediaLayer(project);
  const motionT: FxTarget | null = target ? { kind: 'layer', id: target.id } : null;
  const count = sel ? appliedItems(project, sel).length : 0;
  const myFilters = useSettings((s) => s.myFilters);
  const effectsOn = (t: FxTarget | null): Effect[] => (!t ? [] : (t.kind === 'clip'
    ? project.videoTrack.find((c) => c.id === t.id)?.effects
    : (project.layers?.find((l) => l.id === t.id) as { effects?: Effect[] } | undefined)?.effects) ?? []);
  // What a click will change: the selection, else the clip under the playhead.
  const time = useEditor((s) => s.time);
  const clip = clipAt(project.videoTrack, time);
  const aim: FxTarget | null = sel ?? (clip ? { kind: 'clip', id: clip.id } : null);
  const aimClip = aim?.kind === 'clip' ? project.videoTrack.find((c) => c.id === aim.id) : clip;
  const thumb = project.media.find((m) => m.id === aimClip?.mediaId)?.thumbUrl;
  const on = (what: 'transition' | 'effect' | 'motion', type: string) => appliedKeysFor(project, what === 'motion' ? motionT : sel, what, type).length > 0;
  return (
    <div className="p-3 flex flex-col gap-4">
      {view === 'effects' && <p className="m-0 text-[11px] text-muted rounded-md bg-raised px-2 py-1.5" role="status">
        {sel ? <>Selected: <span className="text-ink">{shortName(targetName(project, sel))}</span> — {count} applied (see Properties). Click an applied tile to remove it.</> : 'Select a clip or overlay first.'}
      </p>}
      {view === 'transitions' && <Section title="Transitions" hint="Drag onto a cut on the main track or onto the start/end of an overlay. Or click: adds to the cut nearest the playhead.">
        <div className="grid grid-cols-3 gap-2">
          {TRANSITIONS.map((t) => (
            <button key={t.type} type="button" draggable aria-pressed={on('transition', t.type)} onDragStart={(e) => e.dataTransfer.setData(TRANSITION_DND, t.type)}
              onClick={() => toggleTile(sel, 'transition', t.type, t.label, () => applyTransition(t.type))} className={thumbTile(on('transition', t.type))}>
              {on('transition', t.type) && <AppliedBadge />}<FxThumb src={thumb} show={{ transition: t.type }} /><span className={thumbName}>{t.label}</span>
            </button>
          ))}
        </div>
      </Section>}
      {view === 'filters' && <><Section title="Colour filters" hint="One click on the selected clip or overlay. Click again to remove; set the strength in Properties.">
        <div className="grid grid-cols-3 gap-2">
          {FILTERS.map((f) => {
            const active = effectsOn(aim).some((e) => e.type === 'filter' && e.look === f.id);
            return (
              <button key={f.id} type="button" aria-pressed={active} className={thumbTile(active)}
                onClick={() => (active && aim ? removeFx(aim, ['effect:filter'], f.label) : applyEffect('filter', { look: f.id }))}>
                {active && <AppliedBadge />}<FxThumb src={thumb} show={{ effect: { type: 'filter', amount: 1, look: f.id } }} /><span className={thumbName}>{f.label}</span>
              </button>
            );
          })}
        </div>
        {myFilters.map((m) => (
          <div key={m.name} className="flex gap-1">
            <button type="button" className="btn-soft h-8 flex-1 text-xs disabled:opacity-40" disabled={!aim} onClick={() => aim && update((p) => addEffects(p, aim, m.effects))}>{m.name}</button>
            <button type="button" className="btn-soft h-8 px-2 text-xs" aria-label={`Delete ${m.name}`} onClick={() => useSettings.getState().deleteMyFilter(m.name)}>×</button>
          </div>
        ))}
      </Section>
      <Section title="Filters & colour" hint="Change the look of the selected clip or overlay (adjust the strength in Properties). For the whole video, add an adjustment layer below.">
        <div className="grid grid-cols-3 gap-2">
          {EFFECTS.filter((f) => GRADE_EFFECTS.includes(f.type) && f.type !== 'lut' && f.type !== 'filter').map((f) => (
            <button key={f.type} type="button" draggable aria-pressed={on('effect', f.type)} onDragStart={(e) => e.dataTransfer.setData(EFFECT_DND, f.type)}
              onClick={() => toggleTile(sel, 'effect', f.type, f.label, () => applyEffect(f.type))} className={thumbTile(on('effect', f.type))}>
              {on('effect', f.type) && <AppliedBadge />}<FxThumb src={thumb} show={{ effect: sampleEffect(f.type) }} /><span className={thumbName}>{f.label}</span>
            </button>
          ))}
        </div>
        <label className={`btn-soft h-8 text-xs cursor-pointer ${aim ? '' : 'opacity-40 pointer-events-none'}`}>
          <Icons.Plus size={12} />Import LUT (.cube)
          <input type="file" accept=".cube" className="sr-only" disabled={!aim} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importLut(file);
          }} />
        </label>
      </Section></>}
      {view === 'effects' && <><Section title="Effects" hint="Drag onto a clip or overlay, or click to add to the selection. For a whole section, add an adjustment layer.">
        <div className="grid grid-cols-3 gap-2">
          {EFFECTS.filter((f) => !GRADE_EFFECTS.includes(f.type)).map((f) => (
            <button key={f.type} type="button" draggable aria-pressed={on('effect', f.type)} onDragStart={(e) => e.dataTransfer.setData(EFFECT_DND, f.type)}
              onClick={() => toggleTile(sel, 'effect', f.type, f.label, () => applyEffect(f.type))} className={thumbTile(on('effect', f.type))}>
              {on('effect', f.type) && <AppliedBadge />}<FxThumb src={thumb} show={{ effect: sampleEffect(f.type) }} /><span className={thumbName}>{f.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn-soft h-8 text-xs" onClick={() => {
          const l = newAdjustLayer(ed().time, 3);
          update((p) => addLayer(p, l, 'overlay'));
          ed().select({ kind: 'layer', id: l.id });
        }}><Icons.Plus size={12} />Add adjustment layer (3 s)</button>
      </Section>
      <Section title="Motion" hint={target ? 'Moves/zooms the item. Remove it in Properties if it goes off place.' : 'Select a photo or video overlay to animate it.'}>
        <div className="grid grid-cols-3 gap-2">
          {MOTION_PRESETS.map((m) => (
            <button key={m.id} type="button" disabled={!target} aria-pressed={on('motion', m.id)} className={`${thumbTile(on('motion', m.id))} disabled:opacity-40`}
              onClick={() => target && toggleTile(motionT, 'motion', m.id, m.label, () => update((p) => ({ ...p, layers: (p.layers ?? []).map((x) => (x.id === target.id ? applyMotion(x as MediaLayer, m.id) : x)) })))}>
              {on('motion', m.id) && <AppliedBadge />}<FxThumb src={thumb} show={{ motion: m.id }} /><span className={thumbName}>{m.label}</span>
            </button>
          ))}
        </div>
      </Section></>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------

/** Re-create the automatic sound effects: whoosh on transitions, swoosh on plain cuts, pop on text layers. */
export function autoSfx(p: Project, volume: number, pack: SfxItem[]): { project: Project; count: number } {
  const dur = (id: string) => pack.find((s) => s.id === id)?.duration ?? 0.5;
  let q: Project = pruneTracks({ ...p, layers: (p.layers ?? []).filter((l) => !(l.kind === 'sfx' && l.auto === 'auto')) });
  const add = (id: string, t: number) => { q = addLayer(q, newSfx(id, Math.max(0, t), dur(id), volume, 'auto'), 'sfx'); };
  let count = 0;
  p.videoTrack.forEach((c, i) => {
    if (i === 0) return;
    if (c.transitionIn) add('whoosh', c.trackStart - dur('whoosh') / 2);
    else add('swoosh', c.trackStart - 0.1);
    count++;
  });
  for (const l of p.layers ?? []) {
    if (l.kind === 'sfx') continue;
    if (l.transIn) { add('whoosh', l.start - 0.15); count++; }
    else if (l.kind === 'text') { add('pop', l.start); count++; }
    if (l.transOut) { add('swoosh', l.end - (l.transOut.duration ?? 0.3)); count++; }
  }
  return { project: q, count };
}

export function SoundsPanel() {
  const [pack, setPack] = useState<SfxItem[]>([]);
  const [err, setErr] = useState('');
  const vol = useSettings((s) => s.autoSfxVolume);
  const setVol = useSettings((s) => s.setAutoSfxVolume);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { listSfx().then(setPack).catch((e: Error) => setErr(e.message)); }, []);

  const play = (s: SfxItem) => {
    audio.current?.pause();
    audio.current = new Audio(s.url);
    audio.current.volume = 0.8;
    void audio.current.play().catch(() => undefined);
  };
  const addAt = (s: SfxItem) => {
    const l = newSfx(s.id, ed().time, s.duration);
    update((p) => addLayer(p, l, 'sfx'));
    ed().select({ kind: 'layer', id: l.id });
  };

  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Sound effects" hint="Free CC0 sounds made for Vaarthai Studio. Click ▶ to listen, + to add at the playhead, or drag onto the timeline.">
        {err && <p className="m-0 text-xs text-[#ff8a8a]">{err}</p>}
        <ul className="m-0 p-0 list-none flex flex-col gap-1">
          {pack.map((s) => (
            <li key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData(SFX_DND, `${s.id}|${s.duration}`)}
              className="flex items-center gap-2 h-9 px-2 rounded-md bg-raised hover:bg-hover cursor-grab">
              <button type="button" aria-label={`Play ${s.label}`} title={`Play ${s.label}`} onClick={() => play(s)} className="btn-icon w-8 h-8 shrink-0"><Icons.Play size={13} /></button>
              <span className="flex-1 text-[13px]">{s.label}</span>
              <span className="text-faint text-[11px] tabular-nums">{s.duration.toFixed(2)} s</span>
              <button type="button" aria-label={`Add ${s.label} at the playhead`} title={`Add ${s.label} at the playhead`} onClick={() => addAt(s)} className="btn-icon w-8 h-8 shrink-0 text-mint"><Icons.Plus size={14} /></button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Auto SFX on cuts and transitions" hint="Adds a whoosh on transitions, a swoosh on plain cuts and a pop when text appears. Running it again replaces the old ones.">
        <SliderField label="Auto SFX volume" text="Volume" textClass="text-xs text-muted shrink-0" min={0} max={1} step={0.05} unit="%" scale={100}
          value={vol} onChange={setVol} history={false} />
        <div className="flex gap-2">
          <button type="button" className="btn-primary h-8 flex-1 text-xs" disabled={!pack.length} onClick={() => {
            const r = autoSfx(getProject()!, vol, pack);
            update(() => r.project);
            toast(r.count ? `Added ${r.count} sound effect${r.count === 1 ? '' : 's'}.` : 'No cuts, transitions or text layers yet.', r.count ? 'success' : 'info');
          }}><Icons.Wand size={13} />Add auto SFX</button>
          <button type="button" className="btn-soft h-8 text-xs" onClick={() => update((p) => pruneTracks({ ...p, layers: (p.layers ?? []).filter((l) => !(l.kind === 'sfx' && l.auto === 'auto')) }))}>Remove</button>
        </div>
      </Section>
      <p className="m-0 text-faint text-[11px]">Licence: CC0 (public domain). See assets/sfx/LICENSES.md.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B-roll helpers (Media → B-roll)
// ---------------------------------------------------------------------------

export function BrollPanel() {
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  const [keys, setKeys] = useState<{ pexels: boolean; pixabay: boolean } | null>(null);
  const [provider, setProvider] = useState<'pexels' | 'pixabay'>('pexels');
  const [type, setType] = useState<'photo' | 'video'>('photo');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<StockResult[]>([]);
  const [busy, setBusy] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  useEffect(() => {
    stockStatus().then((s) => {
      const k = { pexels: s.pexels || !!s.env?.pexels, pixabay: s.pixabay || !!s.env?.pixabay };
      setKeys(k);
      if (!k.pexels && k.pixabay) setProvider('pixabay');
    }).catch(() => setKeys({ pexels: false, pixabay: false }));
  }, []);
  const hasKey = !!keys?.[provider];
  const visual = project.media.filter((m) => m.kind !== 'audio');
  const markers = project.markers ?? [];

  const search = async (term = q) => {
    if (!term.trim()) return;
    setQ(term);
    setBusy('search');
    try {
      setResults((await stockSearch(provider, term, type)).results);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Search failed', 'error');
    } finally {
      setBusy('');
    }
  };
  const importOne = async (r: StockResult) => {
    setBusy(r.id);
    try {
      const res = await stockImport(r.url, r.kind, `${provider}-${q || 'stock'}-${r.id}`);
      addImportedMedia(res, ed().time);
      toast(`Added as an overlay at ${formatShort(ed().time)}. Photo by ${r.author ?? provider} on ${provider === 'pexels' ? 'Pexels' : 'Pixabay'}.`, 'success');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Import failed', 'error');
    } finally {
      setBusy('');
    }
  };
  const suggest = async () => {
    const caps = project.captions.map((c) => ({ start: c.start, text: c.text.replace(/\n/g, ' ') }));
    if (!caps.length) {
      toast('Add captions first (Captions → Paste text or Upload file). B-roll ideas come from your captions.');
      return;
    }
    setSuggesting(true);
    try {
      const r = await suggestBroll(caps);
      update((p) => ({ ...p, markers: [...(p.markers ?? []).filter((m) => !m.id.startsWith('br-')), ...r.markers.map((m) => ({ id: `br-${uid('m')}`, time: m.time, label: m.label }))] }));
      toast(r.markers.length ? `Added ${r.markers.length} B-roll markers on the ruler.` : 'No good B-roll moments found.', 'success');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not suggest B-roll', 'error');
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Add B-roll here" hint={`Puts a photo or video over the speaker at ${formatShort(time)}. Drag media to the timeline for more control.`}>
        {visual.length === 0 ? <p className="m-0 text-muted text-xs">Import photos or videos first, or search free stock below.</p> : (
          <div className="grid grid-cols-3 gap-2">
            {visual.map((m) => (
              <button key={m.id} type="button" title={`Add ${m.name} as B-roll at the playhead`} draggable onDragStart={(e) => e.dataTransfer.setData(MEDIA_DND, m.id)}
                onClick={() => { const l = newMediaLayer(m, ed().time); update((p) => addLayer(p, l, 'overlay')); ed().select({ kind: 'layer', id: l.id }); }}
                className="aspect-square rounded-md overflow-hidden bg-raised ring-1 ring-line2 hover:ring-mint">
                {m.thumbUrl ? <img src={m.thumbUrl} alt={m.name} className="w-full h-full object-cover" /> : <span className="text-[11px] p-1 block truncate">{m.name}</span>}
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Suggest B-roll moments" hint="Reads your captions and adds yellow markers on the ruler with a search word. Click a marker to jump; right-click to remove.">
        <button type="button" className="btn-soft h-8 text-xs" disabled={suggesting} onClick={suggest}><Icons.Wand size={13} />{suggesting ? 'Thinking…' : 'Suggest B-roll moments'}</button>
        {markers.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {markers.map((m) => (
              <button key={m.id} type="button" onClick={() => { ed().seek(m.time); if (hasKey) void search(m.label); }}
                className="h-6 px-2 rounded-full bg-[#ffd34d] text-black text-[11px] font-semibold" title={hasKey ? 'Jump here and search stock' : 'Jump here'}>
                {formatShort(m.time)} · {m.label}
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title="Free stock (optional)" hint="Search Pexels or Pixabay with your own free API key (Settings → Stock media). Nothing is sent without a key.">
        <div className="flex gap-1">
          {(['pexels', 'pixabay'] as const).map((p) => (
            <button key={p} type="button" aria-pressed={provider === p} onClick={() => setProvider(p)}
              className={`flex-1 h-7 rounded-md text-xs ${provider === p ? 'bg-sel text-mint font-semibold' : 'bg-raised text-muted'}`}>{p === 'pexels' ? 'Pexels' : 'Pixabay'}{keys && !keys[p] ? ' (no key)' : ''}</button>
          ))}
          {(['photo', 'video'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}
              className={`h-7 px-2 rounded-md text-xs capitalize ${type === t ? 'bg-sel text-mint font-semibold' : 'bg-raised text-muted'}`}>{t}s</button>
          ))}
        </div>
        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input aria-label="Search stock" disabled={!hasKey} value={q} onChange={(e) => setQ(e.target.value)} placeholder={hasKey ? 'e.g. laptop, market, coffee' : 'Add an API key in Settings first'}
            className="flex-1 h-8 rounded-md border border-line2 bg-field px-2 text-[13px] disabled:opacity-50" />
          <button type="submit" disabled={!hasKey || busy === 'search'} className="btn-primary h-8 px-3 text-xs">{busy === 'search' ? '…' : 'Search'}</button>
        </form>
        {!hasKey && <a href="/settings#stock" className="text-mint text-xs">Add a free {provider === 'pexels' ? 'Pexels' : 'Pixabay'} key →</a>}
        {results.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {results.map((r) => (
              <button key={r.id} type="button" disabled={!!busy} onClick={() => void importOne(r)} title={`${r.author ? `By ${r.author} · ` : ''}Click to add at the playhead`}
                className="relative aspect-square rounded-md overflow-hidden bg-raised ring-1 ring-line2 hover:ring-mint disabled:opacity-60">
                <img src={r.thumb} alt="" className="w-full h-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                {r.kind === 'video' && <span className="absolute left-1 bottom-1 text-[11px] bg-black/60 text-white px-1 rounded">{r.duration}s</span>}
                {busy === r.id && <span className="absolute inset-0 bg-black/50 flex items-center justify-center text-xs text-white">Adding…</span>}
              </button>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

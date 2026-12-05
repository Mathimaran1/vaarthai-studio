// Storytelling tools in the left panel: text templates, layouts, effects &
// transitions, sounds, and B-roll helpers (stock search, suggestions).

import { useEffect, useRef, useState } from 'react';
import {
  EFFECTS, LAYOUTS, MOTION_PRESETS, TRANSITIONS,
  type Edge, type EffectType, type LayoutId, type MediaLayer, type TemplateId, type TransitionType,
} from '../../../shared/layers.ts';
import { presetByKey, templateThumb, TEMPLATE_GROUPS, TEXT_TEMPLATE_PRESETS, type TextTemplatePreset } from '../lib/textTemplatePresets';
import { startTemplateDrag, templateJustDragged, useTemplateDrag } from '../lib/templateDrag';
import { ApiError, listSfx, stockImport, stockSearch, stockStatus, suggestBroll, type SfxItem, type StockResult } from '../lib/api';
import { EFFECT_DND, MEDIA_DND, SFX_DND, TRANSITION_DND } from '../lib/dnd';
import { addImportedMedia } from '../lib/editorActions';
import { addLayer, applyLayout, applyMotion, newAdjustLayer, newMediaLayer, newSfx, newTextLayer, pruneTracks } from '../lib/layerOps';
import { clipAt, uid } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { getProject, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { MediaItem, Project } from '../types';
import { Icons } from './ui';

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

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="m-0 text-[13px] font-semibold">{title}</h3>
    {hint && <p className="m-0 -mt-1 text-faint text-[11px] leading-snug">{hint}</p>}
    {children}
  </section>
);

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

function LayoutIcon({ id, edge }: { id: LayoutId; edge: Edge['type'] }) {
  const wave = 'M0 35 Q 7.5 31 15 35 T 30 35 T 45 35 T 60 35';
  const torn = 'M0 35 L6 33 L11 37 L17 34 L24 36 L30 33 L37 37 L43 34 L50 36 L56 33 L60 35';
  const divider = (y: number) => edge === 'wave' ? <path d={wave} transform={`translate(0 ${y - 35})`} fill="none" stroke="#e3191b" strokeWidth="2" />
    : edge === 'torn' ? <path d={torn} transform={`translate(0 ${y - 35})`} fill="none" stroke="#e3191b" strokeWidth="2" />
      : <line x1="0" x2="60" y1={y} y2={y} stroke="#e3191b" strokeWidth="2" />;
  const speaker = <rect x="0" y="0" width="60" height="106" fill="#3a3a44" />;
  const broll = '#7fd1b9';
  return (
    <svg viewBox="0 0 60 106" className="w-full h-full" aria-hidden="true">
      {speaker}
      <circle cx="30" cy="68" r="10" fill="#5a5a66" /><rect x="18" y="80" width="24" height="26" rx="8" fill="#5a5a66" />
      {id === 'full' && <rect width="60" height="106" fill={broll} />}
      {id === 'split-top' && <><rect width="60" height="37" fill={broll} />{divider(37)}</>}
      {id === 'split-bottom' && <><rect y="69" width="60" height="37" fill={broll} />{divider(69)}</>}
      {id === 'side' && <rect width="30" height="106" fill={broll} />}
      {id === 'pip-card' && <rect x="30" y="10" width="24" height="36" rx="4" fill={broll} stroke="#fff" strokeWidth="1.5" />}
      {id === 'pip-circle' && <circle cx="42" cy="24" r="13" fill={broll} stroke="#fff" strokeWidth="1.5" />}
    </svg>
  );
}

export function LayoutsPanel() {
  const project = useProjectStore((s) => s.project)!;
  useEditor((s) => s.selection);
  useEditor((s) => s.time);
  const [edge, setEdge] = useState<Edge['type']>('wave');
  const [color, setColor] = useState('#e3191b');
  const [picking, setPicking] = useState<LayoutId | null>(null);
  const target = targetMediaLayer(project);
  const visual = project.media.filter((m) => m.kind !== 'audio');

  const apply = (id: LayoutId) => {
    const p = getProject()!;
    const l = targetMediaLayer(p);
    if (l) {
      update((q) => ({ ...q, layers: (q.layers ?? []).map((x) => (x.id === l.id ? applyLayout(x as MediaLayer, id, edge, color) : x)) }));
      ed().select({ kind: 'layer', id: l.id });
    } else setPicking(id);
  };
  const addWith = (m: MediaItem, id: LayoutId) => {
    const l = applyLayout(newMediaLayer(m, ed().time), id, edge, color);
    update((p) => addLayer(p, l, 'overlay'));
    ed().select({ kind: 'layer', id: l.id });
    setPicking(null);
  };

  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Layouts" hint={target ? 'Click a layout to apply it to the selected overlay.' : 'Click a layout, then pick the B-roll photo or video to show with it.'}>
        <div className="grid grid-cols-3 gap-2">
          {LAYOUTS.map((l) => (
            <button key={l.id} type="button" onClick={() => apply(l.id)} title={l.label}
              className={`flex flex-col gap-1 text-[11px] ${picking === l.id ? 'text-mint' : 'text-muted hover:text-ink'}`}>
              <span className={`aspect-[9/16] rounded-md overflow-hidden ring-1 ${picking === l.id ? 'ring-2 ring-mint' : 'ring-line2 hover:ring-mint'}`}><LayoutIcon id={l.id} edge={edge} /></span>
              <span className="truncate">{l.label}</span>
            </button>
          ))}
        </div>
      </Section>
      {picking && (
        <Section title="Pick B-roll" hint={`For ${LAYOUTS.find((l) => l.id === picking)!.label} at ${formatShort(ed().time)}`}>
          {visual.length === 0 ? <p className="m-0 text-muted text-xs">Import a photo or video in the Media tab first.</p> : (
            <div className="grid grid-cols-3 gap-2">
              {visual.map((m) => (
                <button key={m.id} type="button" onClick={() => addWith(m, picking)} title={m.name}
                  className="aspect-square rounded-md overflow-hidden bg-raised ring-1 ring-line2 hover:ring-mint">
                  {m.thumbUrl ? <img src={m.thumbUrl} alt={m.name} className="w-full h-full object-cover" /> : <span className="text-[10px] p-1 block truncate">{m.name}</span>}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="btn-soft h-8 text-xs" onClick={() => setPicking(null)}>Cancel</button>
        </Section>
      )}
      <Section title="Split divider" hint="Used by Split top / Split bottom. Fine-tune thickness and wave size in the Properties panel.">
        <div className="flex gap-1" role="radiogroup" aria-label="Divider shape">
          {(['straight', 'wave', 'torn'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={edge === t} onClick={() => setEdge(t)}
              className={`flex-1 h-8 rounded-md text-xs capitalize ${edge === t ? 'bg-sel text-mint font-semibold' : 'bg-raised text-muted hover:text-ink'}`}>{t}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted">Colour
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-8 h-7 rounded border border-line2 bg-transparent" />
          {['#e3191b', '#ffffff', '#ffd60a', '#111111'].map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setColor(c)} className={`w-5 h-5 rounded-full ring-1 ${color === c ? 'ring-2 ring-mint' : 'ring-line2'}`} style={{ background: c }} />
          ))}
        </label>
      </Section>
    </div>
  );
}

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
  if (!cuts.length) {
    toast('Transitions go between two clips. Split the video (S) first, or select an overlay to transition it in.');
    return;
  }
  const near = cuts.reduce((b, c) => (Math.abs(c.trackStart - time) < Math.abs(b.trackStart - time) ? c : b));
  update((q) => ({ ...q, videoTrack: q.videoTrack.map((c) => (c.id === near.id ? { ...c, transitionIn: { type, duration: c.transitionIn?.duration ?? 0.3 } } : c)) }));
  ed().select({ kind: 'transition', id: near.id });
}

function applyEffect(type: EffectType) {
  const p = getProject()!;
  const { selection, time } = ed();
  const def = EFFECTS.find((e) => e.type === type)!;
  const fx = { type, amount: 0.6, ...(def.color ? { color: def.color } : {}) };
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

const tile = 'h-12 rounded-md bg-raised ring-1 ring-line2 hover:ring-mint text-[11px] text-ink flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight';

export function EffectsPanel() {
  const project = useProjectStore((s) => s.project)!;
  useEditor((s) => s.selection);
  const target = targetMediaLayer(project);
  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Transitions" hint="Drag onto a cut on the main track or onto the start/end of an overlay. Or click: adds to the cut nearest the playhead.">
        <div className="grid grid-cols-3 gap-2">
          {TRANSITIONS.map((t) => (
            <button key={t.type} type="button" draggable onDragStart={(e) => e.dataTransfer.setData(TRANSITION_DND, t.type)} onClick={() => applyTransition(t.type)} className={tile}>
              <Icons.Split size={13} />{t.label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Effects" hint="Drag onto a clip or overlay, or click to add to the selection. For a whole section, add an adjustment layer.">
        <div className="grid grid-cols-3 gap-2">
          {EFFECTS.map((f) => (
            <button key={f.type} type="button" draggable onDragStart={(e) => e.dataTransfer.setData(EFFECT_DND, f.type)} onClick={() => applyEffect(f.type)} className={tile}>
              <Icons.Sparkle size={13} />{f.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-soft h-8 text-xs" onClick={() => {
          const l = newAdjustLayer(ed().time, 3);
          update((p) => addLayer(p, l, 'overlay'));
          ed().select({ kind: 'layer', id: l.id });
        }}><Icons.Plus size={12} />Add adjustment layer (3 s)</button>
      </Section>
      <Section title="Motion" hint={target ? 'Applies to the selected overlay (replaces its keyframes).' : 'Select a photo or video overlay to animate it.'}>
        <div className="grid grid-cols-3 gap-2">
          {MOTION_PRESETS.map((m) => (
            <button key={m.id} type="button" disabled={!target} className={`${tile} disabled:opacity-40`}
              onClick={() => target && update((p) => ({ ...p, layers: (p.layers ?? []).map((x) => (x.id === target.id ? applyMotion(x as MediaLayer, m.id) : x)) }))}>
              <Icons.Diamond size={12} />{m.label}
            </button>
          ))}
        </div>
      </Section>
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
        <label className="flex items-center gap-2 text-xs text-muted">Volume
          <input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => setVol(Number(e.target.value))} className="flex-1" />
          <span className="tabular-nums w-9 text-right">{Math.round(vol * 100)}%</span>
        </label>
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
    stockStatus().then((k) => { setKeys(k); if (!k.pexels && k.pixabay) setProvider('pixabay'); }).catch(() => setKeys({ pexels: false, pixabay: false }));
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
      toast('Make captions first (Captions → Auto captions). B-roll ideas come from what you say.');
      return;
    }
    setSuggesting(true);
    try {
      const r = await suggestBroll(caps);
      update((p) => ({ ...p, markers: [...(p.markers ?? []).filter((m) => !m.id.startsWith('br-')), ...r.markers.map((m) => ({ id: `br-${uid('m')}`, time: m.time, label: m.label }))] }));
      toast(r.markers.length ? `Added ${r.markers.length} B-roll markers on the ruler${r.ai ? '' : ' (picked automatically: Ollama is not running)'}.` : 'No good B-roll moments found.', 'success');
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
                {m.thumbUrl ? <img src={m.thumbUrl} alt={m.name} className="w-full h-full object-cover" /> : <span className="text-[10px] p-1 block truncate">{m.name}</span>}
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
                {r.kind === 'video' && <span className="absolute left-1 bottom-1 text-[10px] bg-black/60 text-white px-1 rounded">{r.duration}s</span>}
                {busy === r.id && <span className="absolute inset-0 bg-black/50 flex items-center justify-center text-xs text-white">Adding…</span>}
              </button>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

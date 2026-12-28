// Layouts tab: B-roll layouts (with size controls) and saved "My layouts".

import { useState } from 'react';
import {
  cornerPosition, LAYOUT_ANIMS, MOTION_PRESETS, type MotionPreset, LAYOUT_SIZE, LAYOUTS, layoutPlan, layoutSize, resizeLayout,
  type Corner, type Edge, type LayoutId, type MediaLayer, type TransitionType,
} from '../../../shared/layers.ts';
import {
  applySavedLayout, buildLayout, frameAspect, saveLayoutFrom, updateLayer, withEntrance, withMotion, moveLayout, panelCentres, panelLabels, setPanelLabel } from '../lib/layerOps';
import { formatShort } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { getProject, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { MediaItem, Project } from '../types';
import { Icons, PanelGroup } from './ui';
import { mainClipAt } from './MainFrame';
import SliderField from './SliderField';

// Split layouts use this divider; each overlay's edge is then edited in Properties → Mask.
const EDGE: Edge['type'] = 'wave';
const EDGE_COLOR = '#e3191b';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);
const ed = () => useEditor.getState();
const toast = (text: string, kind: 'info' | 'error' | 'success' = 'info') => ed().toast({ kind, text });

/** The selected media layer, or the topmost one under the playhead (person cut-outs excluded). */
function targetMediaLayer(p: Project): MediaLayer | undefined {
  const { selection, time } = ed();
  const layers = p.layers ?? [];
  if (selection?.kind === 'layer') {
    const l = layers.find((x) => x.id === selection.id);
    if (l?.kind === 'media') return l.front ? undefined : l;
  }
  const order = (p.layerTracks ?? []).filter((t) => t.kind === 'overlay').map((t) => t.id);
  return layers
    .filter((l): l is MediaLayer => l.kind === 'media' && !l.front && time >= l.start && time < l.end)
    .sort((a, b) => order.indexOf(a.trackId) - order.indexOf(b.trackId))[0];
}

const Section = PanelGroup;

type Anim = TransitionType | 'none';
const ANIM_KEY = 'vs-layout-anim';
const loadAnim = (): Anim => {
  try { const v = localStorage.getItem(ANIM_KEY) as Anim | null; if (v && LAYOUT_ANIMS.some((a) => a.id === v)) return v; } catch { /* storage can be blocked */ }
  return 'zoomin';
};

/** Layouts whose icon is drawn from their real placements. */
const NEWER: LayoutId[] = ['top-card', 'bottom-card', 'center-card', 'strip', 'big-circle', 'tilt-card', 'phone', 'two-cards', 'three-columns', 'photo-pile', 'two-circles', 'tilt-columns', 'tilt-stack'];

function LayoutIcon({ id, edge }: { id: LayoutId; edge: Edge['type'] }) {
  const wave = 'M0 35 Q 7.5 31 15 35 T 30 35 T 45 35 T 60 35';
  const torn = 'M0 35 L6 33 L11 37 L17 34 L24 36 L30 33 L37 37 L43 34 L50 36 L56 33 L60 35';
  const divider = (y: number) => edge === 'wave' ? <path d={wave} transform={`translate(0 ${y - 35})`} fill="none" stroke="#e3191b" strokeWidth="2" />
    : edge === 'torn' ? <path d={torn} transform={`translate(0 ${y - 35})`} fill="none" stroke="#e3191b" strokeWidth="2" />
      : <line x1="0" x2="60" y1={y} y2={y} stroke="#e3191b" strokeWidth="2" />;
  const broll = '#7fd1b9';
  const person = (cx: number, cy: number, s = 1) => <><circle cx={cx} cy={cy} r={10 * s} fill="#5a5a66" /><rect x={cx - 12 * s} y={cy + 12 * s} width={24 * s} height={26 * s} rx={8 * s} fill="#5a5a66" /></>;
  return (
    <svg viewBox="0 0 60 106" className="w-full h-full" aria-hidden="true">
      <rect x="0" y="0" width="60" height="106" fill="#3a3a44" />
      {id !== 'frame' && id !== 'tilt-frame' && person(30, 58)}
      {id === 'full' && <rect width="60" height="106" fill={broll} />}
      {id === 'split-top' && <><rect width="60" height="37" fill={broll} />{divider(37)}</>}
      {id === 'split-bottom' && <><rect y="69" width="60" height="37" fill={broll} />{divider(69)}</>}
      {id === 'side' && <rect x="30" width="30" height="106" fill={broll} />}
      {id === 'pip-card' && <rect x="30" y="10" width="24" height="36" rx="4" fill={broll} stroke="#fff" strokeWidth="1.5" />}
      {id === 'pip-circle' && <circle cx="42" cy="24" r="13" fill={broll} stroke="#fff" strokeWidth="1.5" />}
      {id === 'split3' && <><rect width="60" height="35" fill={broll} />{divider(35)}<rect y="71" width="60" height="35" fill={broll} />{divider(71)}</>}
      {id === 'grid' && <><rect width="60" height="106" fill={broll} /><line x1="30" x2="30" y1="0" y2="106" stroke="#111" strokeWidth="2" /><line x1="0" x2="60" y1="53" y2="53" stroke="#111" strokeWidth="2" /></>}
      {id === 'frame' && <><rect width="60" height="106" fill="#55556a" /><rect x="5" y="9" width="50" height="88" rx="6" fill="#3a3a44" stroke="#fff" strokeWidth="1.5" />{person(30, 44, 0.9)}</>}
      {id === 'tilt-frame' && <><rect width="60" height="106" fill="#55556a" /><g transform="rotate(2 30 53)"><rect x="6" y="21" width="48" height="64" rx="3" fill="#3a3a44" stroke="#111" strokeWidth="1.5" />{person(30, 46, 0.8)}</g></>}
      {id === 'wave-pro' && <><rect width="60" height="42" fill={broll} /><path d={wave} transform="translate(0 7)" fill="none" stroke="#e3191b" strokeWidth="2.5" /></>}
      {id === 'gold-wave' && <><rect y="64" width="60" height="42" fill={broll} /><path d={wave} transform="translate(0 29)" fill="none" stroke="#f5b700" strokeWidth="2.5" /></>}
      {id === 'torn' && <><rect width="60" height="42" fill={broll} /><path d={torn} transform="translate(0 7)" fill="none" stroke="#f4efe6" strokeWidth="2.5" /></>}
      {id === 'polaroid' && <rect x="8" y="12" width="44" height="36" rx="2" fill={broll} stroke="#fff" strokeWidth="3" transform="rotate(-4 30 30)" />}
      {NEWER.includes(id) && layoutPlan(id, 'straight', '#e3191b', 9 / 16).broll.map(({ transform: t, mask }, i) => (
        mask?.shape === 'circle'
          ? <circle key={i} cx={t.x * 60} cy={t.y * 106} r={t.w * 30} fill={broll} stroke="#fff" strokeWidth="1.5" />
          : <rect key={i} x={(t.x - t.w / 2) * 60} y={(t.y - t.h / 2) * 106} width={t.w * 60} height={t.h * 106} rx={mask?.shape === 'round' ? 4 : 0} fill={broll} stroke="#fff" strokeWidth="1.5" transform={`rotate(${t.rotation} ${t.x * 60} ${t.y * 106})`} />
      ))}
      {id === 'reveal' && <><rect width="60" height="106" fill={broll} /><circle cx="30" cy="80" r="19" fill="#3a3a44" stroke="#fff" strokeWidth="1.5" />{person(30, 74, 0.6)}</>}
    </svg>
  );
}

type Picking = { id: LayoutId; need: number; picked: MediaItem[]; target?: MediaLayer } | { saved: string; need: 1; picked: MediaItem[] };

export function LayoutsPanel() {
  const project = useProjectStore((s) => s.project)!;
  useEditor((s) => s.selection);
  useEditor((s) => s.time);
  const myLayouts = useSettings((s) => s.myLayouts);
  const edge = EDGE;
  const color = EDGE_COLOR;
  const [picking, setPicking] = useState<Picking | null>(null);
  const [anim, setAnimState] = useState<Anim>(loadAnim);
  const [motion, setMotionState] = useState<MotionPreset | 'none'>('none');
  const [saveName, setSaveName] = useState('');
  const mainClip = mainClipAt(project, ed().time);
  const target = targetMediaLayer(project);
  const visual = project.media.filter((m) => m.kind !== 'audio' && !(m as { cutoutOf?: string }).cutoutOf);
  const aspect = frameAspect(project.ratio);

  const build = (id: LayoutId, media: MediaItem[], tgt?: MediaLayer) => {
    let res: ReturnType<typeof buildLayout> | null = null;
    update((p) => { res = buildLayout(p, id, { start: ed().time, media, target: tgt, edge, color }); return withMotion(withEntrance(res.project, res.layerIds, anim), res.layerIds, motion); });
    const r = res as ReturnType<typeof buildLayout> | null;
    if (r?.layerIds.length) ed().select({ kind: 'layer', id: r.layerIds[r.layerIds.length - 1] });
    if (r?.missingSpeaker) toast('Move the playhead onto the main video: this layout shows the speaker from it.', 'error');
    setPicking(null);
  };

  /** Choose how layouts appear. Also re-animates the selected layout clip, so the effect is visible straight away. */
  const setAnim = (a: Anim) => {
    setAnimState(a);
    try { localStorage.setItem(ANIM_KEY, a); } catch { /* storage can be blocked */ }
    const cur = targetMediaLayer(getProject()!);
    if (cur?.layout) update((p) => withEntrance(p, [cur.id], a));
  };

  /** Choose how layouts keep moving. Also changes the selected layout clip. */
  const setMotion = (m: MotionPreset | 'none') => {
    setMotionState(m);
    const cur = targetMediaLayer(getProject()!);
    if (cur?.layout) update((p) => withMotion(p, [cur.id], m));
  };

  const apply = (id: LayoutId) => {
    const plan = layoutPlan(id, edge, color, aspect);
    // Frame card only uses the speaker; the other layouts fill their first slot with the selected overlay.
    const tgt = plan.broll.length ? targetMediaLayer(getProject()!) : undefined;
    const need = plan.broll.length - (tgt ? 1 : 0);
    if (need <= 0) build(id, [], tgt);
    else setPicking({ id, need, picked: [], target: tgt });
  };

  const pick = (m: MediaItem) => {
    if (!picking) return;
    const picked = [...picking.picked, m];
    if (picked.length < picking.need) { setPicking({ ...picking, picked }); return; }
    if ('saved' in picking) {
      const s = useSettings.getState().myLayouts.find((x) => x.id === picking.saved);
      if (s) placeSaved(s.id, m);
      setPicking(null);
      return;
    }
    build(picking.id, picked, picking.target);
  };

  const placeSaved = (savedId: string, m?: MediaItem) => {
    const s = useSettings.getState().myLayouts.find((x) => x.id === savedId);
    if (!s) return;
    const p = getProject()!;
    const tgt = targetMediaLayer(p);
    if (tgt) {
      update((q) => updateLayer(q, tgt.id, (l) => applySavedLayout(l as MediaLayer, s)));
      ed().select({ kind: 'layer', id: tgt.id });
    } else if (m) {
      let id = '';
      update((q) => {
        const r = buildLayout(q, 'full', { start: ed().time, media: [m] });
        id = r.layerIds[0];
        return updateLayer(r.project, id, (l) => applySavedLayout(l as MediaLayer, s));
      });
      if (id) ed().select({ kind: 'layer', id });
    } else setPicking({ saved: savedId, need: 1, picked: [] });
  };

  const pickLabel = picking && ('saved' in picking ? myLayouts.find((x) => x.id === picking.saved)?.name ?? 'My layout' : LAYOUTS.find((l) => l.id === picking.id)!.label);
  const sizeLim = target?.layout ? LAYOUT_SIZE[target.layout] : undefined;
  const isPip = target?.layout === 'pip-card' || target?.layout === 'pip-circle';
  const setTarget = (fn: (l: MediaLayer) => MediaLayer) => target && update((p) => updateLayer(p, target.id, (l) => moveLayout(l as MediaLayer, fn)));

  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Animation" hint="How a layout appears when you apply it. Picking one also changes the selected layout clip. Change it per clip later in Properties.">
        <div role="radiogroup" aria-label="Layout animation" className="grid grid-cols-4 gap-1">
          {LAYOUT_ANIMS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={anim === a.id} onClick={() => setAnim(a.id)}
              className={`h-8 px-1 rounded-md text-[11px] truncate ${anim === a.id ? 'bg-sel text-mint font-semibold' : 'bg-raised hover:bg-hover text-muted hover:text-ink'}`}>{a.label}</button>
          ))}
        </div>
      </Section>

      <Section title="Motion" hint="Keeps the layout moving while it is on screen. Picking one also changes the selected layout clip.">
        <div role="radiogroup" aria-label="Layout motion" className="grid grid-cols-4 gap-1">
          {[{ id: 'none' as const, label: 'None' }, ...MOTION_PRESETS].map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={motion === m.id} title={m.label} onClick={() => setMotion(m.id)}
              className={`h-8 px-1 rounded-md text-[11px] truncate ${motion === m.id ? 'bg-sel text-mint font-semibold' : 'bg-raised hover:bg-hover text-muted hover:text-ink'}`}>{m.label}</button>
          ))}
        </div>
      </Section>

      <Section title="Layouts" hint={target ? 'Click a layout to apply it to the selected overlay.' : 'Click a layout, then pick the B-roll photos or videos to show with it.'}>
        <div className="grid grid-cols-3 gap-2">
          {LAYOUTS.map((l) => {
            const on = !!picking && !('saved' in picking) && picking.id === l.id;
            return (
              <button key={l.id} type="button" onClick={() => apply(l.id)} title={l.label}
                className={`flex flex-col gap-1 text-[11px] ${on ? 'text-mint' : 'text-muted hover:text-ink'}`}>
                <span className={`aspect-[9/16] rounded-md overflow-hidden ring-1 ${on ? 'ring-2 ring-mint' : 'ring-line2 hover:ring-mint'}`}><LayoutIcon id={l.id} edge={edge} /></span>
                <span className="truncate">{l.label}</span>
              </button>
            );
          })}
        </div>
      </Section>

      {picking && (
        <Section title={`Pick B-roll${picking.need > 1 ? ` ${picking.picked.length + 1} of ${picking.need}` : ''}`} hint={`For ${pickLabel} at ${formatShort(ed().time)}`}>
          {visual.length === 0 ? <p className="m-0 text-muted text-xs">Import a photo or video in the Media tab first.</p> : (
            <div className="grid grid-cols-3 gap-2">
              {visual.map((m) => (
                <button key={m.id} type="button" onClick={() => pick(m)} title={m.name}
                  className="aspect-square rounded-md overflow-hidden bg-raised ring-1 ring-line2 hover:ring-mint">
                  {m.thumbUrl ? <img src={m.thumbUrl} alt={m.name} className="w-full h-full object-cover" /> : <span className="text-[11px] p-1 block truncate">{m.name}</span>}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="btn-soft h-8 text-xs" onClick={() => setPicking(null)}>Cancel</button>
        </Section>
      )}

      {target && panelCentres(target) && (
        <Section title="Panel labels" hint="A short name on each half, like Bombay and Delhi. Leave empty for none.">
          <div key={target.id} className="grid grid-cols-2 gap-1">
            {panelLabels(project, target.id).map((word, i) => {
              const name = target.layout === 'side' ? ['Left', 'Right'][i] : ['Top', 'Bottom'][i];
              return (
                <input key={`${i}:${word}`} className="h-8 min-w-0 rounded-md bg-field px-2 text-xs" aria-label={`${name} panel label`} placeholder={`${name} label`} defaultValue={word}
                  onBlur={(e) => { const v = e.target.value; if (v !== word) update((p) => setPanelLabel(p, target.id, i, v)); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
              );
            })}
          </div>
        </Section>
      )}

      {target && sizeLim && (
        <Section title="Layout size" hint={isPip ? 'Drag the PiP on the video to move it, or jump to a corner.' : 'Changes how much of the frame the B-roll takes.'}>
          <SliderField label={sizeLim.label} text={sizeLim.label} textClass="text-xs text-muted w-24 shrink-0" min={sizeLim.min} max={sizeLim.max} step={0.01} unit="%" scale={100}
            value={layoutSize(target.transform, target.layout!) ?? sizeLim.def}
            onChange={(v) => setTarget((l) => ({ ...l, transform: resizeLayout(l.transform, l.layout!, v, aspect) }))} />
          {isPip && (
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Move to corner">
              {([['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']] as [Corner, string][]).map(([c, label]) => (
                <button key={c} type="button" className="h-7 rounded-md bg-raised hover:bg-hover text-[11px]" onClick={() => setTarget((l) => ({ ...l, transform: cornerPosition(l.transform, c) }))}>{label}</button>
              ))}
            </div>
          )}
        </Section>
      )}

      <p className="m-0 text-faint text-[11px] leading-snug">
        Select the{' '}
        {mainClip
          ? <button type="button" className="text-mint underline hover:text-ink" onClick={() => ed().select({ kind: 'video', id: mainClip.id })}>main video</button>
          : 'main video'}
        {' '}to zoom or move the person (Properties → Frame). Select an overlay to change its edge (Properties → Mask).
      </p>

      <Section title="My layouts" hint={target ? 'Save the selected overlay’s size, position and shape to reuse it in any project.' : 'Select an overlay to save its layout. Click a saved layout to use it.'}>
        {target && (
          <form className="flex gap-1" onSubmit={(e) => {
            e.preventDefault();
            useSettings.getState().saveMyLayout(saveLayoutFrom(target, saveName || `My layout ${myLayouts.length + 1}`));
            setSaveName('');
            toast('Layout saved to My layouts.', 'success');
          }}>
            <input aria-label="Layout name" placeholder={`My layout ${myLayouts.length + 1}`} value={saveName} onChange={(e) => setSaveName(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised border border-line2 text-xs" />
            <button type="submit" className="btn-soft h-8 text-xs">Save layout</button>
          </form>
        )}
        {myLayouts.length === 0 ? <p className="m-0 text-faint text-[11px]">No saved layouts yet.</p> : (
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {myLayouts.map((s) => (
              <li key={s.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised hover:bg-hover text-xs text-left truncate" onClick={() => placeSaved(s.id)} title={`Use ${s.name}`}>{s.name}</button>
                <button type="button" aria-label={`Delete ${s.name}`} className="w-8 h-8 rounded-md bg-raised hover:bg-hover flex items-center justify-center" onClick={() => useSettings.getState().deleteMyLayout(s.id)}><Icons.Trash size={13} /></button>
              </li>
            ))}
          </ul>
        )}
      </Section>

    </div>
  );
}

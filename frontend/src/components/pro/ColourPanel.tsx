// Colour tab: basic correction (colour and light), creative look and curves, laid out like a grading panel.
// Everything is stored as ordinary effects, so preview and export already agree.

import { FILTERS, type Adjust } from '../../../../shared/filters.ts';
import { newEffect, type Effect, type EffectType } from '../../../../shared/layers.ts';
import { targetName } from '../../lib/itemFx';
import { beginGesture, endGesture, useProjectStore } from '../../store/projectStore';
import type { Project } from '../../types';
import CurvesEditor from '../CurvesEditor';
import { importLut } from '../StoryPanels';
import { Section } from '../ui';
import Scrub from './Scrub';
import { useTarget } from './useTarget';

type Row = { key: keyof Adjust; label: string; track?: string; base?: number; min?: number };
const COLOUR: Row[] = [
  { key: 'temperature', label: 'Temperature', track: 'linear-gradient(90deg,#2b7fd4,#8a8a8a,#e08a2b)' },
  { key: 'tint', label: 'Tint', track: 'linear-gradient(90deg,#2fd43a,#8a8a8a,#d42fd0)' },
  { key: 'saturation', label: 'Saturation', base: 100 },
  { key: 'vibrance', label: 'Vibrance' },
];
const LIGHT: Row[] = [
  { key: 'exposure', label: 'Exposure' }, { key: 'contrast', label: 'Contrast' }, { key: 'highlights', label: 'Highlights' },
  { key: 'shadows', label: 'Shadows' }, { key: 'whites', label: 'Whites' }, { key: 'blacks', label: 'Blacks' }, { key: 'fade', label: 'Fade', min: 0 },
];

export default function ColourPanel() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const target = useTarget();
  if (!target) return <p className="m-0 p-6 text-center text-muted">Add a video to grade its colour.</p>;
  const effects: Effect[] = (target.kind === 'clip'
    ? project.videoTrack.find((c) => c.id === target.id)?.effects
    : (project.layers?.find((l) => l.id === target.id) as { effects?: Effect[] } | undefined)?.effects) ?? [];

  const save = (fix: (e: Effect[]) => Effect[]) => update((p: Project) => (target.kind === 'clip'
    ? { ...p, videoTrack: p.videoTrack.map((c) => (c.id === target.id ? { ...c, effects: fix(c.effects ?? []) } : c)) }
    : { ...p, layers: (p.layers ?? []).map((l) => (l.id === target.id && l.kind !== 'sfx' ? { ...l, effects: fix(l.effects ?? []) } : l)) }));
  /** Set (or drop, with null) one effect of a type. */
  const put = (type: EffectType, patch: Partial<Effect> | null) => save((list) => {
    if (!patch) return list.filter((e) => e.type !== type);
    const old = list.find((e) => e.type === type);
    return old ? list.map((e) => (e === old ? { ...e, ...patch } : e)) : [...list, { ...newEffect(type), ...patch }];
  });

  const adjust = effects.find((e) => e.type === 'adjust')?.adjust ?? {};
  const filter = effects.find((e) => e.type === 'filter');
  const lut = effects.find((e) => e.type === 'lut');
  const curves = effects.find((e) => e.type === 'curves');
  const setAdjust = (key: keyof Adjust, v: number) => {
    const next: Adjust = { ...adjust, [key]: v };
    if (!v) delete next[key];
    put('adjust', Object.keys(next).length ? { amount: 1, adjust: next } : null);
  };
  const slider = ({ key, label, track, base = 0, min = -1 }: Row) => {
    const v = adjust[key] ?? 0;
    const shown = base + v * 100;
    const lo = base + min * 100;
    const set = (n: number) => setAdjust(key, Math.round(n - base) / 100);
    return (
      <div key={key} className="grid grid-cols-[84px_minmax(0,1fr)_52px] items-center gap-2 min-h-7">
        <span className="prop-label">{label}</span>
        <input type="range" aria-label={label} min={lo} max={base + 100} step={1} value={shown} onPointerDown={beginGesture} onPointerUp={endGesture}
          onDoubleClick={() => setAdjust(key, 0)} onChange={(e) => set(Number(e.target.value))}
          className={`grade-range w-full ${track ? '' : 'plain'}`} style={track ? { background: track } : undefined} />
        <Scrub label={`${label} value`} min={lo} max={base + 100} digits={1} value={shown} onChange={set} />
      </div>
    );
  };
  const field = 'h-8 rounded-md bg-field px-2 text-[12px] flex-1 min-w-0';

  return (
    <div className="p-3 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 min-w-0 truncate text-[12px] text-muted">Colour · <span className="text-ink">{targetName(project, target)}</span></span>
        <button type="button" className="btn-soft h-7 px-3 text-xs" disabled={!adjust || (!Object.keys(adjust).length && !filter && !lut && !curves)}
          onClick={() => save((list) => list.filter((e) => !['adjust', 'filter', 'lut', 'curves'].includes(e.type)))}>Reset</button>
      </div>
      <Section id="colour.basic" title="Basic correction" defaultOpen help="Fix the colour and light of the selected clip. You can import a LUT file here too. Reset puts everything back.">
        <div className="flex items-center gap-2">
          <span className="prop-label w-[84px] shrink-0">Input LUT</span>
          <label className="btn-soft h-8 px-3 text-xs cursor-pointer flex-1 min-w-0">
            <span className="truncate">{lut?.lut?.name ?? 'Import .cube…'}</span>
            <input type="file" accept=".cube" className="sr-only" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importLut(file);
            }} />
          </label>
          {lut && <button type="button" aria-label="Remove LUT" className="btn-icon w-7 h-7" onClick={() => put('lut', null)}>×</button>}
        </div>
        <h4 className="m-0 mt-1 text-[12px] font-semibold">Colour</h4>
        {COLOUR.map(slider)}
        <h4 className="m-0 mt-1 text-[12px] font-semibold">Light</h4>
        {LIGHT.map(slider)}
      </Section>
      <Section id="colour.creative" title="Creative" help="Pick a colour look and set how strong it is. It shows in the preview and in the export.">
        <div className="flex items-center gap-2">
          <span className="prop-label w-[84px] shrink-0">Look</span>
          <select aria-label="Look" className={field} value={filter?.look ?? ''} onChange={(e) => put('filter', e.target.value ? { amount: 1, look: e.target.value } : null)}>
            <option value="">None</option>
            {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
        {filter && (
          <div className="grid grid-cols-[84px_minmax(0,1fr)_52px] items-center gap-2">
            <span className="prop-label">Intensity</span>
            <input type="range" aria-label="Look intensity" min={0} max={100} value={filter.amount * 100} onPointerDown={beginGesture} onPointerUp={endGesture}
              onChange={(e) => put('filter', { amount: Number(e.target.value) / 100 })} className="grade-range plain w-full" />
            <Scrub label="Look intensity value" min={0} max={100} value={filter.amount * 100} onChange={(v) => put('filter', { amount: v / 100 })} />
          </div>
        )}
      </Section>
      <Section id="colour.curves" title="Curves" help="Drag the line to change brightness and contrast in detail. Click the line to add a point.">
        <CurvesEditor curves={curves?.curves ?? {}} onChange={(c) => put('curves', { amount: 1, curves: c })} />
      </Section>
    </div>
  );
}

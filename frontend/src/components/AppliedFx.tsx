// Properties panel section: "Animations & effects on this item" with a visible
// Remove button per item, "Remove all" at the bottom, and a one-line empty state that links to the Effects tab.

import { EFFECTS, type Effect } from '../../../shared/layers.ts';
import { ADJUST_SLIDERS } from '../../../shared/filters.ts';
import { appliedItems, effectsToAllClips, effectsToWholeVideo, removeFx, type FxTarget } from '../lib/itemFx';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { Project } from '../types';
import CurvesEditor from './CurvesEditor';
import SliderField from './SliderField';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);

function setEffect(t: FxTarget, type: Effect['type'], patch: Partial<Effect>) {
  const fix = (effects?: Effect[]) => (effects ?? []).map((e) => (e.type === type ? { ...e, ...patch } : e));
  update((p) => (t.kind === 'clip'
    ? { ...p, videoTrack: p.videoTrack.map((c) => (c.id === t.id ? { ...c, effects: fix(c.effects) } : c)) }
    : { ...p, layers: (p.layers ?? []).map((l) => (l.id === t.id && l.kind !== 'sfx' ? { ...l, effects: fix(l.effects) } : l)) }));
}

const removeBtn = 'h-7 px-2 rounded-md text-xs bg-field hover:bg-[#2a1a1d] hover:text-[#ffb4b4] text-ink shrink-0';

export default function AppliedFx({ target }: { target: FxTarget }) {
  const project = useProjectStore((s) => s.project)!;
  const items = appliedItems(project, target);
  const effects: Effect[] = (target.kind === 'clip'
    ? project.videoTrack.find((c) => c.id === target.id)?.effects
    : (project.layers?.find((l) => l.id === target.id) as { effects?: Effect[] } | undefined)?.effects) ?? [];
  return (
    <section aria-label="Animations & effects on this item" className="flex flex-col gap-2">
      <div className="flex items-center gap-2 min-h-7">
        <h3 className="sec-head flex-1">Applied effects{items.length ? ` (${items.length})` : ''}</h3>
        {items.length === 0 && (
          <button type="button" className="text-xs text-mint hover:underline" onClick={() => useEditor.getState().set({ panel: 'effects' })}>Browse effects</button>
        )}
      </div>
      {items.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-col gap-1">
          {items.map((a) => {
            const fx = a.effect ? effects.find((e) => e.type === a.effect) : undefined;
            const def = a.effect ? EFFECTS.find((e) => e.type === a.effect) : undefined;
            return (
              <li key={a.key} className="flex flex-col gap-1 rounded-md bg-raised px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 text-xs truncate" title={a.label}>{a.label}</span>
                  <button type="button" aria-label={`Remove ${a.name}`} className={removeBtn} onClick={() => removeFx(target, [a.key], a.name)}
                    title={a.kind === 'motion' ? 'Remove puts the item back where it was before the motion' : undefined}>Remove</button>
                </div>
                {fx && (
                  <div className="flex items-center gap-2">
                    {fx.type === 'temperature' ? (
                      <SliderField className="flex-1" label="Temperature (cool − / warm +)" min={-1} max={1} step={0.05} scale={100} value={(fx.amount - 0.5) * 2}
                        onChange={(v) => setEffect(target, fx.type, { amount: v / 2 + 0.5 })} />
                    ) : (
                      <SliderField className="flex-1" label={`${def?.label ?? fx.type} amount`} min={0} max={1} step={0.05} unit="%" scale={100} value={fx.amount}
                        onChange={(v) => setEffect(target, fx.type, { amount: v })} />
                    )}
                    {fx.color !== undefined && (
                      <input type="color" aria-label="Effect colour" value={fx.color} onChange={(e) => setEffect(target, fx.type, { color: e.target.value })} className="w-7 h-6 rounded bg-transparent shrink-0" />
                    )}
                  </div>
                )}
                {fx?.type === 'lut' && fx.lut && <p className="m-0 text-[11px] text-muted truncate">{fx.lut.name}</p>}
                {fx?.type === 'adjust' && ADJUST_SLIDERS.map((a) => (
                  <SliderField key={a.key} label={a.label} text={a.label} textClass="text-[11px] text-muted w-20 shrink-0" min={a.min} max={1} step={0.05} scale={100} value={fx.adjust?.[a.key] ?? 0}
                    onChange={(v) => setEffect(target, 'adjust', { adjust: { ...fx.adjust, [a.key]: v } })} />
                ))}
                {fx?.type === 'curves' && <CurvesEditor curves={fx.curves ?? {}} onChange={(curves) => setEffect(target, 'curves', { curves })} />}
              </li>
            );
          })}
        </ul>
      )}
      {effects.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <button type="button" className="btn-soft h-7 px-2 text-xs" onClick={() => update((p) => effectsToAllClips(p, target))}>Apply to all clips</button>
          <button type="button" className="btn-soft h-7 px-2 text-xs" title="Moves the effects to an adjustment layer over the whole video"
            onClick={() => update((p) => effectsToWholeVideo(p, target))}>Whole video</button>
          <button type="button" className="btn-soft h-7 px-2 text-xs" onClick={() => {
            const s = useSettings.getState();
            const name = `My filter ${s.myFilters.reduce((n, f) => Math.max(n, Number(f.name.split(' ').pop()) || 0), 0) + 1}`;
            s.saveMyFilter(name, effects);
            useEditor.getState().toast({ kind: 'success', text: `Saved as “${name}” (Effects tab).` });
          }}>Save as my filter</button>
        </div>
      )}
      {items.length >= 2 && (
        <button type="button" className="btn-soft h-7 text-xs !text-[#ffb4b4] hover:!bg-[#2a1a1d]" onClick={() => removeFx(target, items.map((a) => a.key), `${items.length} animations and effects`)}>Remove all</button>
      )}
    </section>
  );
}

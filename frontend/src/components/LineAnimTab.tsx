// Animation tab of a stacked caption: presets, then a card per line with its own In (preset chips + More…, duration,
// delay) and, under "More options", Out and Loop. Every change is one undo step (slider drags are grouped) and, with
// "Auto-preview changes" on, plays the caption once (the paused preview shows every line fully).
// SplitToLinesCard: shown for a non-stacked caption — one click turns it into lines (look kept) and shows the cards.

import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { undo, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import {
  DELAY_MAX, DRIFT_DEFAULT, DRIFT_DIRS, DRIFT_SPEED_MAX, DRIFT_ZOOM_MAX, DUR_MAX, DUR_MIN, LINE_ANIM_PRESETS, LINE_FADE, LINE_IN_TYPES, LINE_LOOP_TYPES, LINE_OUT_TYPES,
  PUSH_AMOUNT_MAX, PUSH_DEFAULT, PUSH_DUR_MAX, PUSH_DUR_MIN, loopDefaults, type DriftDir, type LineInType, type LineLoop, type LineLoopType, type LineOutType,
} from '../../../shared/lineAnim.ts';
import { lineText } from '../../../shared/stack.ts';
import { applyAnimPreset, applyLineAnimToAll, presetOf, sameForAllLines, setLineAnim, type LineAnimPatch } from '../lib/lineAnimOps';
import { lineByLine, lineByLineAll } from '../lib/stackOps';
import { previewCaption } from '../lib/previewRange';
import type { Caption } from '../types';
import SliderField from './SliderField';
import { FieldRow, Help, Section } from './ui';

const field = 'h-8 rounded-md bg-field border border-line px-2 text-[13px] text-ink min-w-0 flex-1 w-full';
const clampDur = (d: number) => Math.max(DUR_MIN, Math.min(DUR_MAX, +d.toFixed(2)));
/** Big In chips (the rest are in "More…"). */
export const IN_CHIPS: [LineInType, string, string][] = [
  ['none', 'None', '∅'], ['pop', 'Pop', '✦'], ['fade', 'Fade', '◐'], ['slideUp', 'Slide up', '↑'], ['typewriter', 'Typewriter', '⌨'], ['drop', 'Drop', '↓'],
];
const MORE_IN = LINE_IN_TYPES.filter(([v]) => !IN_CHIPS.some((c) => c[0] === v));

/** Non-stacked caption: "Animate each line separately" -> "Show line by line (keep this style)" in one undo step. */
export function SplitToLinesCard({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const update = useProjectStore((s) => s.update);
  const ratio = useProjectStore((s) => s.project!.ratio);
  const ed = useEditor((s) => s.set);
  const toast = useEditor((s) => s.toast);
  return (
    <div role="group" aria-label="Animate each line separately" className="flex flex-col gap-2">
      <button type="button" className="btn-primary h-8 text-xs" title="Splits this caption into lines (same look) so every line gets its own entrance, exit and loop"
        onClick={() => { updateCaption(cap.id, (c) => lineByLine(c, ratio)); ed({ lineIndex: 0 }); }}>Split into lines and animate</button>
      <button type="button" className="btn-soft h-8 text-xs" title="Every caption keeps its own style and is split into lines (one undo step)"
        onClick={() => {
          update((p) => lineByLineAll(p));
          ed({ lineIndex: 0 });
          toast({ kind: 'success', text: 'Every caption is now split into lines', action: { label: 'Undo', run: () => undo() } });
        }}>Split all captions</button>
    </div>
  );
}

export default function LineAnimTab({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const update = useProjectStore((s) => s.update);
  const lineIndex = useEditor((s) => s.lineIndex);
  const ed = useEditor((s) => s.set);
  const toast = useEditor((s) => s.toast);
  const autoPreview = useSettings((s) => s.autoPreview);
  const [same, setSame] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lines = cap.lines ?? [];
  const open = Math.max(0, Math.min(lineIndex, lines.length - 1));
  const preset = presetOf(cap);
  // Debounced so a slider drag plays once, after it settles.
  const schedulePreview = () => {
    if (!useSettings.getState().autoPreview) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => previewCaption(cap.start, cap.end), 250);
  };
  const edit = (fn: (c: Caption) => Caption) => { updateCaption(cap.id, fn); schedulePreview(); };
  const patch = (i: number, p: LineAnimPatch) => edit((c) => setLineAnim(c, i, p, same));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary h-8 flex-1 min-w-0 text-xs"
          onClick={() => previewCaption(cap.start, cap.end)}>▶ Preview</button>
        <label className="flex items-center gap-1.5 text-xs text-muted whitespace-nowrap" title="Play this caption once after every animation change">
          <input type="checkbox" checked={autoPreview} onChange={(e) => useSettings.setState({ autoPreview: e.target.checked })} />
          Auto-preview
        </label>
        <Help text="Each line has its own entrance, exit and loop. The paused preview shows every line fully; changes play once." />
      </div>
      <span className="sec-head">Presets</span>
      <div role="group" aria-label="Animation presets" className="flex flex-wrap gap-1 -mt-1">
        {LINE_ANIM_PRESETS.map((pr) => (
          <button key={pr.id} type="button" aria-pressed={preset === pr.id} onClick={() => edit((c) => applyAnimPreset(c, pr.id))}
            className={`h-7 px-2 rounded-md text-xs ${preset === pr.id ? 'bg-sel text-mint' : 'bg-field hover:bg-hover text-ink'}`}>{pr.label}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[13px]" title="Changes on one line apply to every line of this caption">
        <input type="checkbox" checked={same} onChange={(e) => {
          setSame(e.target.checked);
          if (e.target.checked) edit((c) => sameForAllLines(c, open));
        }} />
        Same for all lines
      </label>
      {lines.map((l, i) => {
        const a = l.anim;
        const inType: LineInType = a?.in?.type ?? (cap.lineIn?.type === 'pop' ? 'pop' : 'fade');
        const inDur = a?.in?.duration ?? cap.lineIn?.duration ?? LINE_FADE;
        const delay = a?.in?.delay ? { delay: a.in.delay } : {};
        const isOpen = i === open;
        const pickIn = (v: LineInType) => patch(i, { in: { type: v, duration: clampDur(inDur), ...delay } });
        return (
          <div key={i} role="group" aria-label={`Line ${i + 1} animation`} className={`rounded-lg border p-2 flex flex-col gap-2 ${isOpen ? 'border-mint' : 'border-line'}`}>
            <button type="button" aria-expanded={isOpen} onClick={() => ed({ lineIndex: i })} className="flex items-baseline gap-2 text-left min-w-0">
              <span className="text-xs font-semibold shrink-0">Line {i + 1}</span>
              <span className="text-xs text-muted truncate flex-1">{lineText(l) || '—'}</span>
              {!isOpen && <span className="text-[11px] text-faint shrink-0">{LINE_IN_TYPES.find((x) => x[0] === inType)?.[1]}</span>}
            </button>
            {isOpen && (
              <>
                <div role="group" aria-label={`Line ${i + 1} entrance`} className="grid grid-cols-3 gap-1">
                  {IN_CHIPS.map(([v, label, icon]) => (
                    <button key={v} type="button" aria-pressed={inType === v} onClick={() => pickIn(v)}
                      className={`h-12 rounded-md flex flex-col items-center justify-center gap-0.5 text-[11px] ${inType === v ? 'bg-sel text-mint ring-1 ring-mint' : 'bg-field hover:bg-hover text-ink'}`}>
                      <span aria-hidden="true" className="text-base leading-none">{icon}</span>{label}
                    </button>
                  ))}
                </div>
                <FieldRow label="Other">
                  <select aria-label="More entrances" className={field} value={MORE_IN.some((x) => x[0] === inType) ? inType : ''}
                    onChange={(e) => e.target.value && pickIn(e.target.value as LineInType)}>
                    <option value="">Choose…</option>
                    {MORE_IN.map(([v, lb]) => <option key={v} value={v}>{lb}</option>)}
                  </select>
                </FieldRow>
                {inType !== 'none' && (
                  <Range label="In duration" min={DUR_MIN} max={DUR_MAX} step={0.05} value={clampDur(inDur)}
                    onChange={(v) => patch(i, { in: { type: inType, duration: v, ...delay } })} />
                )}
                <Range label="Delay" min={0} max={DELAY_MAX} step={0.05} value={a?.in?.delay ?? 0}
                  onChange={(v) => patch(i, { in: { type: inType, duration: clampDur(inDur), ...(v ? { delay: v } : {}) } })} />
                <Section id="lineanim.exitloop" title="Exit & loop">
                  <div className="flex flex-col gap-2">
                    <Pick label="Out" value={a?.out?.type ?? 'none'} items={LINE_OUT_TYPES}
                      onPick={(v: LineOutType) => patch(i, { out: v === 'none' ? null : { type: v, duration: a?.out?.duration ?? 0.2 } })} />
                    {a?.out && a.out.type !== 'none' && (
                      <Range label="Out duration" min={DUR_MIN} max={DUR_MAX} step={0.05} value={a.out.duration}
                        onChange={(v) => patch(i, { out: { type: a.out!.type, duration: v } })} />
                    )}
                    <Pick label="Loop" value={a?.loop?.type ?? 'none'} items={LINE_LOOP_TYPES}
                      onPick={(v: LineLoopType) => patch(i, { loop: v === 'none' ? null : loopDefaults(v) })} />
                    {a?.loop?.type === 'drift' && (() => {
                      const lp = a.loop;
                      const set = (q: Partial<LineLoop>) => patch(i, { loop: { ...lp, ...q } });
                      return (
                        <>
                          <Pick label="Direction" value={lp.dir ?? DRIFT_DEFAULT.dir} items={DRIFT_DIRS} onPick={(v: DriftDir) => set({ dir: v })} />
                          <Range label="Speed" unit="px/s" digits={0} min={0} max={DRIFT_SPEED_MAX} step={1} value={lp.speed ?? DRIFT_DEFAULT.speed} onChange={(v) => set({ speed: v })} />
                          <Range label="Zoom" unit="%/s" digits={1} min={-DRIFT_ZOOM_MAX} max={DRIFT_ZOOM_MAX} step={0.5} value={lp.zoom ?? DRIFT_DEFAULT.zoom} onChange={(v) => set({ zoom: v })} />
                        </>
                      );
                    })()}
                    {a?.loop?.type === 'push' && (() => {
                      const lp = a.loop;
                      const set = (q: Partial<LineLoop>) => patch(i, { loop: { ...lp, ...q } });
                      return (
                        <>
                          <Range label="Zoom" unit="%" digits={0} min={-PUSH_AMOUNT_MAX} max={PUSH_AMOUNT_MAX} step={1} value={lp.amount ?? PUSH_DEFAULT.amount} onChange={(v) => set({ amount: v })} />
                          <Range label="Push time" min={PUSH_DUR_MIN} max={PUSH_DUR_MAX} step={0.05} value={lp.duration ?? PUSH_DEFAULT.duration} onChange={(v) => set({ duration: v })} />
                        </>
                      );
                    })()}
                  </div>
                </Section>
              </>
            )}
          </div>
        );
      })}
      <button type="button" className="btn-soft h-8 w-full text-xs" title="Copy these line animations to every stacked caption (line by role, else by position)"
        onClick={() => {
          update((p) => applyLineAnimToAll(p, cap.id));
          toast({ kind: 'success', text: 'Line animations applied to all stacked captions', action: { label: 'Undo', run: () => undo() } });
        }}>Apply to all captions</button>
    </div>
  );
}

function Pick<T extends string>({ label, value, items, onPick }: { label: string; value: T; items: [T, string][]; onPick: (v: T) => void }) {
  return (
    <FieldRow label={label}>
      <select aria-label={label} value={value} className={field} onChange={(e) => onPick(e.target.value as T)}>
        {items.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </FieldRow>
  );
}

function Range({ label, onChange, unit = 's', digits = 2, ...p }: { label: string; min: number; max: number; step: number; value: number; unit?: string; digits?: number; onChange: (v: number) => void }) {
  return <SliderField className="text-xs" label={label} text={label} textClass="prop-label w-[88px] shrink-0" unit={unit} digits={digits} onChange={(v) => onChange(+v.toFixed(2))} {...p} />;
}

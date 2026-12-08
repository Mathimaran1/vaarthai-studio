// "Frame the main video": zoom + move sliders for main-track clips.
// Used in Properties (selected clip) and in the Layouts panel (clip under the playhead / all clips).

import { frameOverflow, frameShift, normFrame, withFrameShift } from '../../../shared/compositor.ts';
import { useState } from 'react';
import { clipForRange, findRange, fmtRange, overlayFor, removeRange, setRangeFrame } from '../lib/frameRanges';
import { setClipFrame } from '../lib/projectOps';
import { autoReframe } from '../lib/reframe';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import type { Clip, ClipFrame, Project, Ratio } from '../types';
import NumberField from './NumberField';
import { frameOf } from '../lib/stackOps';

const RATIO_WH: Record<Ratio, [number, number]> = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1] };

/** Overflow of a clip's picture in the project frame (fractions of the frame). */
export function clipOverflow(p: Project, c: Clip, f: Partial<ClipFrame> | null | undefined = c.frame) {
  const [W, H] = RATIO_WH[p.ratio] ?? [9, 16];
  const m = p.media.find((x) => x.id === c.mediaId);
  const iw = m?.width || W;
  const ih = m?.height || H;
  return frameOverflow(iw, ih, W, H, f);
}

/** Move one clip's picture by a total shift along an axis (pan first, then offset). */
export function shiftedFrame(p: Project, c: Clip, axis: 'x' | 'y', d: number, base: Partial<ClipFrame> | null | undefined = c.frame): ClipFrame {
  return withFrameShift(base, axis, d, clipOverflow(p, c, base));
}

/** Main clip under the playhead (last clip when past the end). */
export function mainClipAt(p: Project, t: number): Clip | undefined {
  const clips = [...p.videoTrack].sort((a, b) => a.trackStart - b.trackStart);
  return clips.find((c, i) => t >= c.trackStart && (t < c.trackStart + (c.out - c.in) / (c.speed || 1) || i === clips.length - 1));
}

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);

/** Zoom around the centre; pan is relative to the overflow so it is kept. */
const applyZoom = (p: Project, ids: string[], scale: number) => setClipFrame(p, ids, { scale: Math.round(scale * 100) / 100 });

function applyMove(p: Project, ids: string[], axis: 'x' | 'y', d: number): Project {
  return { ...p, videoTrack: p.videoTrack.map((c) => (ids.includes(c.id) ? { ...c, frame: shiftedFrame(p, c, axis, d) } : c)) };
}

/** Number field next to a slider: shown = (value + offset) * scale, e.g. move -> centre position in export px. */
type Num = { unit: string; scale: number; offset?: number; digits?: number };

function Range({ label, value, min, max, step, fmt, onChange, num }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void; num?: Num }) {
  return (
    <div className="prop-row text-xs">
      <span className="prop-label" title={label}>{label}</span>
      <div className="min-w-0 flex items-center gap-2">
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value} className="flex-1 min-w-0"
          onPointerDown={beginGesture} onPointerUp={endGesture} onPointerCancel={endGesture} onChange={(e) => onChange(Number(e.target.value))} />
        {num ? (
          <NumberField className="w-[86px] shrink-0" label="↔" ariaLabel={`${label} value`} unit={num.unit} digits={num.digits ?? 0}
            value={value + (num.offset ?? 0)} scale={num.scale} min={(min + (num.offset ?? 0)) * num.scale} max={(max + (num.offset ?? 0)) * num.scale}
            onChange={(v) => onChange(+(v - (num.offset ?? 0)).toFixed(4))} />
        ) : <span className="tabular-nums w-11 text-right text-muted">{fmt(value)}</span>}
      </div>
    </div>
  );
}

type Target = { start: number; end: number; layerId?: string };
type Apply = 'overlay' | 'whole' | 'custom';

/** Pure edit used by the sliders: zoom or move, on the whole-clip frames (`ids`) or on one time range. */
export function editFrame(p: Project, ids: string[], target: Target | null, op: { zoom: number } | { axis: 'x' | 'y'; d: number }): Project {
  const next = (q: Project, c: Clip, f: Partial<ClipFrame> | null | undefined): ClipFrame =>
    'zoom' in op ? normFrame({ ...f, scale: Math.round(op.zoom * 100) / 100 }) : shiftedFrame(q, c, op.axis, op.d, f);
  if (!target) return 'zoom' in op ? applyZoom(p, ids, op.zoom) : applyMove(p, ids, op.axis, op.d);
  const c = clipForRange(p, target.start);
  return c ? setRangeFrame(p, c.id, target, (f, cc) => next(p, cc, f)) : p;
}

const tInput = 'w-16 h-7 rounded-md bg-field px-1 text-xs tabular-nums';

/**
 * Zoom / Move sliders. "Apply to": this overlay's time (a range synced with the overlay layer),
 * a custom range, or the whole clip (`clip` shows the values; changes apply to `ids`).
 */
export function FrameFields({ clip, ids, horizontal = true }: { clip: Clip; ids: string[]; horizontal?: boolean }) {
  const project = useProjectStore((s) => s.project)!;
  const selLayer = useEditor((s) => (s.selection?.kind === 'layer' ? s.selection.id : null));
  const overlay = useEditor((s) => overlayFor(project, selLayer, s.time));
  const [mode, setMode] = useState<Apply | null>(null);
  const [custom, setCustom] = useState<Target>({ start: 0, end: 3 });
  const apply: Apply = mode === 'overlay' && !overlay ? 'whole' : mode ?? (overlay ? 'overlay' : 'whole');
  const target: Target | null = apply === 'overlay' && overlay ? { start: overlay.start, end: overlay.end, layerId: overlay.id }
    : apply === 'custom' && custom.end - custom.start >= 0.05 ? custom : null;
  const rc = target ? clipForRange(project, target.start) ?? clip : clip;
  const range = target ? findRange(rc, target) : undefined;
  const f = target ? range?.frame ?? rc.frame : clip.frame;
  const n = normFrame(f);
  const ov = clipOverflow(project, rc, f);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const { W: FW, H: FH } = frameOf(project.ratio); // export-frame px (centre of the picture)
  const move = (axis: 'x' | 'y') => {
    const lim = Math.round((ov[axis] + 0.5) * 100) / 100;
    return { min: -lim, max: lim, value: Math.round(frameShift(f, axis, ov) * 1000) / 1000 };
  };
  const my = move('y');
  const mx = move('x');
  const chooseCustom = () => {
    const t = useEditor.getState().time;
    setCustom({ start: Math.round(t * 10) / 10, end: Math.round((t + 3) * 10) / 10 });
    setMode('custom');
  };
  const seg = (on: boolean) => `h-7 px-2 rounded-md text-[12px] ${on ? 'bg-sel text-mint' : 'bg-field hover:bg-hover text-ink'}`;
  const framed = project.videoTrack.filter((c) => ids.includes(c.id) || c.id === rc.id).flatMap((c) => (c.frames ?? []).map((r) => ({ c, r })));
  const edit = (op: Parameters<typeof editFrame>[3]) => update((p) => editFrame(p, ids, target, op));
  return (
    <>
      <div role="group" aria-label="Apply to" className="flex flex-wrap gap-1">
        {overlay && (
          <button type="button" aria-pressed={apply === 'overlay'} className={seg(apply === 'overlay')} onClick={() => setMode('overlay')}
            title="Only while this overlay is on screen">This overlay's time <span className="tabular-nums opacity-80">{fmtRange(overlay)}</span></button>
        )}
        <button type="button" aria-pressed={apply === 'custom'} className={seg(apply === 'custom')} onClick={chooseCustom}>Custom range</button>
        <button type="button" aria-pressed={apply === 'whole'} className={seg(apply === 'whole')} onClick={() => setMode('whole')}>Whole clip</button>
      </div>
      {apply === 'custom' && (
        <div className="flex items-center gap-2 text-xs text-muted">
          From <input type="number" aria-label="Range from" step={0.1} min={0} className={tInput} value={custom.start}
            onChange={(e) => setCustom((c) => ({ ...c, start: Math.max(0, Number(e.target.value) || 0) }))} />
          To <input type="number" aria-label="Range to" step={0.1} min={0} className={tInput} value={custom.end}
            onChange={(e) => setCustom((c) => ({ ...c, end: Math.max(0, Number(e.target.value) || 0) }))} />
        </div>
      )}
      <Range label="Zoom" value={n.scale} min={1} max={4} step={0.01} fmt={pct} num={{ unit: '%', scale: 100 }} onChange={(v) => edit({ zoom: v })} />
      <Range label="Position Y" {...my} step={0.005} fmt={pct} num={{ unit: 'px', scale: FH, offset: 0.5 }} onChange={(v) => edit({ axis: 'y', d: v })} />
      {horizontal && <Range label="Position X" {...mx} step={0.005} fmt={pct} num={{ unit: 'px', scale: FW, offset: 0.5 }} onChange={(v) => edit({ axis: 'x', d: v })} />}
      {!target && (
        <button type="button" className="btn-soft h-7 text-xs" onClick={() => void autoReframe(ids)}
          title="Zoom and move the picture so it fills the whole frame, with the person found in the middle (for example a wide video in 9:16)">Fill the frame</button>
      )}
      {target ? (
        <button type="button" className="btn-soft h-7 text-xs" disabled={!range}
          onClick={() => update((p) => removeRange(p, rc.id, range!.start))}>Reset {fmtRange(target)}</button>
      ) : (
        <button type="button" className="btn-soft h-7 text-xs" disabled={!ids.some((id) => project.videoTrack.find((c) => c.id === id)?.frame)}
          onClick={() => update((p) => setClipFrame(p, ids, null))}>Reset whole clip</button>
      )}
      {framed.length > 0 && (
        <ul aria-label="Framed ranges" className="m-0 p-0 list-none flex flex-col gap-1 text-xs">
          {framed.map(({ c, r }) => (
            <li key={`${c.id}-${r.start}`} className="flex items-center gap-2">
              <span className="tabular-nums flex-1">{fmtRange(r)}{r.layerId ? ' (overlay)' : ''}</span>
              <button type="button" className="btn-soft h-6 px-2 text-[11px]" aria-label={`Reset ${fmtRange(r)}`}
                onClick={() => update((p) => removeRange(p, c.id, r.start))}>Reset</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

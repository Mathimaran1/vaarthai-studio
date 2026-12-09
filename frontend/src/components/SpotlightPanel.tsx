// "Spotlight" tab: cut the speaker out (same offline AI cut-out as Backdrop) and highlight them: the rest of the
// frame is dimmed / blurred / black & white and a glow sits round the person. Preview = export (shared effects).

import { useState } from 'react';
import { ApiError, cancelJob, cutoutPerson, pollJob } from '../lib/api';
import { DEFAULT_SPOTLIGHT, highlightItem, highlights, layersOf, mainClipAt, removeHighlight, removeSpotlight, spotlightPerson, spotlights, type SpotlightLook } from '../lib/layerOps';
import { formatTenths } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import type { MediaItem } from '../types';
import { cutRange, cutoutMinutes, rangeLabel, sharpNote } from './BehindPersonPanel';
import SliderField from './SliderField';
import { Icons, PanelGroup, ProgressBar, Segmented } from './ui';

const update = useProjectStore.getState().update;
const ed = () => useEditor.getState();

/** Highlight the selected caption / text / overlay: everything beneath it is dimmed (no cut-out needed). */
function ItemHighlight() {
  const project = useProjectStore((s) => s.project)!;
  const sel = useEditor((s) => s.selection);
  const [look, setLook] = useState<SpotlightLook>({ ...DEFAULT_SPOTLIGHT, dim: 0.65 });
  const set = (patch: Partial<SpotlightLook>) => setLook((l) => ({ ...l, ...patch }));
  const target = sel?.kind === 'caption' ? { kind: 'caption' as const, id: sel.id } : sel?.kind === 'layer' ? { kind: 'layer' as const, id: sel.id } : null;
  const cap = target?.kind === 'caption' ? project.captions.find((c) => c.id === target.id) : undefined;
  const lay = target?.kind === 'layer' ? layersOf(project).find((l) => l.id === target.id) : undefined;
  const item = cap ? { name: `Caption "${cap.text.replace(/\s+/g, ' ').slice(0, 24)}"`, start: cap.start, end: cap.end }
    : lay && lay.kind !== 'sfx' && lay.kind !== 'adjust' ? { name: lay.kind === 'text' ? 'Text' : 'Overlay', start: lay.start, end: lay.end } : null;
  const done = highlights(project);
  const run = () => {
    if (!target || !item) return;
    let id: string | null = null;
    update((p) => { const r = highlightItem(p, { target, look }); if (!r) return p; id = r.id; return r.project; });
    if (id) ed().toast({ kind: 'success', text: 'Highlighted. Undo (Ctrl+Z) puts it back.' });
  };
  return (
    <>
      <PanelGroup title="Highlight the selected item" hint="Click a caption, a text or an overlay on the timeline or the video, then press Highlight. Everything behind it is dimmed while it is on screen. Works in the preview and in the export.">
        <p className="m-0 text-xs text-muted">{item ? <>Selected: <span className="text-white">{item.name}</span> <span className="tabular-nums">{rangeLabel(item.start, item.end)}</span></>
          : 'Nothing to highlight yet: click a caption, text or overlay first. For a person in the main video use "Person (AI cutout)".'}</p>
      </PanelGroup>
      <PanelGroup title="Look">
        <SliderField label="Dim background" text="Dim background" textClass="prop-label w-[110px] shrink-0" value={look.dim} min={0} max={1} step={0.05} scale={100} unit="%" onChange={(v) => set({ dim: v })} />
        <SliderField label="Blur background" text="Blur background" textClass="prop-label w-[110px] shrink-0" value={look.blur} min={0} max={40} step={1} unit="px" onChange={(v) => set({ blur: v })} />
        <Segmented label="Background colour" size="sm" value={look.bw ? 'bw' : 'colour'} onChange={(v) => set({ bw: v === 'bw' })}
          options={[{ value: 'colour', label: 'Colour' }, { value: 'bw', label: 'Black & white' }]} />
      </PanelGroup>
      <button type="button" className="btn-primary h-9 text-xs" disabled={!item} onClick={run}><Icons.Wand size={13} />Highlight selected</button>
      {done.length > 0 && (
        <PanelGroup title="Highlights in this project">
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {done.map((c) => (
              <li key={c.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised hover:bg-hover text-xs text-left tabular-nums" onClick={() => ed().seek(c.start)}>Highlight {rangeLabel(c.start, c.end)}</button>
                <button type="button" aria-label={`Remove highlight ${formatTenths(c.start)}–${formatTenths(c.end)}`} className="w-8 h-8 rounded-md bg-raised hover:bg-hover flex items-center justify-center"
                  onClick={() => update((p) => removeHighlight(p, c.id))}><Icons.Trash size={13} /></button>
              </li>
            ))}
          </ul>
        </PanelGroup>
      )}
    </>
  );
}

export default function SpotlightPanel() {
  const [what, setWhat] = useState<'item' | 'person'>('item');
  return (
    <div className="p-3 flex flex-col gap-4">
      <Segmented label="Highlight" size="sm" value={what} onChange={setWhat}
        options={[{ value: 'item', label: 'Selected item' }, { value: 'person', label: 'Person (AI cutout)' }]} />
      {what === 'item' ? <ItemHighlight /> : <PersonSpotlight />}
    </div>
  );
}

function PersonSpotlight() {
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  const [mode, setMode] = useState<'clip' | 'range'>('clip');
  const [range, setRange] = useState<[number, number] | null>(null);
  const [look, setLook] = useState<SpotlightLook>(DEFAULT_SPOTLIGHT);
  const [busy, setBusy] = useState<{ p: number; step: string; jobId?: string } | null>(null);

  const here = mainClipAt(project, time) ?? project.videoTrack[0];
  const clipEnd = (c: { trackStart: number; in: number; out: number; speed?: number }) => c.trackStart + (c.out - c.in) / (c.speed || 1);
  const [s0, e0] = range ?? [here?.trackStart ?? 0, here ? clipEnd(here) : 0];
  const { clip, start, end } = cutRange(project, s0, e0);
  const ok = !!clip && end - start >= 0.1 && end - start <= 120;
  const media = clip ? project.media.find((m) => m.id === clip.mediaId) : undefined;
  const minutes = cutoutMinutes(media?.width, media?.height, Math.round((end - start) * 30), true);
  const done = spotlights(project);
  const set = (patch: Partial<SpotlightLook>) => setLook((l) => ({ ...l, ...patch }));

  const run = async () => {
    if (!ok || !clip) return;
    try {
      setBusy({ p: 0, step: 'Starting' });
      const speed = clip.speed || 1;
      const srcStart = clip.in + (start - clip.trackStart) * speed, srcEnd = clip.in + (end - clip.trackStart) * speed;
      const { jobId } = await cutoutPerson(clip.mediaId, srcStart, srcEnd, true);
      setBusy({ p: 0, step: 'Starting', jobId });
      const j = await pollJob<MediaItem>(jobId, (x) => setBusy({ p: x.progress, step: x.step.charAt(0).toLowerCase() + x.step.slice(1), jobId }), undefined, 1000);
      if (j.status === 'cancelled') { ed().toast({ kind: 'info', text: 'Cancelled.' }); return; }
      if (j.status !== 'done' || !j.result) { ed().toast({ kind: 'error', text: j.error?.message ?? 'Could not cut out the person.' }); return; }
      let id: string | null = null;
      update((p) => { const r = spotlightPerson(p, { start, end, srcStart, cut: j.result!, look }); if (!r) return p; id = r.cutId; return r.project; });
      if (id) ed().select({ kind: 'layer', id });
      ed().toast({ kind: 'success', text: 'Person highlighted. Undo (Ctrl+Z) puts the original back.' });
    } catch (e) {
      ed().toast({ kind: 'error', text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PanelGroup title="Highlight the person" hint="Cuts the speaker out of the video (on this computer), then dims, blurs or greys everything behind them and adds a glow round them. Works in the preview and in the export.">
        <Segmented label="Where" size="sm" value={mode} onChange={(v) => { setMode(v); setRange(null); }}
          options={[{ value: 'clip', label: 'This clip' }, { value: 'range', label: 'Time range' }]} />
        {mode === 'range' && (
          <div className="flex items-center gap-2 text-xs text-muted">
            {([['From', start, (v: number) => setRange([v, end])], ['To', end, (v: number) => setRange([start, v])]] as const).map(([label, v, setV]) => (
              <label key={label} className="flex items-center gap-1">{label}
                <input type="number" aria-label={`${label} (seconds)`} step={0.1} min={0} value={+v.toFixed(2)} disabled={!!busy}
                  onChange={(e) => setV(Math.max(0, Number(e.target.value) || 0))} className="w-16 h-7 px-1 rounded-md bg-raised border border-line2 text-xs tabular-nums" />
              </label>
            ))}
            <button type="button" className="h-7 px-2 rounded-md bg-raised hover:bg-hover text-[11px]" disabled={!!busy} onClick={() => setRange([time, time + 5])}>5 s from playhead</button>
          </div>
        )}
      </PanelGroup>

      <PanelGroup title="Look">
        <SliderField label="Dim background" text="Dim background" textClass="prop-label w-[110px] shrink-0" value={look.dim} min={0} max={1} step={0.05} scale={100} unit="%" onChange={(v) => set({ dim: v })} disabled={!!busy} />
        <SliderField label="Blur background" text="Blur background" textClass="prop-label w-[110px] shrink-0" value={look.blur} min={0} max={40} step={1} unit="px" onChange={(v) => set({ blur: v })} disabled={!!busy} />
        <SliderField label="Person outline" text="Person outline" textClass="prop-label w-[110px] shrink-0" value={look.outline} min={0} max={1} step={0.05} scale={100} unit="%" onChange={(v) => set({ outline: v })} disabled={!!busy} />
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="color" aria-label="Outline colour" value={look.outlineColor} disabled={!!busy} onChange={(e) => set({ outlineColor: e.target.value })}
            className="w-7 h-7 p-0 rounded border border-line2 bg-transparent cursor-pointer" />Outline colour
        </label>
        <SliderField label="Person glow" text="Person glow" textClass="prop-label w-[110px] shrink-0" value={look.glow} min={0} max={1} step={0.05} scale={100} unit="%" onChange={(v) => set({ glow: v })} disabled={!!busy} />
        <Segmented label="Background colour" size="sm" value={look.bw ? 'bw' : 'colour'} onChange={(v) => set({ bw: v === 'bw' })}
          options={[{ value: 'colour', label: 'Colour' }, { value: 'bw', label: 'Black & white' }]} />
      </PanelGroup>

      {!ok ? <p className="m-0 text-[11px] text-red-300">{clip ? 'Pick at most 2 minutes at a time.' : 'Move the range onto the main video.'}</p>
        : <p className="m-0 text-faint text-[11px]">{sharpNote(media?.width, media?.height)} About {minutes} min for {rangeLabel(start, end)} on this computer.</p>}

      {busy ? (
        <div role="status" className="flex flex-col gap-1 text-xs">
          <span className="text-muted">{busy.step}… {Math.round(busy.p * 100)}%</span>
          <ProgressBar value={busy.p} />
          {busy.jobId && <button type="button" className="btn-soft h-7 text-xs self-start" onClick={() => void cancelJob(busy.jobId!)}>Cancel</button>}
        </div>
      ) : (
        <button type="button" className="btn-primary h-9 text-xs" disabled={!ok} onClick={() => void run()}><Icons.Wand size={13} />Highlight person</button>
      )}

      {done.length > 0 && (
        <PanelGroup title="In this project">
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {done.map((c) => (
              <li key={c.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised hover:bg-hover text-xs text-left tabular-nums"
                  onClick={() => { ed().seek(c.start); ed().select({ kind: 'layer', id: c.id }); }}>Spotlight {rangeLabel(c.start, c.end)}</button>
                <button type="button" aria-label={`Remove spotlight ${formatTenths(c.start)}–${formatTenths(c.end)}`} className="w-8 h-8 rounded-md bg-raised hover:bg-hover flex items-center justify-center"
                  onClick={() => update((p) => removeSpotlight(p, c.id))}><Icons.Trash size={13} /></button>
              </li>
            ))}
          </ul>
        </PanelGroup>
      )}
    </>
  );
}

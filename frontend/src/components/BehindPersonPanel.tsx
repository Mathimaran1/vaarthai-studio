// "Behind" tab: put text behind the person. Cuts the speaker out of the main video (offline, rembg) for the
// time of a text layer; the cut-out is a `front` overlay drawn above text layers and premium captions.

import { useState } from 'react';
import type { MediaLayer, TextLayer } from '../../../shared/layers.ts';
import { ApiError, cancelJob, cutoutPerson, pollJob } from '../lib/api';
import { addLayer, mainClipAt, mainVideoBox, removeLayer, speakerLayer, updateLayer } from '../lib/layerOps';
import { isCanvasCaption } from '../lib/premium';
import { formatTenths } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import type { MediaItem, Project } from '../types';
import { Icons, PanelGroup } from './ui';

const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);
const ed = () => useEditor.getState();
const Section = PanelGroup;
const toast = (text: string, kind: 'info' | 'error' | 'success' = 'info') => ed().toast({ kind, text });

/** Time of the text to put behind the person: the selected text layer or caption, else the text layer under the playhead. */
export function textSpan(p: Project, selection: ReturnType<typeof ed>['selection'], time: number): [number, number] | null {
  const layers = p.layers ?? [];
  const sel = selection?.kind === 'layer' ? layers.find((l) => l.id === selection.id) : undefined;
  if (sel && sel.kind === 'text') return [sel.start, sel.end];
  if (selection?.kind === 'caption') {
    const c = p.captions.find((x) => x.id === selection.id);
    if (c) return [c.start, c.end];
  }
  const under = layers.find((l) => l.kind === 'text' && time >= l.start && time < l.end);
  if (under) return [under.start, under.end];
  // A Premium / stacked caption under the playhead: its whole time (all lines), not one line's.
  const cap = p.captions.find((c) => isCanvasCaption(c) && time >= c.start && time < c.end);
  return cap ? [cap.start, cap.end] : null;
}

/** First start → last end of every Premium / stacked caption (they can all go behind the person). */
export function captionsSpan(p: Project): [number, number] | null {
  const caps = p.captions.filter(isCanvasCaption);
  if (!caps.length) return null;
  return [Math.min(...caps.map((c) => c.start)), Math.max(...caps.map((c) => c.end))];
}

/** Cut-out time range the button uses: exactly the From / To shown, kept on the main clip. */
export function cutRange(p: Project, s0: number, e0: number): { start: number; end: number; clip: ReturnType<typeof mainClipAt> } {
  const clip = mainClipAt(p, s0);
  const clipEnd = clip ? clip.trackStart + (clip.out - clip.in) / (clip.speed || 1) : 0;
  return { clip, start: clip ? Math.max(s0, clip.trackStart) : s0, end: clip ? Math.min(e0, clipEnd) : e0 };
}

/** "0.3–1.0 s" style label (sub-second cut-outs must not read 00:00–00:00). */
export const rangeLabel = (a: number, b: number) => `${formatTenths(a)}–${formatTenths(b)}`;

/** The text layer the panel works on: the selected one, else the one under the playhead. */
export function textLayerFor(p: Project, selection: ReturnType<typeof ed>['selection'], time: number): TextLayer | undefined {
  const layers = p.layers ?? [];
  const sel = selection?.kind === 'layer' ? layers.find((l) => l.id === selection.id) : undefined;
  if (sel) return sel.kind === 'text' ? sel : undefined;
  if (selection?.kind === 'caption') return undefined;
  return layers.find((l): l is TextLayer => l.kind === 'text' && time >= l.start && time < l.end);
}

/** Default range: the text's time (see textSpan), else 5 s from the playhead. */
export function defaultRange(p: Project, selection: ReturnType<typeof ed>['selection'], time: number): [number, number] {
  return textSpan(p, selection, time) ?? [time, time + 5];
}

/** Minutes the person cut-out takes on a CPU. Measured: about 0.1 s per frame at 576x1024, about 0.4 s per 4K frame (decode and encode dominate). */
export function cutoutMinutes(w: number | undefined, h: number | undefined, frames: number, detailed = true): number {
  const perFrame = (0.08 + 0.3 * (((w ?? 1080) * (h ?? 1920)) / (2160 * 3840))) * (detailed ? 1.9 : 1);
  return Math.max(1, Math.round((frames * perFrame) / 60));
}

/** What the cut-out resolution means for the export, stated honestly for small source videos. */
export function sharpNote(w?: number, h?: number): string {
  if (!w || !h) return 'Uses the video\u2019s full resolution and frame rate.';
  const short = Math.min(w, h);
  if (short >= 2160) return `Uses the full ${w}×${h} resolution and frame rate, so it stays sharp in a 4K export.`;
  return `Uses the video\u2019s full ${w}×${h} resolution and frame rate. ${short < 720 ? 'This is a small video, so a' : 'A'} 4K export will not be sharper than the video itself.`;
}

export default function BehindPersonPanel() {
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  const selection = useEditor((s) => s.selection);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState<{ p: number; step: string; jobId?: string } | null>(null);
  const text = textSpan(project, selection, time);
  const [s0, e0] = range ?? defaultRange(project, selection, time);
  const { clip, start, end } = cutRange(project, s0, e0);
  const all = captionsSpan(project);
  const ok = !!clip && end - start >= 0.1 && end - start <= 120;
  const media = clip ? project.media.find((m) => m.id === clip.mediaId) : undefined;
  const frames = Math.round((end - start) * 30);
  const minutes = cutoutMinutes(media?.width, media?.height, frames);

  const run = async (start: number, end: number) => {
    if (!clip || !ok) return;
    setRange([start, end]); // keep the fields on the range being cut, even if the selection changes meanwhile
    const speed = clip.speed || 1;
    const srcStart = clip.in + (start - clip.trackStart) * speed;
    const srcEnd = clip.in + (end - clip.trackStart) * speed;
    setBusy({ p: 0, step: 'Starting' });
    try {
      const { jobId } = await cutoutPerson(clip.mediaId, srcStart, srcEnd);
      setBusy({ p: 0, step: 'Starting', jobId });
      const j = await pollJob<MediaItem>(jobId, (x) => setBusy({ p: x.progress, step: x.step, jobId }), undefined, 1000);
      if (j.status === 'done' && j.result) {
        const cut = j.result;
        let added: string | null = null;
        update((p) => {
          const l = speakerLayer(p, start, end, { mediaId: cut.id, fileIn: srcStart });
          if (!l) return { ...p, media: [...p.media.filter((x) => x.id !== cut.id), cut] };
          const layer: MediaLayer = { ...l, front: true, transform: mainVideoBox(p, clip.mediaId), mask: undefined };
          added = layer.id;
          return addLayer({ ...p, media: [...p.media.filter((x) => x.id !== cut.id), cut] }, layer, 'overlay');
        });
        if (added) ed().select({ kind: 'layer', id: added });
        toast('Person cut out. Text layers and Premium captions in this range now sit behind the person.', 'success');
        setRange(null);
      } else if (j.status === 'cancelled') toast('Cut-out cancelled.');
      else if (j.error) toast(j.error.message, 'error');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : String(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const num = (label: string, v: number, set: (v: number) => void) => (
    <label className="flex items-center gap-1 text-xs text-muted">{label}
      <input type="number" aria-label={`${label} (seconds)`} step={0.1} min={0} value={+v.toFixed(2)} disabled={!!busy}
        onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))}
        className="w-16 h-7 px-1 rounded-md bg-raised border border-line2 text-xs tabular-nums" />
    </label>
  );

  const textLayer = textLayerFor(project, selection, time);
  const cutouts = (project.layers ?? []).filter((l): l is MediaLayer => l.kind === 'media' && !!l.front).sort((a, b) => a.start - b.start);
  const covered = (a: number, b: number) => cutouts.some((c) => c.start <= a + 0.05 && c.end >= b - 0.05);

  return (
    <div className="p-3 flex flex-col gap-4">
      <Section title="Text behind person" hint="The speaker is cut out of the video and drawn on top, so your text looks like it is behind them. Where the text does not touch the person it stays clean.">
        <ol className="m-0 pl-4 flex flex-col gap-1 text-[11px] text-muted leading-snug">
          <li>Add a text layer (Text tab) or a caption with a Premium style, and place it so it overlaps the person.</li>
          <li>Select it, or put the playhead on it.</li>
          <li>Click <b className="text-ink">Cut out person</b>. It runs on this computer.</li>
        </ol>
      </Section>

      <Section title="Text">
        {text ? (
          <p className="m-0 text-xs">
            {textLayer ? 'Text layer' : 'Caption'} at <span className="tabular-nums">{rangeLabel(text[0], text[1])}</span>
            {covered(text[0], text[1]) && <span className="text-mint"> · already behind the person</span>}
          </p>
        ) : <p className="m-0 text-faint text-[11px]">No text selected or under the playhead. You can still type a time range below.</p>}
        {textLayer && textLayer.blend !== 'normal' && (
          <p className="m-0 text-[11px] text-amber-300">
            Blend is “{textLayer.blend}”, which mixes the text with the video. For clean text use Normal.
            {' '}<button type="button" className="underline" onClick={() => update((p) => updateLayer(p, textLayer.id, (l) => ({ ...l, blend: 'normal' } as typeof l)))}>Set to Normal</button>
          </p>
        )}
      </Section>

      <Section title="Time range">
        <div className="flex items-center gap-2 flex-wrap">
          {num('From', start, (v) => setRange([v, end]))}
          {num('To', end, (v) => setRange([start, v]))}
          {text ? (
            <button type="button" className="h-7 px-2 rounded-md bg-raised hover:bg-hover text-[11px]" disabled={!!busy}
              onClick={() => setRange(null)} title="Use the whole time of the text">Match text</button>
          ) : (
            <button type="button" className="h-7 px-2 rounded-md bg-raised hover:bg-hover text-[11px]" disabled={!!busy}
              onClick={() => setRange([time, time + 5])} title="5 seconds from the playhead">5 s from playhead</button>
          )}
          {all && (
            <button type="button" className="h-7 px-2 rounded-md bg-raised hover:bg-hover text-[11px]" disabled={!!busy}
              onClick={() => setRange(all)} title="From the first to the last Premium / stacked caption">All captions</button>
          )}
        </div>
        {text && (start > text[0] + 0.05 || end < text[1] - 0.05) && (
          <p className="m-0 text-[11px] text-amber-300">
            Your text shows {text[0].toFixed(2)}–{text[1].toFixed(2)} s, but this range misses part of it, so the text is in front of the person there.
            {' '}<button type="button" className="underline" onClick={() => setRange(null)}>Match text</button>
          </p>
        )}
        {!clip ? <p className="m-0 text-[11px] text-red-300">Move the range onto the main video.</p>
          : end - start > 120 ? <p className="m-0 text-[11px] text-red-300">Pick at most 2 minutes at a time.</p> : (
            <p className="m-0 text-faint text-[11px]">
              {sharpNote(media?.width, media?.height)}
              {' '}About {frames} frames, roughly {minutes} min on this computer.
            </p>
          )}
        {busy ? (
          <div role="status" className="flex flex-col gap-1 text-xs">
            <span className="text-muted">{busy.step}… {Math.round(busy.p * 100)}%</span>
            <div className="h-1.5 rounded bg-raised overflow-hidden"><div className="h-full bg-mint" style={{ width: `${Math.round(busy.p * 100)}%` }} /></div>
            {busy.jobId && <button type="button" className="btn-soft h-7 text-xs self-start" onClick={() => void cancelJob(busy.jobId!)}>Cancel</button>}
          </div>
        ) : (
          <button type="button" className="btn-primary h-9 text-xs" disabled={!ok} onClick={() => void run(start, end)}><Icons.Wand size={13} />Cut out person ({rangeLabel(start, end)})</button>
        )}
      </Section>

      <Section title="Cut-outs in this project" hint="Simple caption styles always stay in front of the person.">
        {cutouts.length === 0 ? <p className="m-0 text-faint text-[11px]">None yet.</p> : (
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {cutouts.map((c) => (
              <li key={c.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised hover:bg-hover text-xs text-left tabular-nums"
                  onClick={() => { ed().seek(c.start); ed().select({ kind: 'layer', id: c.id }); }} title="Go to this cut-out">
                  Person {rangeLabel(c.start, c.end)}
                </button>
                <button type="button" aria-label={`Delete cut-out ${rangeLabel(c.start, c.end)}`} className="w-8 h-8 rounded-md bg-raised hover:bg-hover flex items-center justify-center"
                  onClick={() => update((p) => removeLayer(p, c.id))}><Icons.Trash size={13} /></button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

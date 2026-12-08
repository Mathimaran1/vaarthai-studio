// "Background" tab: cut the speaker out of the main video for the whole clip (or a range) and put a backdrop
// behind them. Same offline cut-out as "Behind person"; the backdrop is a colour, a photo or a looping video.

import { useEffect, useRef, useState } from 'react';
import type { MediaLayer } from '../../../shared/layers.ts';
import { ApiError, cancelJob, cutoutPerson, pollJob, uploadMedia } from '../lib/api';
import { BACKDROPS, backdropCss, backdropFile } from '../lib/backdrops';
import { detectScreen } from '../lib/screenColour';
import { backdropOf, mainClipAt, removeReplacedBackground, replaceBackground, replaceBackgroundKey } from '../lib/layerOps';
import { formatTenths } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import type { MediaItem } from '../types';
import { cutRange, cutoutMinutes, rangeLabel, sharpNote } from './BehindPersonPanel';
import { Icons, PanelGroup, ProgressBar, Segmented } from './ui';

const update = useProjectStore.getState().update;
const ed = () => useEditor.getState();
type Pick = { kind: 'color'; id: string } | { kind: 'media'; id: string };

export default function BackgroundPanel() {
  const project = useProjectStore((s) => s.project)!;
  const time = useEditor((s) => s.time);
  const [mode, setMode] = useState<'video' | 'range'>('video');
  const [range, setRange] = useState<[number, number] | null>(null);
  const [pick, setPick] = useState<Pick>({ kind: 'color', id: BACKDROPS[0].id });
  const [method, setMethodState] = useState<'ai' | 'key'>('ai');
  const chose = useRef(false); // once the user picks a method, screen detection must not change it
  const setMethod = (m: 'ai' | 'key') => { chose.current = true; setMethodState(m); };
  const [screen, setScreen] = useState<string | null>(null); // detected (or chosen) screen colour
  const [detailed, setDetailed] = useState(true);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<{ p: number; step: string; jobId?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const here = mainClipAt(project, time) ?? project.videoTrack[0];
  const clipEnd = (c: { trackStart: number; in: number; out: number; speed?: number }) => c.trackStart + (c.out - c.in) / (c.speed || 1);
  const [s0, e0] = range ?? [here?.trackStart ?? 0, here ? clipEnd(here) : 0];
  // What gets cut out: every main clip (Whole video), or the range cut to the clip it starts in.
  const segs = (mode === 'video' ? [...project.videoTrack].sort((x, y) => x.trackStart - y.trackStart).map((c) => cutRange(project, c.trackStart, clipEnd(c)))
    : [cutRange(project, s0, e0)]).filter((x) => x.clip && x.end - x.start >= 0.1);
  const { clip, start, end } = mode === 'range' ? cutRange(project, s0, e0) : { clip: segs[0]?.clip, start: segs[0]?.start ?? 0, end: segs[segs.length - 1]?.end ?? 0 };
  const ok = segs.length > 0 && segs.every((x) => x.end - x.start <= 120);
  const media = clip ? project.media.find((m) => m.id === clip.mediaId) : undefined;
  const frames = Math.round(segs.reduce((t, x) => t + (x.end - x.start), 0) * 30);
  const minutes = cutoutMinutes(media?.width, media?.height, frames, detailed);
  // Look for a green / blue screen once per source video (first frame of the clip we are on).
  const probeId = media?.id, probeAt = clip ? clip.in + 0.5 : 0;
  useEffect(() => {
    if (!media) return;
    let live = true;
    setChecked(false);
    void detectScreen(media.previewUrl ?? media.url, probeAt).then((s) => {
      if (!live) return;
      setScreen(s?.hex ?? null); setChecked(true);
      if (s && !chose.current) setMethodState('key'); // a screen is there: the instant method is the better default (unless the user already chose)
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probeId]);
  const library = project.media.filter((m) => (m.kind === 'image' || m.kind === 'video') && m.id !== clip?.mediaId && !/\(person /.test(m.name) && !m.name.startsWith('Backdrop '));
  const done = (project.layers ?? []).filter((l): l is MediaLayer => l.kind === 'media' && !!l.front && !!backdropOf(project, l));

  const fail = (e: unknown) => ed().toast({ kind: 'error', text: e instanceof ApiError ? e.message : String(e) });

  /** Backdrop as a project media item (colours are drawn and uploaded on first use). */
  const backdropMedia = async (): Promise<MediaItem> => {
    if (pick.kind === 'media') return project.media.find((m) => m.id === pick.id)!;
    const existing = project.media.find((m) => m.name === `Backdrop ${BACKDROPS.find((b) => b.id === pick.id)!.label}.png`);
    if (existing) return existing;
    setBusy({ p: 0, step: 'Preparing the backdrop' });
    const res = await uploadMedia(await backdropFile(BACKDROPS.find((b) => b.id === pick.id)!, project.ratio), () => undefined).promise;
    return { ...res.media, duration: 5 };
  };

  const run = async () => {
    if (!ok) return;
    try {
      setBusy({ p: 0, step: 'Starting' });
      const backdrop = await backdropMedia();
      if (method === 'key') { // green screen: no processing, the layers are there at once
        let id: string | null = null;
        update((p) => segs.reduce((q, x) => {
          const r = replaceBackgroundKey(q, { start: x.start, end: x.end, backdrop, color: screen ?? '#00ff00' });
          if (!r) return q;
          id = r.cutId;
          return r.project;
        }, p));
        if (id) ed().select({ kind: 'layer', id });
        ed().toast({ kind: 'success', text: 'Background replaced. Fine-tune the key in Chroma key; Undo (Ctrl+Z) puts the original back.' });
        return;
      }
      const cuts: { start: number; end: number; srcStart: number; cut: MediaItem }[] = [];
      for (const [i, sg] of segs.entries()) {
        const c = sg.clip!, speed = c.speed || 1;
        const srcStart = c.in + (sg.start - c.trackStart) * speed, srcEnd = c.in + (sg.end - c.trackStart) * speed;
        const tag = segs.length > 1 ? `Clip ${i + 1} of ${segs.length}: ` : '';
        const { jobId } = await cutoutPerson(c.mediaId, srcStart, srcEnd, detailed);
        setBusy({ p: i / segs.length, step: `${tag}starting`, jobId });
        const j = await pollJob<MediaItem>(jobId, (x) => setBusy({ p: (i + x.progress) / segs.length, step: tag + x.step.charAt(0).toLowerCase() + x.step.slice(1), jobId }), undefined, 1000);
        if (j.status === 'cancelled') { ed().toast({ kind: 'info', text: 'Cancelled.' }); return; }
        if (j.status !== 'done' || !j.result) { ed().toast({ kind: 'error', text: j.error?.message ?? 'Could not cut out the person.' }); return; }
        cuts.push({ start: sg.start, end: sg.end, srcStart, cut: j.result });
      }
      let id: string | null = null;
      update((p) => cuts.reduce((q, x) => {
        const r = replaceBackground(q, { ...x, backdrop });
        if (!r) return q;
        id = r.cutId;
        return r.project;
      }, p));
      if (id) ed().select({ kind: 'layer', id });
      ed().toast({ kind: 'success', text: 'Background replaced. Undo (Ctrl+Z) puts the original back.' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (f: File) => {
    try {
      setBusy({ p: 0, step: 'Importing' });
      const res = await uploadMedia(f, (p) => setBusy({ p, step: 'Importing' })).promise;
      const m: MediaItem = { ...res.media, duration: res.kind === 'image' ? 5 : res.duration };
      update((p) => ({ ...p, media: [...p.media.filter((x) => x.id !== m.id), m] }));
      setPick({ kind: 'media', id: m.id });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const tile = (on: boolean) => `relative h-14 rounded-lg overflow-hidden ring-2 ${on ? 'ring-mint' : 'ring-transparent hover:ring-line2'} bg-raised`;

  return (
    <div className="p-3 flex flex-col gap-4">
      <PanelGroup title="Replace background" hint="Cuts the speaker out of the video (on this computer) and puts a backdrop behind them. Text and Premium captions can still sit behind the person.">
        <Segmented label="Where" size="sm" value={mode} onChange={(v) => { setMode(v); setRange(null); }}
          options={[{ value: 'video', label: 'Whole video' }, { value: 'range', label: 'Time range' }]} />
        {mode === 'range' && (
          <div className="flex items-center gap-2 text-xs text-muted">
            {([['From', start, (v: number) => setRange([v, end])], ['To', end, (v: number) => setRange([start, v])]] as const).map(([label, v, set]) => (
              <label key={label} className="flex items-center gap-1">{label}
                <input type="number" aria-label={`${label} (seconds)`} step={0.1} min={0} value={+v.toFixed(2)} disabled={!!busy}
                  onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))} className="w-16 h-7 px-1 rounded-md bg-raised border border-line2 text-xs tabular-nums" />
              </label>
            ))}
            <button type="button" className="h-7 px-2 rounded-md bg-raised hover:bg-hover text-[11px]" disabled={!!busy} onClick={() => setRange([time, time + 5])}>5 s from playhead</button>
          </div>
        )}
      </PanelGroup>

      <PanelGroup title="Backdrop">
        <div className="grid grid-cols-3 gap-2" role="listbox" aria-label="Backdrop">
          {BACKDROPS.map((b) => (
            <button key={b.id} type="button" role="option" aria-selected={pick.kind === 'color' && pick.id === b.id} disabled={!!busy} title={b.label}
              className={tile(pick.kind === 'color' && pick.id === b.id)} style={{ background: backdropCss(b) }} onClick={() => setPick({ kind: 'color', id: b.id })}>
              <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 text-[10px] bg-black/50 text-white truncate">{b.label}</span>
            </button>
          ))}
          {library.map((m) => (
            <button key={m.id} type="button" role="option" aria-selected={pick.kind === 'media' && pick.id === m.id} disabled={!!busy} title={m.name}
              className={tile(pick.kind === 'media' && pick.id === m.id)} onClick={() => setPick({ kind: 'media', id: m.id })}>
              {m.thumbUrl && <img src={m.thumbUrl} alt="" className="w-full h-full object-cover" />}
              <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 text-[10px] bg-black/50 text-white truncate">{m.name}</span>
            </button>
          ))}
          <button type="button" disabled={!!busy} className="h-14 rounded-lg bg-raised hover:bg-hover text-[11px] text-muted flex flex-col items-center justify-center gap-0.5"
            onClick={() => fileRef.current?.click()}><Icons.Upload size={14} />Upload</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
      </PanelGroup>

      <PanelGroup title="Method" hint="Green screen is instant and sharp, and needs a green or blue screen behind you. AI cutout works on any background and takes a few minutes on this computer.">
        <Segmented label="Method" size="sm" value={method} onChange={setMethod}
          options={[{ value: 'ai', label: 'AI cutout' }, { value: 'key', label: 'Green screen' }]} />
        {method === 'ai' && (
          <Segmented label="Cut-out quality" size="sm" value={detailed ? 'detailed' : 'fast'} onChange={(v) => setDetailed(v === 'detailed')}
            options={[{ value: 'detailed', label: 'Detailed', aria: 'Detailed: keeps thin parts like sleeves, about 2x slower' }, { value: 'fast', label: 'Fast', aria: 'Fast: about twice as quick, may lose thin parts' }]} />
        )}
        {method === 'key' && (
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="color" aria-label="Screen colour" value={screen ?? '#00ff00'} disabled={!!busy} onChange={(e) => setScreen(e.target.value)}
              className="w-7 h-7 p-0 rounded border border-line2 bg-transparent cursor-pointer" />
            {screen && checked ? 'Screen colour found. Change it if the key misses.' : checked ? 'No screen found. Pick its colour.' : 'Looking for a screen…'}
          </label>
        )}
      </PanelGroup>

      {!segs.length ? <p className="m-0 text-[11px] text-red-300">Move the range onto the main video.</p>
        : !ok ? <p className="m-0 text-[11px] text-red-300">Pick at most 2 minutes at a time.</p>
          : method === 'key' ? <p className="m-0 text-faint text-[11px]">Instant: no processing. Works live in the preview and in the export.</p>
            : <p className="m-0 text-faint text-[11px]">{sharpNote(media?.width, media?.height)} About {minutes} min for {segs.length > 1 ? `${segs.length} clips` : rangeLabel(start, end)} on this computer.</p>}

      {busy ? (
        <div role="status" className="flex flex-col gap-1 text-xs">
          <span className="text-muted">{busy.step}… {Math.round(busy.p * 100)}%</span>
          <ProgressBar value={busy.p} />
          {busy.jobId && <button type="button" className="btn-soft h-7 text-xs self-start" onClick={() => void cancelJob(busy.jobId!)}>Cancel</button>}
        </div>
      ) : (
        <button type="button" className="btn-primary h-9 text-xs" disabled={!ok} onClick={() => void run()}><Icons.Wand size={13} />Replace background</button>
      )}

      {done.length > 0 && (
        <PanelGroup title="In this project">
          <ul className="m-0 p-0 list-none flex flex-col gap-1">
            {done.map((c) => (
              <li key={c.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 min-w-0 h-8 px-2 rounded-md bg-raised hover:bg-hover text-xs text-left tabular-nums"
                  onClick={() => { ed().seek(c.start); ed().select({ kind: 'layer', id: c.id }); }}>Backdrop {rangeLabel(c.start, c.end)}</button>
                <button type="button" aria-label={`Remove backdrop ${formatTenths(c.start)}–${formatTenths(c.end)}`} className="w-8 h-8 rounded-md bg-raised hover:bg-hover flex items-center justify-center"
                  onClick={() => update((p) => removeReplacedBackground(p, c.id))}>
                  <Icons.Trash size={13} /></button>
              </li>
            ))}
          </ul>
        </PanelGroup>
      )}
    </div>
  );
}

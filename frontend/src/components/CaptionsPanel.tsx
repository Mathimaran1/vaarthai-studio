// Captions views: Paste text · Upload file · Caption list.
// Captions come from pasted text or a caption file (.srt, .vtt, .txt). SRT/VTT keep their own times; plain text is
// timed with Tap to sync (default) or Spread evenly. Adding captions to a project that has some asks
// "Replace existing captions?" first, and the replace is one undo step.

import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useEditor, type CaptionsTab } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { defaultCaptionStyle } from '../store/settingsStore';
import { parseCaptions, type ParsedCaption, type ParseResult } from '../lib/parseCaptions';
import { defaultY } from '../lib/presets';
import {
  fixOverlaps, overlappingIds, round, setCaptionText, sortCaptions, spreadEvenly, tapSyncTimes, uid, videoDuration,
} from '../lib/projectOps';
import { formatTenths } from '../lib/time';
import type { Caption } from '../types';
import { Icons, Segmented } from './ui';
import { askReplaceExisting, useReplaceDialog } from '../lib/replaceDialog';
import { applyCaptions } from '../lib/editorActions';

export const CAPTION_VIEWS: [CaptionsTab, string][] = [
  ['paste', 'Paste text'], ['upload', 'Upload file'], ['list', 'Caption list'],
];

const sel = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';

// ---------------------------------------------------------------------------
// Flow: replace prompt -> (plain text) timing choice -> tap to sync
// ---------------------------------------------------------------------------

type Step = null | { kind: 'timing'; lines: string[] } | { kind: 'tap'; lines: string[] };
const useFlow = create<{ step: Step }>(() => ({ step: null }));

function makeCaption(text: string, start: number, end: number, words?: Caption['words']): Caption {
  const p = useProjectStore.getState().project!;
  return {
    id: uid('c'), text, start: round(start), end: round(end), x: 0.5, y: defaultY(p.ratio), maxWidth: 0.8,
    script: 'tanglish', style: { ...defaultCaptionStyle(p.ratio) }, words,
  };
}

function afterAdd(n: number) {
  const ed = useEditor.getState();
  ed.toast({ kind: 'success', text: `Added ${n} caption${n === 1 ? '' : 's'}` });
  ed.set({ captionsTab: 'list' });
}

/** Paste / Upload entry point. Returns false when there was nothing to add or the user cancelled. */
async function addFrom(r: ParseResult): Promise<boolean> {
  const ed = useEditor.getState();
  if (!r.captions.length) {
    ed.toast({ kind: 'error', text: 'No captions found.' });
    return false;
  }
  const choice = await askReplaceExisting(useProjectStore.getState().project!.captions.length);
  if (!choice) return false;
  if (r.timed) {
    const words = (c: ParsedCaption) => c.words?.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    afterAdd(applyCaptions(r.captions.map((c) => makeCaption(c.text, c.start!, c.end!, words(c)))));
  } else {
    useFlow.setState({ step: { kind: 'timing', lines: r.captions.map((c) => c.text) } });
  }
  return true;
}

function ReplaceDialog() {
  const { count, resolve } = useReplaceDialog();
  if (!resolve) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Replace existing captions?"
      onKeyDown={(e) => { if (e.key === 'Escape') resolve(null); }}>
      <div className="w-[380px] bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3 text-[13px]">
        <h3 className="m-0 text-sm font-semibold">Replace existing captions?</h3>
        <p className="m-0 text-muted">This project already has {count} caption{count === 1 ? '' : 's'}. They will be replaced by the new ones. You can undo this with Ctrl+Z.</p>
        <div className="flex gap-2 justify-end">
          <button type="button" className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={() => resolve(null)}>Cancel</button>
          <button type="button" autoFocus className="btn-primary h-8 px-3 text-xs" onClick={() => resolve('replace')}>Replace</button>
        </div>
      </div>
    </div>
  );
}

function TimingDialog({ lines }: { lines: string[] }) {
  const dur = useProjectStore((s) => (s.project ? videoDuration(s.project) : 0));
  const [mode, setMode] = useState<'tap' | 'spread'>(dur > 0 ? 'tap' : 'spread');
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(round(dur > 0 ? dur : lines.length * 2));
  const close = () => useFlow.setState({ step: null });
  const valid = mode === 'tap' ? dur > 0 : end - start >= 0.3 * lines.length && start >= 0;
  const go = () => {
    if (!valid) return;
    if (mode === 'tap') {
      useFlow.setState({ step: { kind: 'tap', lines } });
      return;
    }
    const times = spreadEvenly(lines.length, start, end);
    afterAdd(applyCaptions(lines.map((t, i) => makeCaption(t, times[i].start, times[i].end))));
    close();
  };
  const num = 'h-8 w-full rounded-md bg-field px-2 text-[13px] tabular-nums';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Time your captions"
      onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <div className="w-[400px] bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3 text-[13px]">
        <h3 className="m-0 text-sm font-semibold">Time {lines.length} caption{lines.length === 1 ? '' : 's'}</h3>
        <label className={`flex gap-2.5 items-start rounded-lg p-2.5 cursor-pointer ${mode === 'tap' ? 'bg-sel ring-1 ring-mint/60' : 'bg-bg'} ${dur > 0 ? '' : 'opacity-50'}`}>
          <input type="radio" name="timing" checked={mode === 'tap'} disabled={dur <= 0} onChange={() => setMode('tap')} className="mt-0.5" />
          <span className="flex flex-col gap-0.5"><span className="font-semibold">Tap to sync</span>
            <span className="text-muted text-xs">The video plays. Press Space when each line starts.{dur > 0 ? '' : ' Add a video first.'}</span></span>
        </label>
        <label className={`flex gap-2.5 items-start rounded-lg p-2.5 cursor-pointer ${mode === 'spread' ? 'bg-sel ring-1 ring-mint/60' : 'bg-bg'}`}>
          <input type="radio" name="timing" checked={mode === 'spread'} onChange={() => setMode('spread')} className="mt-0.5" />
          <span className="flex flex-col gap-0.5 flex-1"><span className="font-semibold">Spread evenly</span>
            <span className="text-muted text-xs">Every line gets the same time between start and end.</span>
            {mode === 'spread' && (
              <span className="grid grid-cols-2 gap-2 mt-1.5">
                <span className="flex flex-col gap-1 text-muted text-xs">Start (s)
                  <input aria-label="Start (seconds)" type="number" min={0} step={0.1} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value)))} className={num} /></span>
                <span className="flex flex-col gap-1 text-muted text-xs">End (s)
                  <input aria-label="End (seconds)" type="number" min={0} max={dur > 0 ? dur : undefined} step={0.1} value={end}
                    onChange={(e) => setEnd(dur > 0 ? Math.min(dur, Number(e.target.value)) : Number(e.target.value))} className={num} /></span>
              </span>
            )}
          </span>
        </label>
        {mode === 'spread' && !valid && <p className="m-0 text-[#ffb4b4] text-xs">End must be after start, with at least 0.3 s per line.</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={close}>Cancel</button>
          <button type="button" autoFocus disabled={!valid} className="btn-primary h-8 px-3 text-xs" onClick={go}>{mode === 'tap' ? 'Start tapping' : 'Add captions'}</button>
        </div>
      </div>
    </div>
  );
}

/** Tap to sync: the video plays; Space (or the big button) marks when the shown line starts. */
function TapSync({ lines }: { lines: string[] }) {
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const rate = useEditor((s) => s.playbackRate);
  const dur = useProjectStore((s) => (s.project ? videoDuration(s.project) : 0));
  const [taps, setTaps] = useState<number[]>([]);
  const tapsRef = useRef(taps);
  tapsRef.current = taps;
  const ended = dur > 0 && time >= dur - 0.05;
  const allDone = taps.length >= lines.length;

  useEffect(() => {
    const ed = useEditor.getState();
    ed.seek(0);
    ed.set({ playing: true, playbackRate: 1, selection: null });
    return () => useEditor.getState().set({ playing: false, playbackRate: 1 });
  }, []);

  const close = () => useFlow.setState({ step: null });
  const tap = () => {
    const ed = useEditor.getState();
    const cur = tapsRef.current;
    if (cur.length >= lines.length || (dur > 0 && ed.time >= dur)) return;
    if (cur.length && ed.time <= cur[cur.length - 1] + 0.05) return; // double tap
    if (!ed.playing) ed.set({ playing: true });
    setTaps([...cur, round(ed.time)]);
  };
  const back = () => {
    const cur = tapsRef.current;
    if (!cur.length) return;
    const ed = useEditor.getState();
    ed.seek(Math.max(0, cur[cur.length - 1] - 1));
    ed.set({ playing: true });
    setTaps(cur.slice(0, -1));
  };
  const finish = () => {
    const cur = tapsRef.current;
    if (!cur.length) return close();
    const times = tapSyncTimes(cur, dur);
    useEditor.getState().set({ playing: false });
    const n = applyCaptions(times.map((t, i) => makeCaption(lines[i], t.start, t.end)));
    close();
    afterAdd(n);
    if (n < lines.length) useEditor.getState().toast({ kind: 'info', text: `${lines.length - n} line${lines.length - n === 1 ? ' was' : 's were'} not tapped and not added.` });
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const tapRef = useRef(tap);
  tapRef.current = tap;
  const backRef = useRef(back);
  backRef.current = back;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!['Space', 'Backspace', 'Escape', 'Enter'].includes(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Space') tapRef.current();
      else if (e.code === 'Backspace') backRef.current();
      else if (e.code === 'Escape') close();
      else if (tapsRef.current.length) finishRef.current();
    };
    window.addEventListener('keydown', onKey, true); // before the editor's own shortcuts
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const cur = lines[taps.length];
  const next = lines[taps.length + 1];
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 h-[44vh] min-h-[260px] bg-bg/95 border-t border-line2 backdrop-blur flex flex-col items-center justify-center gap-3 p-4"
      role="dialog" aria-label="Tap to sync">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="tabular-nums">Line {Math.min(taps.length + 1, lines.length)} / {lines.length}</span>
        <span className="tabular-nums">{formatTenths(time)}{dur > 0 ? ` / ${formatTenths(dur)}` : ''}</span>
        <Segmented label="Playback speed" size="sm" value={rate} onChange={(v) => useEditor.getState().set({ playbackRate: v })}
          options={[{ value: 0.75, label: '0.75x' }, { value: 1, label: '1x' }]} />
      </div>
      {!allDone ? (
        <>
          <p className="m-0 text-[28px] leading-tight font-bold text-center whitespace-pre-line max-w-[900px]" aria-live="polite">{cur}</p>
          <p className="m-0 text-base text-muted text-center whitespace-pre-line max-w-[900px] min-h-[1.5em]">{next ? `Next: ${next}` : 'Last line'}</p>
        </>
      ) : (
        <p className="m-0 text-lg font-semibold">All {lines.length} lines timed.</p>
      )}
      {ended && !allDone && <p className="m-0 text-[#f3d98a] text-xs">The video ended. {lines.length - taps.length} line{lines.length - taps.length === 1 ? ' is' : 's are'} not timed: press Backspace to go back, or add the timed ones.</p>}
      <div className="flex items-center gap-2">
        {!allDone && !ended && (
          <button type="button" onClick={tap} className="btn-primary h-14 px-10 text-base">{taps.length ? 'Next line starts' : 'Line starts'} <kbd className="ml-2 text-xs opacity-70">Space</kbd></button>
        )}
        {!playing && !allDone && !ended && taps.length > 0 && <span className="text-faint text-xs">Paused</span>}
        {(allDone || ended) && taps.length > 0 && (
          <button type="button" autoFocus onClick={finish} className="btn-primary h-11 px-6 text-sm">Add {taps.length} caption{taps.length === 1 ? '' : 's'} to the timeline <kbd className="ml-2 text-xs opacity-70">Enter</kbd></button>
        )}
      </div>
      <p className="m-0 text-faint text-xs">Space: line starts · Backspace: back one line · Esc: cancel{taps.length ? ' · Enter: add what is timed' : ''}</p>
      <button type="button" onClick={close} className="absolute top-3 right-3 h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel">Cancel</button>
    </div>
  );
}

export default function CaptionsPanel() {
  const tab = useEditor((s) => s.captionsTab);
  const step = useFlow((s) => s.step);
  useEffect(() => () => useFlow.setState({ step: null }), []);
  return (
    <div className="p-3 flex flex-col gap-2 text-[13px]">
      <ReplaceDialog />
      {step?.kind === 'timing' && <TimingDialog lines={step.lines} />}
      {step?.kind === 'tap' && <TapSync lines={step.lines} />}
      {tab === 'paste' && <PasteText />}
      {tab === 'upload' && <UploadFile />}
      {tab === 'list' && <CaptionList />}
    </div>
  );
}

const Title = ({ children, help }: { children: string; help?: string }) => (
  <div className="flex flex-col gap-1">
    <h2 className="m-0 text-sm font-semibold">{children}</h2>
    {help && <p className="m-0 text-muted text-xs leading-snug">{help}</p>}
  </div>
);

// ---------------------------------------------------------------------------
// Paste text
// ---------------------------------------------------------------------------

function PasteText() {
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseCaptions(text), [text]);
  const add = async () => {
    if (await addFrom(parsed)) setText('');
  };
  return (
    <>
      <Title help={'One line = one caption. Use " / " or "|" for a line break inside a caption. SRT and VTT keep their own times.'}>Paste text</Title>
      <label className="sr-only" htmlFor="paste-script">Caption text</label>
      <textarea id="paste-script" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Vanakkam friends\nNaan content sales-la / work panren\nIndha video-la oru tip solren'}
        className="rounded-lg bg-field text-ink p-2.5 leading-relaxed resize-y placeholder:text-[#6b6b75]" />
      <span className="text-faint text-xs" aria-live="polite">{parsed.captions.length} caption{parsed.captions.length === 1 ? '' : 's'}{parsed.format !== 'plain' ? ` · ${parsed.format === 'words' ? 'word timings' : parsed.format.toUpperCase()} detected, times kept` : ''}</span>
      <button type="button" disabled={!parsed.captions.length} onClick={() => void add()} className="btn-primary h-10 text-sm">Add captions</button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Upload file
// ---------------------------------------------------------------------------

function UploadFile() {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useEditor((s) => s.toast);

  async function handle(file: File) {
    if (!/\.(txt|srt|vtt)$/i.test(file.name)) {
      toast({ kind: 'error', text: 'Please choose a .srt, .vtt or .txt file.' });
      return;
    }
    setBusy(true);
    try {
      const r = parseCaptions(await file.text());
      if (!r.captions.length) toast({ kind: 'error', text: `No captions found in ${file.name}.` });
      else await addFrom(r);
    } catch (e) {
      toast({ kind: 'error', text: e instanceof Error ? e.message : 'Import failed' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title help="SRT and VTT keep their own times. In .txt files each line is one caption; you then choose how to time them.">Upload file</Title>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) void handle(f); }}
        className={`border border-dashed rounded-lg px-3 py-5 flex flex-col items-center gap-1.5 text-center ${over ? 'border-mint bg-[#14201c]' : 'border-line3'}`}>
        <Icons.Upload size={22} strokeWidth={1.8} className="text-mint" />
        <span className="font-semibold">Drop a caption file here</span>
        <span className="text-muted text-xs">.srt, .vtt or .txt</span>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="btn-soft mt-1 h-8 px-3 text-xs font-normal">{busy ? 'Reading…' : 'Browse files'}</button>
        <input ref={fileRef} type="file" accept=".srt,.vtt,.txt,text/plain,text/vtt" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handle(f); }} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Caption list
// ---------------------------------------------------------------------------

function CaptionList() {
  const captions = useProjectStore((s) => s.project?.captions ?? []);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const seek = useEditor((s) => s.seek);
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return sortCaptions(captions).filter((c) => !s || c.text.toLowerCase().includes(s));
  }, [captions, q]);
  const overlaps = useMemo(() => overlappingIds(captions), [captions]);
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const selRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    selRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selection]);

  return (
    <>
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold flex-1">Caption list</h2>
        <span className="text-faint text-xs">{rows.length} / {captions.length}</span>
      </div>
      {overlaps.size > 0 && (
        <div className="flex items-center gap-2 rounded-md bg-[#2a2414] px-2 py-1.5 text-xs" role="status">
          <span className="flex-1 text-[#f3d98a]">{overlaps.size} captions overlap in time and show on top of each other.</span>
          <button type="button" className="btn-primary h-7 px-2.5 text-xs" onClick={() => {
            update((p) => ({ ...p, captions: fixOverlaps(p.captions) }));
            toast({ kind: 'success', text: 'Overlaps fixed: each caption now ends where the next one starts' });
          }}>Fix overlaps</button>
        </div>
      )}
      <input aria-label="Search captions" placeholder="Search captions…" value={q} onChange={(e) => setQ(e.target.value)} className={sel} />
      {rows.length === 0 && <p className="text-muted m-0 text-xs">{captions.length ? 'No captions match.' : 'No captions yet. Use Paste text or Upload file.'}</p>}
      <div className="flex flex-col gap-1.5">
        {rows.map((c) => {
          const on = selection?.kind === 'caption' && selection.id === c.id;
          return (
            <div key={c.id} ref={on ? selRef : undefined}
              className={`flex flex-col gap-1 px-2 py-1.5 rounded-md ${on ? 'bg-sel ring-1 ring-mint/70' : 'bg-raised hover:bg-hover'}`}>
              <button type="button" onClick={() => { select({ kind: 'caption', id: c.id }); seek(c.start); }}
                className="text-left flex flex-col gap-0.5 bg-transparent text-ink">
                <span className="text-[11px] text-faint tabular-nums flex items-center gap-1.5">{formatTenths(c.start)} → {formatTenths(c.end)}
                  {overlaps.has(c.id) && <span className="text-[10px] px-1 rounded bg-[#3a3016] text-[#f3d98a]">Overlaps</span>}</span>
                {!on && <span className="whitespace-pre-line leading-snug">{c.text}</span>}
              </button>
              {on && (
                <textarea aria-label="Caption text" value={c.text} rows={Math.max(1, c.text.split('\n').length)}
                  onChange={(e) => { beginGesture(); updateCaption(c.id, (x) => setCaptionText(x, e.target.value)); }}
                  onBlur={endGesture}
                  className="bg-field text-ink rounded px-2 py-1 leading-snug resize-y" />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// Captions views: Paste text · Upload file · Caption list.
// Captions come from pasted text or a caption file (.srt, .vtt, .txt). SRT/VTT keep their own times; plain text is
// timed with Tap to sync (default) or Spread evenly. Adding captions to a project that has some asks
// "Replace existing captions?" first, and the replace is one undo step.

import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useEditor, type CaptionsTab } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { defaultCaptionStyle } from '../store/settingsStore';
import { cleanBlockTimes, parseCaptions, type ParsedCaption, type ParseResult } from '../lib/parseCaptions';
import { defaultY } from '../lib/presets';
import {
  fixOverlaps, overlappingIds, replaceCaptions, retimeCaption, round, setCaptionText, sortCaptions, spreadEvenly, tapSyncTimes, uid,
  videoDuration, canAddCaptionAt,
} from '../lib/projectOps';
import { alignTiming, estimateTiming, timeWithGoogle } from '../lib/api';
import { formatTenths } from '../lib/time';
import type { Caption, Project } from '../types';
import { Dialog, Icons, Segmented, Help, MoreMenu } from './ui';
import { applyLook } from '../lib/storyLooks';
import { parseKeywords } from '../../../shared/stack.ts';
import { useSettings } from '../store/settingsStore';
import { askReplaceExisting, useReplaceDialog } from '../lib/replaceDialog';
import { ADD_CAPTION_BLOCKED, addCaptionAtPlayhead, applyCaptions } from '../lib/editorActions';
import { GOOGLE_OPTION, googleErrorText, googleToast, NO_GOOGLE_KEY, timeCaptionsWithGoogle, useGoogleKey, withGoogleTimes } from '../lib/googleTiming';
import { GoogleTimingOption, TimingOption } from './TimingOptions';

export const CAPTION_VIEWS: [CaptionsTab, string][] = [
  ['paste', 'Paste text'], ['upload', 'Upload file'], ['list', 'Caption list'],
];

const sel = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';

// ---------------------------------------------------------------------------
// Flow: replace prompt -> (plain text) timing choice -> tap to sync
// ---------------------------------------------------------------------------

type Sections = (string | undefined)[];
type Block = ParsedCaption & { start: number; end: number };
type Step = null | { kind: 'timing'; lines: string[]; sections?: Sections } | { kind: 'tap'; lines: string[]; sections?: Sections; fineTune?: string[] }
  | { kind: 'blocks'; caps: Block[] };
const useFlow = create<{ step: Step }>(() => ({ step: null }));

/** Line breaks in pasted / uploaded text are the writer's own (manualLines): looks keep them. */
function makeCaption(text: string, start: number, end: number, words?: Caption['words'], manualLines = text.includes('\n')): Caption {
  const p = useProjectStore.getState().project!;
  return {
    id: uid('c'), text, start: round(start), end: round(end), x: 0.5, y: defaultY(p.ratio), maxWidth: 0.8,
    script: 'tanglish', style: { ...defaultCaptionStyle(p.ratio) }, words, ...(manualLines ? { manualLines: true } : {}),
  };
}

/** Add captions (replacing the old ones) + "##" section markers in ONE undo step. */
function commitCaptions(caps: Caption[], sections: Sections = [], estimated = false, exact = false): number {
  useProjectStore.getState().update((q) => {
    const sorted = sortCaptions(caps);
    const markers = caps.flatMap((c, i) => (sections[i] ? [{ id: uid('mk'), time: c.start, label: sections[i]!, kind: 'section' as const }] : []));
    return {
      ...q, captions: replaceCaptions(sorted, videoDuration(q)),
      markers: [...(q.markers ?? []).filter((m) => m.kind !== 'section'), ...markers],
      captionTiming: estimated ? { estimated: true, shift: 0 } : exact ? { estimated: false, shift: 0 } : undefined,
    };
  });
  return caps.length;
}

function afterAdd(n: number) {
  const ed = useEditor.getState();
  ed.toast({ kind: 'success', text: `Added ${n} caption${n === 1 ? '' : 's'}` });
  ed.set({ captionsTab: 'list' });
}

/** Paste / Upload entry point. Returns false when there was nothing to add or the user cancelled. */
async function addFrom(r: ParseResult): Promise<boolean> {
  const ed = useEditor.getState();
  if (r.error || !r.captions.length) {
    ed.toast({ kind: 'error', text: r.error ?? 'No captions found.' });
    return false;
  }
  const choice = await askReplaceExisting(useProjectStore.getState().project!.captions.length);
  if (!choice) return false;
  if (r.format === 'blocks') {
    // Time blocks keep their lines and "##" sections. With a video that has sound: choose "Match to audio" (the
    // pasted times are moved to the real pauses) or "Keep my times exactly" (clamped to the video, no overlaps).
    const p = useProjectStore.getState().project!;
    const caps = cleanBlockTimes(r.captions, videoDuration(p));
    if (hasVideoAudio(p)) useFlow.setState({ step: { kind: 'blocks', caps } });
    else commitBlocks(caps);
  } else if (r.timed) {
    const words = (c: ParsedCaption) => c.words?.map((w) => ({ text: w.text, start: w.start, end: w.end }));
    afterAdd(applyCaptions(r.captions.map((c) => makeCaption(c.text, c.start!, c.end!, words(c)))));
  } else {
    useFlow.setState({ step: { kind: 'timing', lines: r.captions.map((c) => c.text), sections: r.captions.map((c) => c.section) } });
  }
  return true;
}

const hasVideoAudio = (p: Project) =>
  videoDuration(p) > 0 && p.videoTrack.some((c) => p.media.find((m) => m.id === c.mediaId)?.hasAudio !== false);

/** Time blocks with their pasted times (exactly). One undo step. */
function commitBlocks(caps: Block[]) {
  afterAdd(commitCaptions(caps.map((c) => makeCaption(c.text, c.start, c.end, undefined, true)), caps.map((c) => c.section)));
}

/** Time blocks matched to the audio; on failure the pasted times are kept. One undo step. */
async function commitBlocksMatched(caps: Block[]) {
  const ed = useEditor.getState();
  try {
    const r = await alignTiming(useProjectStore.getState().project!, caps.map((c) => ({ text: c.text, start: c.start, end: c.end })));
    if (r.times.length !== caps.length) throw new Error('The audio match returned a different number of captions.');
    afterAdd(commitCaptions(caps.map((c, i) => makeCaption(c.text, r.times[i].start, r.times[i].end, r.times[i].words, true)), caps.map((c) => c.section), true));
    ed.toast({ kind: 'info', text: 'Times matched to the pauses in the audio. Check them while playing.' });
  } catch (e) {
    commitBlocks(caps);
    ed.toast({ kind: 'error', text: `Could not match to the audio, your times were kept. ${e instanceof Error ? e.message : ''}`.trim() });
  }
}

/** Time blocks timed with Google (lines kept exactly). One undo step; on failure nothing is added (returns false). */
async function commitBlocksGoogle(caps: Block[]): Promise<boolean> {
  const ed = useEditor.getState();
  const made = caps.map((c) => makeCaption(c.text, c.start, c.end, undefined, true));
  try {
    const r = await timeWithGoogle(useProjectStore.getState().project!, made.map((c) => ({ id: c.id, text: c.text })));
    afterAdd(commitCaptions(withGoogleTimes(made, r), caps.map((c) => c.section), false, true));
    ed.toast({ kind: 'info', text: googleToast(made.length, r) });
    for (const w of r.warnings) ed.toast({ kind: 'info', text: w });
    return true;
  } catch (e) {
    ed.toast({ kind: 'error', text: googleErrorText(e) });
    return false;
  }
}

/** Plain-text lines timed with Google. The captions are made first with temporary even times (so they have ids), then
 *  added together with Google's times in ONE store update (one undo step). Throws on failure/cancel: nothing is added. */
export async function commitLinesGoogle(lines: string[], sections?: Sections, signal?: AbortSignal): Promise<void> {
  const p = useProjectStore.getState().project!;
  const dur = videoDuration(p);
  const temp = spreadEvenly(lines.length, 0, dur > 0 ? dur : lines.length * 2);
  const made = lines.map((t, i) => makeCaption(t, temp[i].start, temp[i].end));
  const r = await timeWithGoogle(p, made.map((c) => ({ id: c.id, text: c.text })), signal);
  afterAdd(commitCaptions(withGoogleTimes(made, r), sections, false, true));
  const ed = useEditor.getState();
  ed.toast({ kind: 'info', text: `${googleToast(made.length, r)}. Ctrl+Z to undo.` });
  for (const w of r.warnings) ed.toast({ kind: 'info', text: w });
}

/** "Match timing to audio" in the Caption list: current times are the anchors; text and lines unchanged. One undo step. */
async function rematchCaptions(): Promise<void> {
  const ed = useEditor.getState();
  const p = useProjectStore.getState().project!;
  const caps = sortCaptions(p.captions);
  try {
    const r = await alignTiming(p, caps.map((c) => ({ text: c.text, start: c.start, end: c.end })));
    if (r.times.length !== caps.length) throw new Error('The audio match returned a different number of captions.');
    const byId = new Map(caps.map((c, i) => [c.id, r.times[i]]));
    useProjectStore.getState().update((q) => ({
      ...q,
      captions: replaceCaptions(q.captions.map((c) => {
        const t = byId.get(c.id);
        return t ? { ...c, start: t.start, end: t.end, words: t.words } : c;
      }), videoDuration(q)),
      captionTiming: { estimated: true, shift: 0 },
    }));
    ed.toast({ kind: 'success', text: `${caps.length} caption${caps.length === 1 ? '' : 's'} matched to the audio. Ctrl+Z to undo.` });
  } catch (e) {
    ed.toast({ kind: 'error', text: e instanceof Error ? e.message : 'Could not read the audio.' });
  }
}

function BlockTimingDialog({ caps }: { caps: Block[] }) {
  const [mode, setMode] = useState<'match' | 'keep' | 'google'>('match');
  const [busy, setBusy] = useState(false);
  const hasGoogle = useGoogleKey();
  const close = () => useFlow.setState({ step: null });
  const go = async () => {
    if (busy) return;
    if (mode === 'keep') commitBlocks(caps);
    else if (mode === 'google') {
      setBusy(true);
      const ok = await commitBlocksGoogle(caps);
      setBusy(false);
      if (!ok) return; // nothing added: the dialog stays open to choose again
    } else {
      setBusy(true);
      await commitBlocksMatched(caps);
      setBusy(false);
    }
    close();
  };
  const set = (v: string) => setMode(v as typeof mode);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Time blocks timing"
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) close(); }}>
      <div className="w-[400px] bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3 text-[13px]">
        <h3 className="m-0 text-sm font-semibold">{caps.length} time block{caps.length === 1 ? '' : 's'}</h3>
        <GoogleTimingOption name="block-timing" mode={mode} setMode={set} hasKey={hasGoogle} />
        <TimingOption name="block-timing" value="match" mode={mode} setMode={set} label="Match to audio (recommended)"
          description="Your times are moved to the nearest real pauses in the speech. Lines stay exactly as written." />
        <TimingOption name="block-timing" value="keep" mode={mode} setMode={set} label="Keep my times exactly" description="Use the times as written." />
        <div className="flex gap-2 justify-end">
          <button type="button" disabled={busy} className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={close}>Cancel</button>
          <button type="button" autoFocus disabled={busy} className="btn-primary h-8 px-3 text-xs" onClick={() => void go()}>{busy ? (mode === 'google' ? 'Google is listening…' : 'Reading audio…') : 'Add captions'}</button>
        </div>
      </div>
    </div>
  );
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

type LineMode = 'google' | 'estimate' | 'tap' | 'spread';

/** Default choice for plain-text lines: Google when a key is saved (and there is a video), else Estimate, else Spread. */
export const defaultLineMode = (hasGoogle: boolean, dur: number): LineMode => (dur > 0 ? (hasGoogle ? 'google' : 'estimate') : 'spread');

export function TimingDialog({ lines, sections }: { lines: string[]; sections?: Sections }) {
  const dur = useProjectStore((s) => (s.project ? videoDuration(s.project) : 0));
  const hasGoogle = useGoogleKey();
  const [mode, setModeRaw] = useState<LineMode>(defaultLineMode(hasGoogle, dur));
  const touched = useRef(false);
  const setMode = (v: string) => { touched.current = true; setModeRaw(v as LineMode); };
  useEffect(() => { if (!touched.current) setModeRaw(defaultLineMode(hasGoogle, dur)); }, [hasGoogle, dur]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(round(dur > 0 ? dur : lines.length * 2));
  const close = () => useFlow.setState({ step: null });
  const cancel = () => {
    if (abort.current) { abort.current.abort(); abort.current = null; setBusy(false); return; }
    close();
  };
  const valid = mode === 'google' ? dur > 0 && hasGoogle : mode !== 'spread' ? dur > 0 : end - start >= 0.3 * lines.length && start >= 0;
  const go = async () => {
    if (!valid || busy) return;
    setError('');
    if (mode === 'tap') {
      useFlow.setState({ step: { kind: 'tap', lines, sections } });
      return;
    }
    if (mode === 'google') {
      const ac = new AbortController();
      abort.current = ac;
      setBusy(true);
      try {
        await commitLinesGoogle(lines, sections, ac.signal);
        close();
      } catch (e) {
        // Nothing was added: the dialog stays open so another option can be picked.
        if (!ac.signal.aborted) setError(googleErrorText(e));
      } finally {
        if (abort.current === ac) abort.current = null;
        setBusy(false);
      }
      return;
    }
    if (mode === 'estimate') {
      setBusy(true);
      try {
        const r = await estimateTiming(useProjectStore.getState().project!, lines);
        afterAdd(commitCaptions(lines.map((t, i) => makeCaption(t, r.times[i].start, r.times[i].end)), sections, true));
        useEditor.getState().toast({ kind: 'info', text: 'Timing is estimated, check it. Use "Shift all captions" in the list if it is early or late.' });
      } catch (e) {
        useEditor.getState().toast({ kind: 'error', text: e instanceof Error ? e.message : 'Could not read the audio.' });
      } finally {
        setBusy(false);
      }
      close();
      return;
    }
    const times = spreadEvenly(lines.length, start, end);
    afterAdd(commitCaptions(lines.map((t, i) => makeCaption(t, times[i].start, times[i].end)), sections));
    close();
  };
  const num = 'h-8 w-full rounded-md bg-field px-2 text-[13px] tabular-nums';
  const noVideo = dur > 0 ? undefined : <span className="text-xs">Add a video first.</span>;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Time your captions"
      onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }}>
      <div className="w-[400px] bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3 text-[13px]">
        <h3 className="m-0 text-sm font-semibold">Time {lines.length} caption{lines.length === 1 ? '' : 's'}</h3>
        <GoogleTimingOption name="timing" mode={mode} setMode={setMode} hasKey={hasGoogle} hasAudio={dur > 0} />
        <TimingOption name="timing" value="estimate" mode={mode} setMode={setMode} disabled={dur <= 0} note={noVideo} label="Estimate from audio"
          description="Instant. Lines are spread over the speech, skipping pauses. Check it afterwards." />
        <TimingOption name="timing" value="tap" mode={mode} setMode={setMode} disabled={dur <= 0} note={noVideo} label="Tap to sync"
          description="The video plays. Press Space when each line starts." />
        <TimingOption name="timing" value="spread" mode={mode} setMode={setMode} label="Spread evenly" description="Every line gets the same time between start and end.">
          {mode === 'spread' && (
            <span className="grid grid-cols-2 gap-2 mt-1.5">
              <span className="flex flex-col gap-1 text-muted text-xs">Start (s)
                <input aria-label="Start (seconds)" type="number" min={0} step={0.1} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value)))} className={num} /></span>
              <span className="flex flex-col gap-1 text-muted text-xs">End (s)
                <input aria-label="End (seconds)" type="number" min={0} max={dur > 0 ? dur : undefined} step={0.1} value={end}
                  onChange={(e) => setEnd(dur > 0 ? Math.min(dur, Number(e.target.value)) : Number(e.target.value))} className={num} /></span>
            </span>
          )}
        </TimingOption>
        {mode === 'spread' && !valid && <p className="m-0 text-[#ffb4b4] text-xs">End must be after start, with at least 0.3 s per line.</p>}
        {error && <p className="m-0 text-[#ffb4b4] text-xs" role="alert">{error} Pick another option or try again.</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={cancel}>Cancel</button>
          <button type="button" autoFocus disabled={!valid || busy} className="btn-primary h-8 px-3 text-xs" onClick={() => void go()}>
            {busy ? (mode === 'google' ? 'Timing with Google…' : 'Reading audio…') : mode === 'tap' ? 'Start tapping' : 'Add captions'}</button>
        </div>
      </div>
    </div>
  );
}

/** Tap to sync: the video plays; Space (or the big button) marks when the shown line starts. */
function TapSync({ lines, sections, fineTune }: { lines: string[]; sections?: Sections; fineTune?: string[] }) {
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
    const first = fineTune ? useProjectStore.getState().project?.captions.find((c) => c.id === fineTune[0]) : undefined;
    ed.seek(first ? Math.max(0, first.start - 1) : 0);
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
    useEditor.getState().set({ playing: false });
    if (fineTune) {
      // Fine-tune a range: new starts for the tapped captions; the last one keeps its end.
      const ids = fineTune.slice(0, cur.length);
      useProjectStore.getState().update((q) => {
        const lastEnd = q.captions.find((c) => c.id === ids[ids.length - 1])?.end ?? dur;
        const caps = q.captions.map((c) => {
          const i = ids.indexOf(c.id);
          if (i < 0) return c;
          return retimeCaption(c, cur[i], i + 1 < cur.length ? cur[i + 1] : Math.max(cur[i] + 0.3, lastEnd));
        });
        return { ...q, captions: caps };
      });
      close();
      useEditor.getState().toast({ kind: 'success', text: `${ids.length} caption${ids.length === 1 ? '' : 's'} re-timed` });
      return;
    }
    const times = tapSyncTimes(cur, dur);
    const n = commitCaptions(times.map((t, i) => makeCaption(lines[i], t.start, t.end)), sections);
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
    <div className="p-3 flex flex-col gap-2 text-[13px] min-w-0">
      <ReplaceDialog />
      {step?.kind === 'timing' && <TimingDialog lines={step.lines} sections={step.sections} />}
      {step?.kind === 'tap' && <TapSync lines={step.lines} sections={step.sections} fineTune={step.fineTune} />}
      {step?.kind === 'blocks' && <BlockTimingDialog caps={step.caps} />}
      {tab === 'paste' && <PasteText />}
      {tab === 'upload' && <UploadFile />}
      {tab === 'list' && <CaptionList />}
    </div>
  );
}

const Title = ({ children, help }: { children: string; help?: string }) => (
  <div className="flex items-center gap-2 min-h-7">
    <h2 className="m-0 text-sm font-semibold">{children}</h2>
    {help && <Help text={help} />}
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
      <Title help={'One line = one caption. Use " / " or "|" for a line break inside a caption. SRT, VTT and time blocks ("00:00 - 00:03", then the caption\'s lines) keep their own times.'}>Paste text</Title>
      <label className="sr-only" htmlFor="paste-script">Caption text</label>
      <textarea id="paste-script" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Vanakkam friends\nNaan content sales-la / work panren\nIndha video-la oru tip solren'}
        className="rounded-lg bg-field text-ink p-2.5 leading-relaxed resize-y placeholder:text-[#6b6b75]" />
      {parsed.error
        ? <span className="text-red-400 text-xs" role="alert">{parsed.error}</span>
        : <span className="text-faint text-xs" aria-live="polite">{parsed.captions.length} caption{parsed.captions.length === 1 ? '' : 's'}{parsed.format !== 'plain' ? ` · ${parsed.format === 'words' ? 'word timings' : parsed.format === 'blocks' ? 'time blocks' : parsed.format.toUpperCase()} detected, times kept` : ''}</span>}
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
      if (r.error) toast({ kind: 'error', text: `${file.name}: ${r.error}` });
      else if (!r.captions.length) toast({ kind: 'error', text: `No captions found in ${file.name}.` });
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

/** Caption list header: title + count, then Add caption (primary), Split into lines and a "Timing" menu (Match to audio, Time with Google). */
export function CaptionListToolbar({ shown, total, canMatch, hasGoogle, matching, googling, onSplit, onMatch, onGoogle, onAdd, canAdd = true }: {
  shown: number; total: number; canMatch: boolean; hasGoogle: boolean; matching: boolean; googling: boolean;
  onSplit: () => void; onMatch: () => void; onGoogle: () => void; onAdd?: () => void; canAdd?: boolean;
}) {
  const b = 'btn-soft h-8 px-2 text-xs whitespace-nowrap';
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold flex-1">Caption list</h2>
        <span className="text-faint text-xs">{shown} / {total}</span>
      </div>
      <div className="flex flex-wrap gap-1.5 min-w-0" role="toolbar" aria-label="Caption list tools">
        <button type="button" disabled={!onAdd || !canAdd} onClick={onAdd} className="btn-primary h-8 px-2.5 text-xs whitespace-nowrap"
          title={canAdd ? 'Add a caption at the playhead (C). Inside a caption, its time is split at the playhead.' : ADD_CAPTION_BLOCKED}>+ Add caption</button>
        <button type="button" disabled={!total} onClick={onSplit} className={b}
          title="Split captions into up to 3 stacked lines with the Story look">Split into lines</button>
        <MoreMenu label={matching ? 'Reading audio…' : googling ? 'Timing with Google…' : 'Timing'} items={[
          { label: 'Match to audio', disabled: !total || matching || !canMatch, run: onMatch,
            title: canMatch ? 'Move each caption\'s start and end to the nearest pauses in the speech (text and lines unchanged)' : 'Add a video with sound first' },
          { label: GOOGLE_OPTION.label, disabled: !total || googling || !canMatch || !hasGoogle, run: onGoogle,
            title: !hasGoogle ? NO_GOOGLE_KEY : canMatch ? `${GOOGLE_OPTION.description} Text and lines unchanged.` : 'Add a video with sound first' },
        ]} />
      </div>
    </div>
  );
}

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
  const [stackOpen, setStackOpen] = useState(false);
  const [matching, setMatching] = useState(false);
  const canMatch = useProjectStore((s) => !!s.project && hasVideoAudio(s.project));
  const [googling, setGoogling] = useState(false);
  const hasGoogle = useGoogleKey();
  const videoTrack = useProjectStore((s) => s.project?.videoTrack);
  const canAdd = useEditor((s) => !!videoTrack && canAddCaptionAt({ videoTrack }, s.time)); // boolean: re-renders only when it flips
  const focusId = useEditor((s) => s.focusCaptionText);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    selRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selection]);
  useEffect(() => {
    // New caption: focus its text box with the text selected, ready to type over.
    if (!focusId || selection?.kind !== 'caption' || selection.id !== focusId || !textRef.current) return;
    textRef.current.focus();
    textRef.current.select();
    useEditor.setState({ focusCaptionText: null });
  }, [focusId, selection, rows]);

  return (
    <>
      <CaptionListToolbar shown={rows.length} total={captions.length} canMatch={canMatch} hasGoogle={hasGoogle} matching={matching} googling={googling}
        onSplit={() => setStackOpen(true)} onAdd={() => addCaptionAtPlayhead()} canAdd={canAdd}
        onMatch={() => { setMatching(true); void rematchCaptions().finally(() => setMatching(false)); }}
        onGoogle={() => { setGoogling(true); void timeCaptionsWithGoogle().finally(() => setGoogling(false)); }} />
      {stackOpen && <AutoStackDialog selectedId={selection?.kind === 'caption' ? selection.id : null} count={captions.length} onClose={() => setStackOpen(false)} />}
      {overlaps.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#2a2414] px-2 py-1.5 text-xs" role="status">
          <span className="flex-1 min-w-0 text-[#f3d98a]">{overlaps.size} captions overlap in time and show on top of each other.</span>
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
                  {overlaps.has(c.id) && <span className="text-[11px] px-1 rounded bg-[#3a3016] text-[#f3d98a]">Overlaps</span>}</span>
                {!on && <span className="whitespace-pre-line leading-snug">{c.text}</span>}
              </button>
              {on && (
                <textarea ref={textRef} aria-label="Caption text" value={c.text} rows={Math.max(1, c.text.split('\n').length)}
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

/** Split into lines: the Story look on the selected (or every) caption. One undo step. */
function AutoStackDialog({ selectedId, count, onClose }: { selectedId: string | null; count: number; onClose: () => void }) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const stopwords = useSettings((s) => s.stopwords);
  const [scope, setScope] = useState<'selected' | 'all'>(selectedId ? 'selected' : 'all');
  const [kw, setKw] = useState('');
  const [oneByOne, setOneByOne] = useState(true);
  const go = () => {
    const ids = scope === 'all' || !selectedId ? undefined : [selectedId];
    let n = 0;
    let j = 0;
    update((p) => {
      const r = applyLook(p, 'story', { keywords: parseKeywords(kw), ids, stopwords: stopwords ?? undefined, numberPop: useSettings.getState().numberPop });
      n = r.count;
      j = r.joined;
      const changed = new Set(r.project.captions.filter((c) => !p.captions.includes(c)).map((c) => c.id));
      return oneByOne ? r.project : { ...r.project, captions: r.project.captions.map((c) => (changed.has(c.id) ? { ...c, lineTiming: 'together' as const } : c)) };
    });
    toast({ kind: 'success', text: `Applied to ${n} captions${j ? ` (${j} short caption${j === 1 ? '' : 's'} joined)` : ''}` });
    onClose();
  };
  return (
    <Dialog title="Split into lines" onClose={onClose}>
      <div className="flex flex-col gap-3 text-[13px]">
        <p className="m-0 text-muted text-xs flex items-center gap-2">Story look, up to 3 lines per caption
          <Help text="The most important line gets the big red style automatically. Long captions are split in two." /></p>
        <Segmented label="Captions" size="sm" value={scope} onChange={setScope}
          options={[{ value: 'selected', label: 'Selected caption' }, { value: 'all', label: `All captions (${count})` }].filter((o) => o.value === 'all' || selectedId) as { value: 'selected' | 'all'; label: string }[]} />
        <label className="flex items-center gap-2"><input type="checkbox" checked={oneByOne} onChange={(e) => setOneByOne(e.target.checked)} />Show lines one at a time</label>
        <details>
          <summary className="cursor-pointer text-mint text-xs select-none">More options</summary>
          <label className="flex flex-col gap-1 pt-2">
            <span className="text-xs text-faint">Keywords (optional, comma separated): a line with one of these gets the big style</span>
            <textarea aria-label="Keywords" value={kw} onChange={(e) => setKw(e.target.value)} rows={2} className="bg-field text-ink rounded px-2 py-1 leading-snug resize-y" />
          </label>
        </details>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-soft h-8 px-3 text-xs" onClick={onClose}>Cancel</button>
          <button type="button" autoFocus className="btn-primary h-8 px-3 text-xs" onClick={go}>Split into lines</button>
        </div>
      </div>
    </Dialog>
  );
}

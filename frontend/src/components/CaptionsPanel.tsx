// Captions views (CapCut-style sub-menu): Auto captions · Local captions ·
// Paste script · Caption list.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useEditor, type CaptionsTab } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { defaultCaptionStyle, useSettings } from '../store/settingsStore';
import {
  ApiError, cancelJob, generateCaptions, pollJob, syncCaptions, type GenerateOptions, type GenerateResult, type KeyPhrase,
} from '../lib/api';
import { parseCaptions, type ParsedCaption } from '../lib/parseCaptions';
import { defaultY } from '../lib/presets';
import { distributeWords, fixOverlaps, mergeCaptions, overlappingIds, setCaptionText, sortCaptions, uid, videoDuration } from '../lib/projectOps';
import { formatTenths } from '../lib/time';
import type { Caption, Project } from '../types';
import { Check, Icons, ProgressBar, Segmented } from './ui';
import { askReplaceExisting, useReplaceDialog } from '../lib/replaceDialog';
import { addLayer, newTextLayer, pruneTracks } from '../lib/layerOps';

export const CAPTION_VIEWS: [CaptionsTab, string][] = [
  ['auto', 'Auto captions'], ['local', 'Local captions'], ['paste', 'Paste script'], ['list', 'Caption list'],
];

function ReplaceDialog() {
  const { count, resolve } = useReplaceDialog();
  if (!resolve) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Replace existing captions">
      <div className="w-[380px] bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3 text-[13px]">
        <h3 className="text-sm font-semibold">This project already has {count} caption{count === 1 ? '' : 's'}</h3>
        <p className="text-muted">Replace them with the new ones, or keep both? Keeping both can put two caption layers on screen at once.</p>
        <div className="flex gap-2 justify-end">
          <button type="button" className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={() => resolve(null)}>Cancel</button>
          <button type="button" className="h-8 px-3 text-xs rounded-md bg-[#26262c] text-ink hover:bg-sel" onClick={() => resolve('keep')}>Keep both</button>
          <button type="button" autoFocus className="btn-primary h-8 px-3 text-xs" onClick={() => resolve('replace')}>Replace existing captions</button>
        </div>
      </div>
    </div>
  );
}

export default function CaptionsPanel() {
  const tab = useEditor((s) => s.captionsTab);
  return (
    <div className="p-3 flex flex-col gap-2 text-[13px]">
      <ReplaceDialog />
      {tab === 'auto' && <AutoCaptions />}
      {tab === 'local' && <LocalCaptions />}
      {tab === 'paste' && <PasteScript />}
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
// Shared: add parsed captions to the project (one undo step)
// ---------------------------------------------------------------------------

const timeline = (p: Project) => ({ media: p.media, videoTrack: p.videoTrack });

/** Turn parsed captions into project captions, syncing timing when asked. */
async function addParsed(parsed: ParsedCaption[], timed: boolean, opts: { sync: boolean; clear: boolean }): Promise<number> {
  const store = useProjectStore.getState();
  const p = store.project!;
  const style = defaultCaptionStyle(p.ratio);
  const y = defaultY(p.ratio);
  const make = (text: string, start: number, end: number, words?: Caption['words']): Caption => ({
    id: uid('c'), text, start, end, x: 0.5, y, maxWidth: 0.8, script: 'tanglish', style: { ...style }, words,
  });
  let caps: Caption[];
  const exact = timed && parsed.length > 0 && parsed.every((c) => c.words?.length);
  if (exact) {
    // Word-timing list: use the given times as they are (no re-sync), word-by-word highlight included.
    caps = parsed.map((c) => make(c.text, c.start!, c.end!, c.words!.map((w) => ({ text: w.text, start: w.start, end: w.end }))));
  } else if (opts.sync && p.videoTrack.length) {
    const res = await syncCaptions({ lines: parsed.map((c) => c.text), projectTimeline: timeline(p), ratio: p.ratio });
    caps = res.captions.map((c) => make(c.text, c.start, c.end, c.words));
  } else if (timed) {
    caps = parsed.map((c) => make(c.text, c.start ?? 0, c.end ?? (c.start ?? 0) + 2, style.wordHighlight ? distributeWords(c.text.split(/\s+/).filter(Boolean), c.start ?? 0, c.end ?? 2) : undefined));
  } else {
    // No timing and no sync: spread evenly over the video by text length.
    const total = Math.max(videoDuration(p), parsed.length * 1.5);
    const weights = parsed.map((c) => Math.max(4, c.text.length));
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = 0;
    caps = parsed.map((c, i) => {
      const d = (total * weights[i]) / sum;
      const cap = make(c.text, +t.toFixed(3), +(t + d).toFixed(3));
      t += d;
      return style.wordHighlight ? { ...cap, words: distributeWords(c.text.split(/\s+/).filter(Boolean), cap.start, cap.end) } : cap;
    });
  }
  // Captions live on one lane: resolve any overlap with existing captions.
  store.update((q) => ({ ...q, captions: mergeCaptions(q.captions, caps, opts.clear ? 'replace' : 'keep') }));
  return caps.length;
}

function useAfterAdd() {
  const set = useEditor((s) => s.set);
  const toast = useEditor((s) => s.toast);
  return (n: number) => {
    toast({ kind: 'success', text: `Added ${n} caption${n === 1 ? '' : 's'}` });
    set({ captionsTab: 'list' });
  };
}

const sel = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';

// ---------------------------------------------------------------------------
// Auto captions
// ---------------------------------------------------------------------------

function AutoCaptions() {
  const defaults = useSettings((s) => s.defaults);
  const spelling = useSettings((s) => s.spelling);
  const wordList = useSettings((s) => s.wordList);
  const hasVideo = useProjectStore((s) => (s.project?.videoTrack.length ?? 0) > 0);
  const edSet = useEditor((s) => s.set);
  const toast = useEditor((s) => s.toast);
  const afterAdd = useAfterAdd();
  const [more, setMore] = useState(false);
  const [o, setO] = useState({
    language: 'tanglish' as GenerateOptions['language'],
    maxLines: defaults.maxLines as number,
    charsPerLine: defaults.charsPerLine,
    wordsPerCaption: 'short' as GenerateOptions['wordsPerCaption'],
    wordHighlight: defaults.wordHighlight,
    autoKeywords: true,
    autoEmoji: false,
    clear: true,
    mode: 'full' as 'full' | 'keyphrases',
  });
  const [running, setRunning] = useState<{ jobId: string; progress: number; step: string } | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abort.current?.abort();
    useEditor.getState().set({ previewCaptions: [] });
  }, []);

  async function run() {
    const p = useProjectStore.getState().project!;
    // Ask first (not after minutes of listening): never silently add a second caption layer.
    let replaceMode: 'replace' | 'keep' = 'replace';
    if (o.mode === 'full') {
      const choice = await askReplaceExisting(p.captions.length);
      if (!choice) return;
      replaceMode = choice;
    } else if (!o.clear) replaceMode = 'keep';
    const base = defaultCaptionStyle(p.ratio);
    const style = { ...base, wordHighlight: o.wordHighlight };
    try {
      const { jobId } = await generateCaptions({
        projectTimeline: timeline(p),
        options: { ...o, ratio: p.ratio, style, charsPerLine: Math.max(6, Math.min(60, o.charsPerLine || 20)) },
        spellingStyle: spelling,
        wordList,
      });
      setRunning({ jobId, progress: 0, step: 'Starting' });
      abort.current = new AbortController();
      const job = await pollJob<GenerateResult>(jobId, (j) => {
        setRunning({ jobId, progress: j.progress, step: j.step });
        // Show caption blocks on the timeline as Whisper finds them.
        if (j.partial?.captions) edSet({ previewCaptions: j.partial.captions });
      }, abort.current.signal, 800);
      edSet({ previewCaptions: [] });
      if (job.status === 'done' && job.result && o.mode === 'keyphrases') {
        const phrases = (job.result as GenerateResult & { phrases?: KeyPhrase[] }).phrases ?? [];
        const n = addKeyPhraseLayers(phrases, o.clear);
        job.result.warnings.forEach((w) => toast({ kind: 'info', text: w }));
        toast({ kind: n ? 'success' : 'info', text: n ? `Added ${n} key-phrase text layers. Edit them in the Text tracks above the captions.` : 'No key phrases found.' });
      } else if (job.status === 'done' && job.result) {
        const caps = job.result.captions;
        useProjectStore.getState().update((q) => ({ ...q, captions: mergeCaptions(q.captions, caps, replaceMode === 'replace' ? 'replace' : 'keep') }));
        job.result.warnings.forEach((w) => toast({ kind: 'info', text: w, action: w.includes('ollama serve') ? { label: 'Try again', run: () => void run() } : undefined }));
        afterAdd(caps.length);
      } else if (job.status === 'error' && job.error) {
        showError(new ApiError(job.error.code, job.error.message));
      }
    } catch (e) {
      showError(e);
    } finally {
      edSet({ previewCaptions: [] });
      setRunning(null);
    }
  }

  function showError(e: unknown) {
    if (!(e instanceof ApiError)) return toast({ kind: 'error', text: String(e) });
    if (e.code === 'aborted') return;
    if (e.code === 'no_speech') {
      toast({ kind: 'error', text: e.message, action: { label: 'Paste captions instead', run: () => edSet({ captionsTab: 'paste' }) } });
    } else if (['ollama_down', 'ollama_model', 'model_download'].includes(e.code)) {
      toast({ kind: 'error', text: e.message, action: { label: 'Try again', run: () => void run() } });
    } else toast({ kind: 'error', text: e.message });
  }

  return (
    <>
      <Title help="Listens to your video and writes Tanglish captions: Tamil in English letters, English words kept as they are.">Auto captions</Title>
      <Segmented label="Caption mode" size="sm" value={o.mode} onChange={(v) => setO({ ...o, mode: v })}
        options={[{ value: 'full', label: 'Full' }, { value: 'keyphrases', label: 'Key phrases only' }]} />
      {o.mode === 'keyphrases' && <p className="m-0 -mt-1 text-faint text-[11px] leading-snug">Picks one short phrase (2–6 words) every 3–6 s and shows it as a Hook stack, or a Big number when it has a number, in the top third.</p>}
      {o.mode === 'keyphrases' && <Check checked={o.clear} onChange={(v) => setO({ ...o, clear: v })}>Replace earlier key phrases</Check>}

      {running ? (
        <div className="flex flex-col gap-2 bg-raised rounded-lg p-2.5" role="status">
          <div className="flex justify-between gap-2 text-xs"><span className="leading-snug">{running.step || 'Working'}…</span><span className="text-mint tabular-nums font-semibold">{Math.round(running.progress * 100)}%</span></div>
          <ProgressBar value={running.progress} />
          <button type="button" className="btn-outline h-8 text-xs" onClick={() => void cancelJob(running.jobId)}>Cancel</button>
        </div>
      ) : (
        <button type="button" disabled={!hasVideo} onClick={run} className="btn-primary h-10 text-sm">Create</button>
      )}
      {!hasVideo && <p className="m-0 text-[#ffb4b4] text-xs">Add a video to the timeline first.</p>}

      <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="flex items-center gap-1 text-xs text-muted hover:text-ink self-start">
        More options <span aria-hidden="true" className={`transition-transform ${more ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {more && (
        <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-muted text-xs">Max lines
              <select className={sel} value={o.maxLines} onChange={(e) => setO({ ...o, maxLines: Number(e.target.value) })}>
                <option value={2}>2 lines</option>
                <option value={1}>1 line</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-muted text-xs">Chars per line
              <input type="number" min={6} max={60} className={sel} value={o.charsPerLine} onChange={(e) => setO({ ...o, charsPerLine: Number(e.target.value) })} />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-muted text-xs">Words per caption
            <select className={sel} value={o.wordsPerCaption} onChange={(e) => setO({ ...o, wordsPerCaption: e.target.value as typeof o.wordsPerCaption })}>
              <option value="short">Short (3–5 words)</option>
              <option value="sentence">Full sentence</option>
              <option value="one">One word at a time</option>
            </select>
          </label>
          <Check checked={o.wordHighlight} onChange={(v) => setO({ ...o, wordHighlight: v })}>Word-by-word highlight</Check>
          <Check checked={o.autoKeywords} onChange={(v) => setO({ ...o, autoKeywords: v })}>Auto-highlight keywords</Check>
          <Check checked={o.autoEmoji} onChange={(v) => setO({ ...o, autoEmoji: v })}>Add emoji automatically</Check>
          <p className="m-0 text-faint text-xs">Spelling follows your Tanglish style in <Link to="/settings" className="text-mint">Settings</Link>.</p>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Local captions (import file)
// ---------------------------------------------------------------------------

function LocalCaptions() {
  const [sync, setSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useEditor((s) => s.toast);
  const afterAdd = useAfterAdd();

  async function handle(file: File) {
    if (!/\.(txt|srt|vtt)$/i.test(file.name)) {
      toast({ kind: 'error', text: 'Please choose a .txt, .srt or .vtt file.' });
      return;
    }
    setBusy(true);
    try {
      const r = parseCaptions(await file.text());
      if (!r.captions.length) {
        toast({ kind: 'error', text: `No captions found in ${file.name}.` });
        return;
      }
      const choice = await askReplaceExisting(useProjectStore.getState().project!.captions.length);
      if (!choice) return;
      afterAdd(await addParsed(r.captions, r.timed, { sync, clear: choice === 'replace' }));
    } catch (e) {
      toast({ kind: 'error', text: e instanceof Error ? e.message : 'Import failed' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title help="Import a caption file. Times in .srt/.vtt are kept unless you sync to the audio.">Local captions</Title>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) void handle(f); }}
        className={`border border-dashed rounded-lg px-3 py-5 flex flex-col items-center gap-1.5 text-center ${over ? 'border-mint bg-[#14201c]' : 'border-line3'}`}>
        <Icons.Upload size={22} strokeWidth={1.8} className="text-mint" />
        <span className="font-semibold">Drop a caption file here</span>
        <span className="text-muted text-xs">.txt, .srt or .vtt (word-timing lists too)</span>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="btn-soft mt-1 h-8 px-3 text-xs font-normal">{busy ? 'Importing…' : 'Browse files'}</button>
        <input ref={fileRef} type="file" accept=".txt,.srt,.vtt,text/plain" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handle(f); }} />
      </div>
      <p className="m-0 text-muted text-xs leading-snug">In .txt files leave a blank line between captions; lines without one stay in the same caption.</p>
      <Check checked={sync} onChange={setSync}>Sync timing to audio</Check>
    </>
  );
}

// ---------------------------------------------------------------------------
// Paste script
// ---------------------------------------------------------------------------

function PasteScript() {
  const [text, setText] = useState('');
  const [sync, setSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useEditor((s) => s.toast);
  const afterAdd = useAfterAdd();
  const parsed = useMemo(() => parseCaptions(text), [text]);

  async function add() {
    if (!parsed.captions.length) return;
    setBusy(true);
    try {
      const choice = await askReplaceExisting(useProjectStore.getState().project!.captions.length);
      if (!choice) return;
      afterAdd(await addParsed(parsed.captions, parsed.timed, { sync, clear: choice === 'replace' }));
      setText('');
    } catch (e) {
      toast({ kind: 'error', text: e instanceof Error ? e.message : 'Could not add captions' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title help="Blank line between captions. Lines without a blank line stay in one caption.">Paste script</Title>
      <label className="sr-only" htmlFor="paste-script">Script</label>
      <textarea id="paste-script" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Vanakkam friends\n\nNaan content sales-la\nwork panren'}
        className="rounded-lg bg-field text-ink p-2.5 leading-relaxed resize-y placeholder:text-[#6b6b75]" />
      <span className="text-faint text-xs" aria-live="polite">{parsed.captions.length} caption{parsed.captions.length === 1 ? '' : 's'}{parsed.format === 'words' ? ` · word timings detected (${parsed.captions.reduce((n, c) => n + (c.words?.length ?? 0), 0)} words, exact times kept)` : parsed.format !== 'plain' ? ` · ${parsed.format.toUpperCase()} detected` : ''}</span>
      {parsed.format !== 'words' && <Check checked={sync} onChange={setSync}>Sync timing to audio</Check>}
      <button type="button" disabled={!parsed.captions.length || busy} onClick={add} className="btn-primary h-10 text-sm">{busy ? 'Syncing…' : 'Add captions'}</button>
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
      {rows.length === 0 && <p className="text-muted m-0 text-xs">{captions.length ? 'No captions match.' : 'No captions yet. Use Auto captions, Local captions or Paste script.'}</p>}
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


/** Key phrases → text layers (Big number when the phrase has a number, else Hook stack). */
function addKeyPhraseLayers(phrases: KeyPhrase[], replace: boolean): number {
  let n = 0;
  useProjectStore.getState().update((p) => {
    let q = replace ? pruneTracks({ ...p, layers: (p.layers ?? []).filter((l) => l.auto !== 'keyphrase') }) : p;
    for (const ph of phrases) {
      const words = ph.text.trim().split(/\s+/);
      const num = words.findIndex((w) => /\d/.test(w));
      let l;
      if (num >= 0) {
        l = newTextLayer('bignum', ph.start, { number: words[num], label: words.filter((_, i) => i !== num).join(' ') });
      } else {
        // Hook stack: small lead-in, BIG key words, small tail.
        const big = words.length <= 2 ? words : words.slice(Math.max(0, words.length - 3), words.length - (words.length > 4 ? 1 : 0));
        const bi = words.indexOf(big[0]);
        l = newTextLayer('hook', ph.start, {
          l1: words.slice(0, bi).join(' '), l2: big.join(' ').toUpperCase(), l3: words.slice(bi + big.length).join(' '),
        });
      }
      l = { ...l, end: Math.max(l.start + 1.2, Math.min(ph.end, l.start + 3)), auto: 'keyphrase' };
      q = addLayer(q, l, 'text');
      n++;
    }
    return q;
  });
  return n;
}

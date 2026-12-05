// Upload: choose/drop a video -> upload -> 540p proxy -> read audio.
// "Open editor" is available as soon as the upload itself finishes.

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icons, Logo, ProgressBar } from '../components/ui';
import { ApiError, cancelJob, pollJob, truncateMedia, uploadMedia, type UploadResult } from '../lib/api';
import { deleteProject, loadProject, saveProject } from '../lib/db';
import { takePendingFile } from '../lib/pending';
import { emptyProject, ratioFor, uid } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import { useSettings } from '../store/settingsStore';
import type { MediaItem, Project } from '../types';

const MAX_SECONDS = 600;
const MAX_BYTES = 500 * 1024 * 1024;
const VIDEO_EXT = ['.mp4', '.mov', '.mkv', '.webm'];

type Stage = 'empty' | 'busy' | 'error';
type Err = { title: string; body: string; action?: { label: string; run: () => void } };
type StepState = { upload: number; proxy: number; audio: number; proxyLabel: string; audioStatus?: string };

/** Read duration in the browser before uploading (fast client-side check). */
function probeDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    const url = URL.createObjectURL(file);
    const done = (d: number) => {
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => done(0); // codec not playable in browser: let the server decide
    setTimeout(() => done(0), 8000);
    v.src = url;
  });
}

const fmtBytes = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

export default function Upload() {
  const nav = useNavigate();
  const previewQuality = useSettings((s) => s.previewQuality);
  const [stage, setStage] = useState<Stage>('empty');
  const [err, setErr] = useState<Err | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ duration?: number; width?: number; height?: number }>({});
  const [steps, setSteps] = useState<StepState>({ upload: 0, proxy: 0, audio: 0, proxyLabel: `Making smooth preview copy (${previewQuality || 540}p)` });
  const [projectId, setProjectId] = useState<string | null>(null);
  const [allDone, setAllDone] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const jobRef = useRef<string | null>(null);
  const pollAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const f = takePendingFile();
    if (f) void start(f);
    return () => pollAbort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    abortRef.current?.();
    pollAbort.current?.abort();
    if (jobRef.current) void cancelJob(jobRef.current);
    if (projectId && !allDone) void deleteProject(projectId);
    jobRef.current = null;
    setProjectId(null);
    setAllDone(false);
    setStage('empty');
    setErr(null);
    setFile(null);
    setSteps({ upload: 0, proxy: 0, audio: 0, proxyLabel: `Making smooth preview copy (${previewQuality || 540}p)` });
  };

  const fail = (e: Err) => {
    setErr(e);
    setStage('error');
  };

  function handleApiError(e: unknown, f: File) {
    if (!(e instanceof ApiError)) return fail({ title: 'Something went wrong', body: String(e) });
    if (e.code === 'aborted') return;
    if (e.code === 'too_long') {
      const id = e.extra.mediaId as string;
      return fail({
        title: 'This video is too long',
        body: e.message,
        action: { label: 'Use first 10 minutes', run: () => void useFirst10(id, f) },
      });
    }
    if (e.code === 'unsupported') return fail({ title: 'This file type is not supported', body: e.message, action: { label: 'Choose another video', run: () => inputRef.current?.click() } });
    if (e.code === 'too_big') return fail({ title: 'This file is too big', body: e.message });
    if (e.code === 'backend_down') return fail({ title: 'Backend not running', body: e.message, action: { label: 'Try again', run: () => void start(f) } });
    fail({ title: 'Upload failed', body: e.message, action: { label: 'Try again', run: () => void start(f) } });
  }

  async function start(f: File) {
    setErr(null);
    setFile(f);
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    if (!VIDEO_EXT.includes(ext)) {
      return fail({
        title: 'This file type is not supported',
        body: `We could not read "${f.name}". Please use an MP4, MOV, MKV or WebM video.`,
        action: { label: 'Choose another video', run: () => inputRef.current?.click() },
      });
    }
    if (f.size > MAX_BYTES) {
      return fail({ title: 'This file is too big', body: `It is ${fmtBytes(f.size)}. The limit is 500 MB — export a smaller copy from your phone or editor and try again.` });
    }
    const d = await probeDuration(f);
    setInfo({ duration: d || undefined });
    let truncateAfter = false;
    if (d > MAX_SECONDS + 0.5) {
      const choice = await new Promise<boolean>((resolve) => {
        fail({
          title: 'This video is too long',
          body: `It is ${Math.round(d / 60)} minutes long. The limit is 10 minutes so captions and export stay fast on your computer.`,
          action: { label: 'Use first 10 minutes', run: () => resolve(true) },
        });
      });
      truncateAfter = choice;
    }
    setStage('busy');
    setSteps((s) => ({ ...s, upload: 0, proxy: 0, audio: 0 }));
    const up = uploadMedia(f, (p) => setSteps((s) => ({ ...s, upload: p })), previewQuality);
    abortRef.current = up.abort;
    try {
      const res = await up.promise;
      abortRef.current = null;
      await afterUpload(res, f);
    } catch (e) {
      abortRef.current = null;
      if (truncateAfter && e instanceof ApiError && e.code === 'too_long') {
        return useFirst10(e.extra.mediaId as string, f);
      }
      handleApiError(e, f);
    }
  }

  async function useFirst10(mediaId: string, f: File) {
    setStage('busy');
    setErr(null);
    setSteps((s) => ({ ...s, upload: 1 }));
    try {
      const res = await truncateMedia(mediaId);
      await afterUpload(res, f);
    } catch (e) {
      handleApiError(e, f);
    }
  }

  async function afterUpload(res: UploadResult, f: File) {
    setSteps((s) => ({ ...s, upload: 1 }));
    setInfo({ duration: res.duration, width: res.width, height: res.height });
    // Create the project right away so "Open editor" works immediately.
    const id = uid('p');
    const media: MediaItem = { ...res.media, duration: res.duration };
    const p: Project = {
      ...emptyProject(id, f.name.replace(/\.[^.]+$/, ''), ratioFor(res.width, res.height)),
      media: [media],
      videoTrack: [{ id: uid('v'), mediaId: res.mediaId, trackStart: 0, in: 0, out: res.duration }],
    };
    await saveProject(p);
    setProjectId(id);
    jobRef.current = res.jobId;

    const ac = new AbortController();
    pollAbort.current = ac;
    try {
      const job = await pollJob<MediaItem>(res.jobId, (j) => {
        if (j.step.startsWith('Making')) setSteps((s) => ({ ...s, proxy: Math.min(1, j.progress / 0.7), proxyLabel: j.step }));
        else if (j.step) setSteps((s) => ({ ...s, proxy: 1, audio: Math.min(1, Math.max(0, (j.progress - 0.72) / 0.28)), audioStatus: j.step }));
      }, ac.signal);
      if (job.status === 'done' && job.result) {
        const latest = (await loadProject(id)) || p;
        const updated = { ...latest, media: latest.media.map((m) => (m.id === res.mediaId ? { ...m, ...job.result!, duration: m.duration } : m)) };
        await saveProject(updated);
        setSteps((s) => ({ ...s, proxy: 1, audio: 1 }));
        setAllDone(true);
        if (job.result.hasSpeech === false) {
          fail({
            title: 'No speech found',
            body: 'We could not hear anyone speaking in this video. You can still import or paste captions yourself.',
            action: { label: 'Paste captions instead', run: () => nav(`/editor/${id}?tab=paste`) },
          });
          return;
        }
        setTimeout(() => nav(`/editor/${id}`), 700);
      } else if (job.status === 'error') {
        setAllDone(true); // project is usable even if the proxy failed
        fail({ title: 'Could not prepare the preview', body: job.error?.message || 'Unknown error', action: { label: 'Open editor anyway', run: () => nav(`/editor/${id}`) } });
      }
    } catch {
      /* aborted */
    }
  }

  const pct = (v: number) => (v >= 1 ? 'Done' : v > 0 ? `${Math.round(v * 100)}%` : 'Waiting');
  const stepRows = [
    { label: 'Uploading video', v: steps.upload },
    { label: steps.proxyLabel, v: steps.proxy },
    { label: 'Reading audio for captions', v: steps.audio },
  ];

  return (
    <div className="min-h-full bg-bg flex flex-col">
      <header className="min-h-14 flex items-center gap-3 px-6 py-2 border-b border-line bg-bar">
        <Logo />
        <span className="text-muted">/ New project</span>
      </header>
      <input ref={inputRef} type="file" accept=".mp4,.mov,.mkv,.webm,video/mp4,video/quicktime,video/x-matroska,video/webm" className="sr-only" tabIndex={-1}
        aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { reset(); void start(f); } }} />

      <main className="flex-1 flex items-center justify-center px-5 py-8">
        {stage === 'empty' && (
          <div onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) void start(f); }}
            className={`w-[640px] max-w-full border-2 border-dashed rounded-[20px] px-7 py-16 flex flex-col items-center gap-3 text-center ${dragOver ? 'border-mint bg-[#14201c]' : 'border-line3 bg-[#131317]'}`}>
            <Icons.Media size={48} strokeWidth={1.6} className="text-mint" />
            <h1 className="m-0 text-[22px] font-semibold">Drop a video to start</h1>
            <p className="m-0 text-muted">MP4, MOV, MKV or WebM · up to 10 minutes · up to 500 MB</p>
            <button type="button" onClick={() => inputRef.current?.click()} className="btn-primary mt-2 h-[46px] px-6 text-sm">Choose video</button>
            <p className="mt-1.5 mb-0 text-faint text-xs">Your video stays on this computer.</p>
          </div>
        )}

        {stage === 'busy' && file && (
          <div className="w-[560px] max-w-full card rounded-[18px] p-7 flex flex-col gap-[18px]">
            <div className="flex items-center gap-3.5">
              <div className="w-16 h-11 rounded-md bg-[#2a3b4a] flex items-center justify-center text-[#9fc3dc]"><Icons.Film size={20} /></div>
              <div className="flex flex-col gap-1 flex-1 min-w-0">
                <span className="font-semibold truncate">{file.name}</span>
                <span className="text-muted text-xs">
                  {[info.duration ? formatShort(info.duration) : null, info.width ? `${info.width} × ${info.height}` : null, fmtBytes(file.size)].filter(Boolean).join(' · ')}
                </span>
              </div>
            </div>
            {stepRows.map((s) => (
              <div key={s.label} className="flex flex-col gap-1.5">
                <div className="flex justify-between"><span>{s.label}</span><span className="text-muted">{pct(s.v)}</span></div>
                <ProgressBar value={s.v} />
              </div>
            ))}
            <div className="flex gap-2.5 justify-end">
              <button type="button" onClick={reset} className="btn-outline h-[42px] px-[18px] font-normal">Cancel</button>
              <button type="button" disabled={!projectId} onClick={() => projectId && nav(`/editor/${projectId}`)} className="btn-primary h-[42px] px-5">Open editor</button>
            </div>
            <p className="m-0 text-faint text-xs">You can start editing now. The smooth preview finishes in the background.</p>
          </div>
        )}

        {stage === 'error' && err && (
          <div role="alert" className="w-[520px] max-w-full bg-[#1c1517] border border-[#5a2a30] rounded-[18px] p-7 flex flex-col gap-3.5">
            <div className="flex items-center gap-2.5">
              <Icons.Alert size={24} className="text-[#ff8a8a]" />
              <h1 className="m-0 text-lg font-semibold">{err.title}</h1>
            </div>
            <p className="m-0 text-[#d4c4c6] leading-relaxed">{err.body}</p>
            <div className="flex gap-2.5 justify-end flex-wrap">
              <button type="button" onClick={() => { reset(); inputRef.current?.click(); }} className="btn h-[42px] px-[18px] border border-[#5a3a40] text-ink font-normal">Choose another video</button>
              {err.action && err.action.label !== 'Choose another video' && (
                <button type="button" onClick={err.action.run} className="btn h-[42px] px-[18px] bg-ink text-bg font-bold">{err.action.label}</button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

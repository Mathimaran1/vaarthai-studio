// Export: file name, resolution (ratio-aware), fps, burn-in + .srt/.txt,
// estimated size, progress with time left + cancel, download links.

import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import { ApiError, cancelJob, pollJob, startExport, type ExportResult } from '../lib/api';
import { activeCaptions, refWidth, timelineDuration, videoDuration } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import type { Ratio } from '../types';
import { captionTextStyle } from './CaptionOverlay';
import { Check, Dialog, Icons, ProgressBar, Segmented } from './ui';
import { isCanvasCaption } from '../lib/premium';

type Res = '720p' | '1080p' | '4K';
export const DIMS: Record<Ratio, Record<Res, [number, number]>> = {
  '16:9': { '720p': [1280, 720], '1080p': [1920, 1080], '4K': [3840, 2160] },
  '9:16': { '720p': [720, 1280], '1080p': [1080, 1920], '4K': [2160, 3840] },
  '1:1': { '720p': [720, 720], '1080p': [1080, 1080], '4K': [2160, 2160] },
};
const MBPS: Record<Res, number> = { '720p': 5, '1080p': 9, '4K': 30 };

export function estimateMB(seconds: number, res: Res, fps: 30 | 60): number {
  const v = MBPS[res] * (fps === 60 ? 1.4 : 1);
  return Math.max(1, Math.round((seconds * (v + 0.192)) / 8));
}

const dB = (v: number) => v.toFixed(1).replace('-', '−');

/** "Loudness −19.8 → −14.0 LUFS · peak −1.2 dBTP" */
export function loudnessLine(l: NonNullable<ExportResult['loudness']>): string {
  return `Loudness ${dB(l.before.I)} → ${dB(l.after.I)} LUFS · peak ${dB(l.after.TP)} dBTP`;
}

export default function ExportDialog() {
  const project = useProjectStore((s) => s.project)!;
  const set = useEditor((s) => s.set);
  const defaults = useSettings((s) => s.defaults);
  const audio = useSettings((s) => s.exportAudio);
  const setAudio = useSettings((s) => s.setExportAudio);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [name, setName] = useState(project.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'my-video');
  const [res, setRes] = useState<Res>(defaults.exportQuality);
  const [fps, setFps] = useState<30 | 60>(defaults.exportFps);
  const [burn, setBurn] = useState(true);
  const [srt, setSrt] = useState(true);
  const [txt, setTxt] = useState(false);
  const [mode, setMode] = useState<'quality' | 'fast'>('quality');
  const hasPremium = project.captions.some(isCanvasCaption);
  const [state, setState] = useState<{ jobId: string; progress: number; eta: number | null } | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const dur = videoDuration(project);
  const [W, H] = DIMS[project.ratio][res];
  const first = project.media.find((m) => m.id === project.videoTrack[0]?.mediaId);
  const sample = project.captions[0] ? activeCaptions(project.captions, project.captions[0].start)[0] : undefined;
  const previewW = project.ratio === '16:9' ? 220 : project.ratio === '1:1' ? 160 : 132;
  const previewH = previewW * (H / W);
  const previewScale = previewW / refWidth(project.ratio);
  void previewH;

  async function run() {
    setError(null);
    setResult(null);
    setWarnings([]);
    try {
      const { jobId } = await startExport({ project, resolution: res, fps, burnIn: burn, extras: { srt, txt }, fileName: name, mode,
        audio: { normalize: audio.normalize, cleanup: audio.cleanup, strong: !!audio.strong } });
      setState({ jobId, progress: 0, eta: null });
      abort.current = new AbortController();
      const job = await pollJob<ExportResult>(jobId, (j) => setState({ jobId, progress: j.progress, eta: j.eta }), abort.current.signal, 700);
      if (job.status === 'done' && job.result) {
        setResult(job.result);
        setWarnings(job.warnings || []);
      }
      else if (job.status === 'error') setError(job.error?.message || 'Export failed');
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'aborted')) setError(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setState(null);
    }
  }

  const cancel = () => {
    if (state) void cancelJob(state.jobId);
  };

  return (
    <Dialog title="Export" width={state ? 360 : 640} top={false} floating={!!state} onClose={() => { if (!state) set({ modal: null }); }}>
      {!state && (<>
      <div className="flex gap-[18px]">
        <div className="rounded-lg relative shrink-0 overflow-hidden bg-[#23232b] flex items-center justify-center text-[#6b6b75] text-[11px]"
          style={{ width: previewW, aspectRatio: project.ratio.replace(':', ' / ') }}>
          {first?.thumbUrl ? <img src={first.thumbUrl} alt="" className="absolute inset-0 w-full h-full object-contain bg-black" /> : 'Preview'}
          {sample && burn && (
            <div className="absolute" style={{ left: `${sample.x * 100}%`, top: `${sample.y * 100}%`, transform: 'translate(-50%,-50%)', maxWidth: `${sample.maxWidth * 100}%`, width: 'max-content' }}>
              <div style={captionTextStyle(sample, previewScale)}>{sample.text}</div>
            </div>
          )}
        </div>
        <div className="flex-1 flex flex-col gap-3.5 min-w-0">
          <label className="label">File name
            <input value={name} onChange={(e) => setName(e.target.value)} className="h-10 rounded-lg bg-[#26262c] text-ink border border-line3 px-2.5" />
          </label>
          <div className="label">Resolution
            <Segmented label="Resolution" variant="solid" value={res} onChange={setRes}
              options={(['720p', '1080p', '4K'] as Res[]).map((r) => ({ value: r, label: r }))} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="label">Frame rate
              <Segmented label="Frame rate" variant="solid" value={fps} onChange={setFps}
                options={[{ value: 30 as const, label: '30 fps' }, { value: 60 as const, label: '60 fps' }]} />
            </div>
            <div className="label">Format
              <div className="h-[42px] rounded-[9px] bg-[#26262c] flex items-center px-3 text-ink">MP4 (H.264)</div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 pt-4">
        <span className="font-semibold">Captions</span>
        <Check checked={burn} onChange={setBurn}>Burn captions into the video</Check>
        {burn && (
          <div className="flex flex-col gap-1.5 pl-6">
            <Segmented label="Caption rendering" size="sm" value={mode} onChange={setMode}
              options={[{ value: 'quality' as const, label: 'Best quality' }, { value: 'fast' as const, label: 'Fast export (simple styles)' }]} />
            <span className="text-faint text-xs">{mode === 'quality'
              ? (hasPremium ? 'Premium styles are drawn exactly like the preview.' : 'Same as fast when no premium styles are used.')
              : 'Quicker. Premium styles become the closest simple style (no gradients, glow or glass).'}</span>
          </div>
        )}
        <Check checked={srt} onChange={setSrt}>Also download captions as .srt</Check>
        <Check checked={txt} onChange={setTxt}>Also download captions as .txt</Check>
        <span className="font-semibold pt-1">Audio</span>
        <Check checked={audio.normalize} onChange={(v) => setAudio({ normalize: v })}>Normalise loudness (−14 LUFS, for Instagram / YouTube)</Check>
        <Check checked={audio.cleanup} onChange={(v) => setAudio({ cleanup: v })}>Clean up the voice (removes hiss and background noise)</Check>
        {audio.cleanup && (
          <div role="radiogroup" aria-label="Clean-up strength" className="flex items-center gap-2 pl-6">
            {([['Light', false], ['Strong', true]] as const).map(([label, strong]) => (
              <button key={label} type="button" role="radio" aria-checked={!!audio.strong === strong} onClick={() => setAudio({ strong })}
                className={`h-7 px-3 rounded-md text-xs ${!!audio.strong === strong ? 'bg-sel text-mint font-semibold' : 'bg-field hover:bg-hover text-muted'}`}>{label}</button>
            ))}
            <span className="text-faint text-xs">{audio.strong ? 'For noisy rooms and phone recordings. Can sound slightly processed.' : 'Gentle: fine for most recordings.'}</span>
          </div>
        )}
      </div>

      <div className="flex justify-between text-muted bg-[#141418] rounded-[10px] px-3.5 py-3 flex-wrap gap-2">
        <span>{W} × {H} · {fps} fps · {formatShort(dur || timelineDuration(project))}</span>
        <span>Estimated size: ~{estimateMB(dur, res, fps)} MB</span>
      </div>

      </>)}

      {state && (
        <div className="flex flex-col gap-2" role="status">
          <div className="flex justify-between"><span className="font-semibold">Exporting… {Math.round(state.progress * 100)}%</span>
            <span className="text-muted">{state.eta != null && state.progress > 0.03 ? `about ${state.eta < 60 ? `${Math.max(1, Math.round(state.eta))} sec` : `${Math.round(state.eta / 60)} min`} left` : 'starting…'}</span></div>
          <ProgressBar value={state.progress} height={8} />
        </div>
      )}
      {error && <p role="alert" className="m-0 text-[#ffb4b4] bg-[#1c1517] border border-[#5a2a30] rounded-lg p-3">{error}</p>}
      {result && (
        <div className="flex flex-col gap-2 bg-[#14201c] border border-[#2a5a4c] rounded-[10px] p-3.5" role="status">
          <span className="font-semibold flex items-center gap-2"><Icons.Check className="text-mint" />Your video is ready · {Math.round(result.sizeBytes / 1e6)} MB</span>
          <div className="flex gap-2 flex-wrap">
            <a href={result.video} download className="btn-primary h-10 px-4 no-underline"><Icons.Download />Download video</a>
            {result.srt && <a href={result.srt} download className="btn-outline h-10 px-4 no-underline">.srt</a>}
            {result.txt && <a href={result.txt} download className="btn-outline h-10 px-4 no-underline">.txt</a>}
          </div>
          {result.loudness && <span className="text-muted text-xs tabular-nums">{loudnessLine(result.loudness)}</span>}
          {warnings.map((w) => <span key={w} className="text-[#ffd59a] text-xs">{w}</span>)}
        </div>
      )}

      <div className="flex gap-2.5 justify-end">
        {state ? (
          <button type="button" onClick={cancel} className="btn-outline h-11 px-5">Cancel export</button>
        ) : (
          <>
            <button type="button" onClick={() => set({ modal: null })} className="btn-outline h-11 px-5">Back to editor</button>
            <button type="button" disabled={!project.videoTrack.length} onClick={run} className="btn-primary h-11 px-6 text-sm">{result ? 'Export again' : 'Export video'}</button>
          </>
        )}
      </div>
    </Dialog>
  );
}

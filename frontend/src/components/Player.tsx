// Player (CapCut-style): no title bar, the video canvas fitted to the
// panel with the project ratio (contain), zoom (Fit/50–200%, Ctrl+wheel),
// Space+drag panning, fullscreen, and the control bar.
//
// Playback: one <video> is re-pointed at the clip under the playhead; photos
// are <img>; music clips are hidden <audio> elements kept in sync.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEditor, type PlayerZoom } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { musicFadeGain, refWidth, timelineDuration } from '../lib/projectOps';
import { autoReframe, fillScale } from '../lib/reframe';
import { safeZones } from '../lib/presets';
import { formatClock } from '../lib/time';
import { previewStep } from '../lib/previewRange';
import { voiceSegments } from '../lib/api';
import type { AudioClip, MediaItem, Project, Ratio } from '../types';
import { duckGainDb } from '../../../shared/audioDuck.ts';
import CaptionOverlay from './CaptionOverlay';
import CompositorCanvas from './CompositorCanvas';
import LayerHandles from './LayerHandles';
import SfxPlayers from './SfxPlayers';
import { Icons, ProgressBar } from './ui';
import BoxSelect from './BoxSelect';

const RATIO_NUM: Record<Ratio, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };
export const ZOOMS: PlayerZoom[] = ['fit', 0.5, 0.75, 1, 1.5, 2];
const PAD = 12;

/** Largest box with aspect `r` that fits inside W×H (contain). */
export function fitBox(W: number, H: number, r: number): { w: number; h: number } {
  let w = W;
  let h = w / r;
  if (h > H) {
    h = H;
    w = h * r;
  }
  return { w: Math.max(40, Math.floor(w)), h: Math.max(40, Math.floor(h)) };
}

export default function Player() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const safe = useEditor((s) => s.safe);
  const dragging = useEditor((s) => s.dragging);
  const guides = useEditor((s) => s.guides);
  const dragTip = useEditor((s) => s.dragTip);
  const task = useEditor((s) => s.task);
  const zoom = useEditor((s) => s.playerZoom);
  const set = useEditor((s) => s.set);
  const seek = useEditor((s) => s.seek);
  const select = useEditor((s) => s.select);

  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 400, h: 400 });
  const [fullscreen, setFullscreen] = useState(false);
  const duration = timelineDuration(project);
  const tracks = project.tracks || {};

  // Measure the available area; the canvas is the largest ratio box inside it.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth - PAD * 2, h: el.clientHeight - PAD * 2 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = fitBox(area.w, area.h, RATIO_NUM[project.ratio]);
  const scale = zoom === 'fit' ? 1 : zoom;
  const frame = { w: Math.round(fit.w * scale), h: Math.round(fit.h * scale) };
  // Caption sizes are export px; scale by rendered width / export reference width.
  const capScale = frame.w / refWidth(project.ratio);

  // ---- Zoom: Ctrl + wheel ---------------------------------------------------
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = useEditor.getState().playerZoom;
      const i = ZOOMS.indexOf(z);
      const next = e.deltaY < 0
        ? (z === 'fit' ? 1.5 : ZOOMS[Math.min(ZOOMS.length - 1, i + 1)])
        : (z === 'fit' ? 'fit' : i <= 1 ? 'fit' : ZOOMS[i - 1]);
      useEditor.getState().set({ playerZoom: next });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- Pan: hold Space and drag (only when zoomed past Fit) -----------------
  const space = useRef({ held: false, panned: false, over: false });
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const [panMode, setPanMode] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || useEditor.getState().playerZoom === 'fit' || !space.current.over) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // don't toggle play yet; decide on keyup
      if (!space.current.held) space.current = { ...space.current, held: true, panned: false };
      setPanMode(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !space.current.held) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const panned = space.current.panned;
      space.current.held = false;
      setPanMode(false);
      if (!panned) useEditor.getState().set({ playing: !useEditor.getState().playing });
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, []);

  // ---- Fullscreen ------------------------------------------------------------
  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen();
  };

  // ---- Playback clock -------------------------------------------------------
  // The timeline clock drives everything; video/audio elements sync to it
  // (lib/previewSources.ts), so overlays, transitions and speed changes stay in step.
  const clockRef = useRef({ last: 0, raf: 0 });
  useEffect(() => {
    if (!playing) {
      cancelAnimationFrame(clockRef.current.raf);
      if (useEditor.getState().previewRange) useEditor.getState().set({ previewRange: null }); // paused by the user
      return;
    }
    clockRef.current.last = performance.now();
    const tick = (now: number) => {
      const ed = useEditor.getState();
      const p = useProjectStore.getState().project;
      if (!p) return;
      const dur = timelineDuration(p);
      const dt = Math.min(0.1, (now - clockRef.current.last) / 1000) * (ed.playbackRate || 1);
      clockRef.current.last = now;
      const t = ed.time + dt;
      const stop = previewStep(ed.previewRange, t);
      if (stop) {
        ed.seek(stop.time);
        ed.set(stop);
        return;
      }
      if (t >= dur) {
        ed.set({ time: dur, playing: false });
        return;
      }
      ed.set({ time: t });
      clockRef.current.raf = requestAnimationFrame(tick);
    };
    clockRef.current.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(clockRef.current.raf);
  }, [playing]);

  const togglePlay = () => {
    if (!playing && time >= duration - 0.05) seek(0);
    set({ playing: !playing });
  };

  const zones = safeZones(project.ratio);
  const showSafe = safe || dragging;
  const zoomed = zoom !== 'fit' && (frame.w > area.w || frame.h > area.h);
  const bg = project.background || '#000000';

  return (
    <div ref={rootRef} className="h-full flex flex-col bg-bg min-w-0 relative">
      {task && (
        <div role="status" className="absolute top-2 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] flex items-center gap-2 h-8 px-3 rounded-lg bg-raised/95 border border-line text-muted text-xs shadow-lg">
          <span className="truncate max-w-[180px]" title={task.label}>{task.label}</span>
          <ProgressBar value={task.progress} className="w-20 shrink-0" />
          {task.cancel && <button type="button" onClick={task.cancel} className="text-muted hover:text-ink underline shrink-0">Cancel</button>}
        </div>
      )}

      <div ref={areaRef}
        className={`flex-1 min-h-0 relative ${zoomed ? 'overflow-auto' : 'overflow-hidden'} ${panMode ? 'cursor-grab' : ''}`}
        onPointerEnter={() => { space.current.over = true; }} onPointerLeave={() => { space.current.over = false; }}
        onPointerDownCapture={(e) => {
          if (!space.current.held || !areaRef.current) return;
          e.preventDefault();
          e.stopPropagation();
          pan.current = { x: e.clientX, y: e.clientY, sl: areaRef.current.scrollLeft, st: areaRef.current.scrollTop };
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMoveCapture={(e) => {
          if (!pan.current || !areaRef.current) return;
          e.stopPropagation();
          space.current.panned = true;
          areaRef.current.scrollLeft = pan.current.sl - (e.clientX - pan.current.x);
          areaRef.current.scrollTop = pan.current.st - (e.clientY - pan.current.y);
        }}
        onPointerUpCapture={() => { pan.current = null; }}>
        <div className="flex items-center justify-center" style={{ minWidth: '100%', minHeight: '100%', width: frame.w + PAD * 2, height: frame.h + PAD * 2 }}>
          <div className="relative overflow-hidden select-none shrink-0 shadow-[0_0_0_1px_#26262c]" style={{ width: frame.w, height: frame.h, background: bg }}
            onPointerDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.bg) select(null); }}>
            <CompositorCanvas frameW={frame.w} frameH={frame.h} />
            <BoxSelect />
            {!project.videoTrack.length && (
              <div data-bg="1" className="absolute inset-0 flex items-center justify-center text-[#6b6b75] text-sm text-center px-6">Add a video from the Media tab to start</div>
            )}

            {showSafe && (
              <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
                <div title="Hidden by app buttons (Reels / Shorts)" className="absolute left-0 right-0 bottom-0 border-t border-dashed border-[rgba(255,138,138,.55)] bg-[rgba(255,90,90,.06)]"
                  style={{ height: `${zones.bottom}%` }} />
                {zones.right > 0 && (
                  <div title="Hidden by app buttons (Reels / Shorts)" className="absolute right-0 border-l border-dashed border-[rgba(255,138,138,.55)] bg-[rgba(255,90,90,.06)]"
                    style={{ top: '35%', bottom: `${zones.bottom}%`, width: `${zones.right}%` }} />
                )}
              </div>
            )}
            {guides.v && <div className="absolute left-1/2 top-0 bottom-0 border-l border-dashed border-mint pointer-events-none" />}
            {guides.h && <div className="absolute top-1/2 left-0 right-0 border-t border-dashed border-mint pointer-events-none" />}
            {guides.xs?.map((x) => <div key={`gx${x}`} className="absolute top-0 bottom-0 border-l border-dashed border-[#ff5fa2] pointer-events-none" style={{ left: `${x * 100}%` }} />)}
            {guides.ys?.map((y) => <div key={`gy${y}`} className="absolute left-0 right-0 border-t border-dashed border-[#ff5fa2] pointer-events-none" style={{ top: `${y * 100}%` }} />)}
            {dragTip && (
              <div aria-live="off" className="absolute z-30 pointer-events-none px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] tabular-nums whitespace-nowrap"
                style={{ left: `${dragTip.x * 100}%`, top: `${dragTip.y * 100}%`, transform: `translate(${dragTip.x > 0.75 ? 'calc(-100% - 12px)' : '14px'}, ${dragTip.y > 0.9 ? 'calc(-100% - 10px)' : '14px'})` }}>{dragTip.text}</div>
            )}

            <LayerHandles frameW={frame.w} frameH={frame.h} />
            {!tracks.captions?.hidden && <CaptionOverlay frameW={frame.w} frameH={frame.h} scale={capScale} />}
          </div>
        </div>
        <MusicPlayers clips={project.musicTrack} media={project.media} muted={!!tracks.music?.muted} />
        <SfxPlayers />
      </div>

      <div className="shrink-0 border-t border-line text-xs bg-panel">
        <div className="min-h-9 flex flex-wrap items-center gap-1.5 px-2 py-1">
          <span className="tabular-nums whitespace-nowrap"><span className="text-mint text-[13px]">{formatClock(time)}</span><span className="text-faint"> / {formatClock(duration)}</span></span>
          <span className="flex-1" />
          <label className="sr-only" htmlFor="ratio-select">Ratio</label>
          <select id="ratio-select" value={project.ratio} title="Ratio" onChange={(e) => {
            const ratio = e.target.value as Ratio;
            update((p) => ({ ...p, ratio }));
            const q = useProjectStore.getState().project!;
            if (q.videoTrack.some((c) => { const m = q.media.find((x) => x.id === c.mediaId); return !!m?.width && !!m.height && fillScale(m.width, m.height, ratio) >= 1.1 && !c.frame; })) {
              useEditor.getState().toast({ kind: 'info', text: `Switched to ${ratio}. Some clips do not fill the frame.`, action: { label: 'Fill the frame', run: () => void autoReframe() } });
            }
          }}
            className="h-7 rounded-md bg-field hover:bg-hover px-1.5 text-xs">
            <option value="9:16">9:16</option><option value="16:9">16:9</option><option value="1:1">1:1</option>
          </select>
          <label className="sr-only" htmlFor="zoom-select">Zoom</label>
          <select id="zoom-select" value={String(zoom)} title="Zoom (Ctrl + wheel)" onChange={(e) => set({ playerZoom: (e.target.value === 'fit' ? 'fit' : Number(e.target.value)) as PlayerZoom })}
            className="h-7 rounded-md bg-field hover:bg-hover px-1.5 text-xs">
            {ZOOMS.map((z) => <option key={String(z)} value={String(z)}>{z === 'fit' ? 'Fit' : `${Math.round(z * 100)}%`}</option>)}
          </select>
          <button type="button" aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} title={fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'} onClick={toggleFullscreen}
            className="btn-icon w-8 h-8">
            {fullscreen ? <Icons.Shrink size={15} /> : <Icons.Expand size={15} />}
          </button>
        </div>
        <input type="range" aria-label="Scrub through the video" min={0} max={Math.max(0.1, duration)} step={0.01} value={Math.min(time, duration)}
          onChange={(e) => seek(Number(e.target.value))} className="grade-range plain block mx-2 w-[calc(100%-16px)]" />
        <div className="h-10 flex items-center justify-center gap-1">
          <button type="button" aria-label="Go to start" title="Go to start" onClick={() => seek(0)} className="btn-icon w-8 h-8">⏮</button>
          <button type="button" aria-label="Back one frame" title="Back one frame (←)" onClick={() => seek(time - 1 / 30)} className="btn-icon w-8 h-8">◀❘</button>
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} title="Play / pause (Space)" onClick={togglePlay} className="btn-icon w-9 h-9 rounded-full">
            {playing ? <Icons.Pause size={18} /> : <Icons.Play size={18} />}
          </button>
          <button type="button" aria-label="Forward one frame" title="Forward one frame (→)" onClick={() => seek(Math.min(duration, time + 1 / 30))} className="btn-icon w-8 h-8">❘▶</button>
          <button type="button" aria-label="Go to end" title="Go to end" onClick={() => seek(duration)} className="btn-icon w-8 h-8">⏭</button>
        </div>
      </div>
    </div>
  );
}

/** Voice Speech_Segments per project + main audio (in memory only: no undo step, no project change). */
const NO_SEGS: [number, number][] = [];
const voiceCache = new Map<string, [number, number][] | null>();
const voiceKey = (p: Project) =>
  JSON.stringify([p.id, !!p.tracks?.video?.muted, p.videoTrack.map((c) => [c.mediaId, c.in, c.out, c.speed ?? 1])]);

/** Segments for preview ducking; fetched once when a ducked music clip exists. */
function useVoiceSegments(needed: boolean): [number, number][] {
  const project = useProjectStore((s) => s.project);
  const key = project && needed && project.videoTrack.length && !project.tracks?.video?.muted ? voiceKey(project) : '';
  const [, bump] = useState(0);
  useEffect(() => {
    if (!key || voiceCache.has(key) || !project) return;
    voiceCache.set(key, null); // pending
    voiceSegments(project)
      .then((r) => { voiceCache.set(key, r.segments.map((s) => [s.start, s.end])); bump((n) => n + 1); })
      .catch(() => { voiceCache.set(key, []); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (key && voiceCache.get(key)) || NO_SEGS;
}

/** Hidden <audio> elements kept in sync with the timeline clock. Ducked clips follow the voice (approximate). */
function MusicPlayers({ clips, media, muted }: { clips: AudioClip[]; media: MediaItem[]; muted: boolean }) {
  const refs = useRef(new Map<string, HTMLAudioElement>());
  const playing = useEditor((s) => s.playing);
  const time = useEditor((s) => s.time);
  const seekNonce = useEditor((s) => s.seekNonce);
  const lastNonce = useRef(seekNonce);
  const segs = useVoiceSegments(!muted && clips.some((c) => c.duck));

  useEffect(() => {
    const reseek = lastNonce.current !== seekNonce;
    lastNonce.current = seekNonce;
    for (const c of clips) {
      const a = refs.current.get(c.id);
      if (!a) continue;
      const duck = c.duck ? 10 ** (duckGainDb(time, segs) / 20) : 1;
      a.volume = Math.min(1, Math.max(0, c.volume * duck * musicFadeGain(c, time)));
      a.muted = muted;
      const local = c.in + (time - c.trackStart);
      const inRange = time >= c.trackStart && local < c.out;
      if (!inRange || !playing) {
        if (!a.paused) a.pause();
        if (reseek && inRange) a.currentTime = local;
        continue;
      }
      if (reseek || Math.abs(a.currentTime - local) > 0.3) a.currentTime = Math.max(0, local);
      if (a.paused) void a.play().catch(() => undefined);
    }
  }, [clips, time, playing, seekNonce, muted, segs]);

  return (
    <>
      {clips.map((c) => {
        const m = media.find((x) => x.id === c.mediaId);
        return m ? (
          <audio key={c.id} src={m.url} preload="auto" ref={(el) => { if (el) refs.current.set(c.id, el); else refs.current.delete(c.id); }} />
        ) : null;
      })}
    </>
  );
}

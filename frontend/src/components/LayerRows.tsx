// Timeline rows for storytelling tracks: text, overlay 1..N, sound effects.
// Each item can be moved (also to another track of the same kind), trimmed,
// and shows its keyframes as diamonds and its transitions as corner ramps.

import { useRef, useState } from 'react';
import type { Layer, Track } from '../../../shared/layers.ts';
import { templateDef } from '../../../shared/textTemplates.ts';
import { EFFECT_DND, hasType, MEDIA_DND, SFX_DND, TEMPLATE_DND, TRANSITION_DND } from '../lib/dnd';
import { addLayer, addTrack, newMediaLayer, newSfx, newTextLayer, pruneTracks, trackFree } from '../lib/layerOps';
import { formatShort } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, getProject, useProjectStore } from '../store/projectStore';
import type { Project } from '../types';
import { Icons } from './ui';

/** Stable empty list so store selectors don't return a new array each call. */
const NONE: never[] = [];

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const update = (fn: (p: Project) => Project) => useProjectStore.getState().update(fn);

export const ROW_H = { text: 30, overlay: 42, sfx: 28, newZone: 18 };
export const ROW_H_COMPACT = { text: 26, overlay: 34, sfx: 24, newZone: 14 };

const COLORS: Record<string, string> = {
  text: 'bg-[#6b3fa0] text-[#efe4ff] ring-[#8a5bc4]',
  media: 'bg-[#2f5f3a] text-[#dcf7e2] ring-[#4a8a58]',
  adjust: 'bg-[#5a4a1e] text-[#fbefc8] ring-[#8a7330]',
  sfx: 'bg-[#7a3a2a] text-[#ffe2d8] ring-[#a85a44]',
};

function label(p: Project, l: Layer): string {
  if (l.kind === 'text') return `${templateDef(l.template).label}: ${Object.values(l.data).filter(Boolean)[0] ?? ''}`;
  if (l.kind === 'media') return p.media.find((m) => m.id === l.mediaId)?.name ?? 'Missing file';
  if (l.kind === 'adjust') return `Adjustment${l.effects?.length ? ` · ${l.effects.map((e) => e.type).join(', ')}` : ''}`;
  return l.sfx;
}

// ---------------------------------------------------------------------------

export function LayerTrackHead({ track, h }: { track: Track; h: number }) {
  const toggle = (f: 'hidden' | 'muted' | 'locked') =>
    update((p) => ({ ...p, layerTracks: (p.layerTracks ?? []).map((t) => (t.id === track.id ? { ...t, [f]: !t[f] } : t)) }));
  const btn = (on: boolean) => `w-6 h-6 rounded flex items-center justify-center ${on ? 'text-mint' : 'text-faint hover:text-ink'}`;
  const icon = track.kind === 'text' ? <Icons.Text size={13} /> : track.kind === 'sfx' ? <Icons.Audio size={13} /> : <Icons.Image size={13} />;
  return (
    <div className="group shrink-0 flex items-center gap-1 px-2 text-muted" style={{ height: h }}>
      <span className="shrink-0">{icon}</span>
      <span className="truncate flex-1 text-[11px]" title={track.name}>{track.name}</span>
      <span className="hidden group-hover:flex group-focus-within:flex">
        <button type="button" aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.name}`} aria-pressed={!!track.locked} title={track.locked ? 'Unlock track' : 'Lock track'} className={btn(!!track.locked)} onClick={() => toggle('locked')}><Icons.Lock size={12} /></button>
        {track.kind !== 'sfx' && (
          <button type="button" aria-label={`${track.hidden ? 'Show' : 'Hide'} ${track.name}`} aria-pressed={!!track.hidden} title={track.hidden ? 'Show track' : 'Hide track'} className={btn(!!track.hidden)} onClick={() => toggle('hidden')}><Icons.Eye size={12} /></button>
        )}
        {track.kind !== 'text' && (
          <button type="button" aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.name}`} aria-pressed={!!track.muted} title={track.muted ? 'Unmute' : 'Mute'} className={btn(!!track.muted)} onClick={() => toggle('muted')}><Icons.Mute size={12} /></button>
        )}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------

type Drag = { id: string; mode: 'move' | 'in' | 'out'; px: number; orig: Layer; moved: boolean; target?: string | 'new' };

type RowProps = {
  track: Track;
  h: number;
  zoom: number;
  timeAt: (clientX: number) => number;
  snapT: (t: number, exclude?: number[]) => number;
};

export function LayerRow({ track, h, zoom, timeAt, snapT }: RowProps) {
  const project = useProjectStore((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const seek = useEditor((s) => s.seek);
  const drag = useRef<Drag | null>(null);
  const [ghostTrack, setGhostTrack] = useState<{ id: string; target: string } | null>(null);
  const items = (project.layers ?? []).filter((l) => l.trackId === track.id);

  const begin = (e: React.PointerEvent, l: Layer, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select({ kind: 'layer', id: l.id });
    if (track.locked) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    drag.current = { id: l.id, mode, px: e.clientX, orig: l, moved: false };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    if (!d.moved && Math.abs(dx) < 3 && d.mode !== 'move') return;
    if (!d.moved && Math.abs(dx) < 3) {
      // Vertical-only drags still count once the pointer leaves the row.
      const r = (e.currentTarget as HTMLElement).closest('[data-layer-row]')?.getBoundingClientRect();
      if (!r || (e.clientY >= r.top && e.clientY <= r.bottom)) return;
    }
    if (!d.moved) {
      d.moved = true;
      beginGesture();
    }
    const dt = dx / zoom;
    const o = d.orig;
    const len = o.end - o.start;
    let next: Layer = o;
    if (d.mode === 'move') {
      let s = Math.max(0, o.start + dt);
      const sn = snapT(s, [o.start, o.end]);
      const en = snapT(s + len, [o.start, o.end]);
      if (sn !== s) s = sn;
      else if (en !== s + len) s = en - len;
      next = { ...o, start: r3(s), end: r3(s + len) };
      // Hovering another row of the same kind (or the "new overlay" zone) → move there on release.
      const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => (el as HTMLElement).dataset?.layerRow || (el as HTMLElement).dataset?.newOverlay) as HTMLElement | undefined;
      const tKind = under?.dataset.kind;
      const target = under?.dataset.newOverlay && track.kind === 'overlay' ? 'new' : under?.dataset.layerRow && tKind === track.kind ? under.dataset.layerRow : undefined;
      d.target = target && target !== track.id ? target : undefined;
      setGhostTrack(d.target ? { id: o.id, target: d.target } : null);
    } else if (d.mode === 'in') {
      const s = Math.min(o.end - 0.1, Math.max(0, snapT(o.start + dt, [o.start])));
      next = { ...o, start: r3(s) };
      if (o.kind === 'media' && !o.loop && o.freeze == null) {
        const srcIn = o.in + (s - o.start) * (o.speed || 1);
        const m = project.media.find((x) => x.id === o.mediaId);
        if (srcIn < 0 && m?.kind === 'video') return; // can't extend before the source start
        (next as typeof o).in = r3(Math.max(0, srcIn));
      }
    } else {
      const en = Math.max(o.start + 0.1, snapT(o.end + dt, [o.end]));
      next = { ...o, end: r3(en) };
      if (o.kind === 'media' && !o.loop && o.freeze == null) {
        const m = project.media.find((x) => x.id === o.mediaId);
        const srcOut = o.in + (en - o.start) * (o.speed || 1);
        if (m?.kind === 'video' && srcOut > m.duration + 0.01) return;
        (next as typeof o).out = r3(srcOut);
      }
    }
    update((p) => ({ ...p, layers: (p.layers ?? []).map((l) => (l.id === d.id ? next : l)) }));
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setGhostTrack(null);
    if (!d) return;
    if (!d.moved) {
      seek(timeAt(e.clientX));
      return;
    }
    if (d.target) {
      update((p) => {
        const l = (p.layers ?? []).find((x) => x.id === d.id);
        if (!l) return p;
        let q = p;
        let tid = d.target!;
        if (tid === 'new') {
          const r = addTrack(q, 'overlay');
          q = r.project;
          tid = r.track.id;
        } else if (!trackFree(q, tid, l.start, l.end, l.id)) return p; // occupied: stay put
        return pruneTracks({ ...q, layers: (q.layers ?? []).map((x) => (x.id === d.id ? { ...x, trackId: tid } : x)) });
      });
    } else {
      // Overlap on the same track: push to a free track of the same kind.
      const p = getProject();
      const l = p?.layers?.find((x) => x.id === d.id);
      if (p && l && !trackFree(p, track.id, l.start, l.end, l.id)) {
        update((q) => pruneTracks(addLayer({ ...q, layers: (q.layers ?? []).filter((x) => x.id !== l.id) }, l, track.kind)));
      }
    }
    endGesture();
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (track.locked) return;
    const t = Math.max(0, timeAt(e.clientX));
    const p = getProject();
    if (!p) return;
    if (track.kind === 'overlay' && hasType(e, MEDIA_DND)) {
      const m = p.media.find((x) => x.id === e.dataTransfer.getData(MEDIA_DND));
      if (m && m.kind !== 'audio') {
        const l = newMediaLayer(m, t);
        update((q) => addLayer(q, l, 'overlay', track.id));
        select({ kind: 'layer', id: l.id });
      }
    } else if (track.kind === 'text' && hasType(e, TEMPLATE_DND)) {
      const l = newTextLayer(e.dataTransfer.getData(TEMPLATE_DND) as never, t);
      update((q) => addLayer(q, l, 'text', track.id));
      select({ kind: 'layer', id: l.id });
    } else if (track.kind === 'sfx' && hasType(e, SFX_DND)) {
      const [id, dur] = e.dataTransfer.getData(SFX_DND).split('|');
      update((q) => addLayer(q, newSfx(id, t, Number(dur) || 1), 'sfx', track.id));
    }
  };

  const onDropOnItem = (l: Layer) => (e: React.DragEvent) => {
    if (l.kind === 'sfx' || track.locked) return;
    if (hasType(e, TRANSITION_DND)) {
      e.preventDefault();
      e.stopPropagation();
      const type = e.dataTransfer.getData(TRANSITION_DND) as never;
      const t = timeAt(e.clientX);
      const where = t - l.start < l.end - t ? 'transIn' : 'transOut';
      update((p) => ({ ...p, layers: (p.layers ?? []).map((x) => (x.id === l.id ? { ...x, [where]: { type, duration: 0.3 } } : x)) }));
      select({ kind: 'layer', id: l.id });
    } else if (hasType(e, EFFECT_DND)) {
      e.preventDefault();
      e.stopPropagation();
      const type = e.dataTransfer.getData(EFFECT_DND) as never;
      update((p) => ({ ...p, layers: (p.layers ?? []).map((x) => (x.id === l.id && x.kind !== 'sfx' ? { ...x, effects: [...(x.effects ?? []).filter((f) => f.type !== type), { type, amount: 0.6 }] } : x)) }));
      select({ kind: 'layer', id: l.id });
    }
  };

  return (
    <div data-layer-row={track.id} data-kind={track.kind} className={`relative ${track.hidden ? 'opacity-40' : ''} ${ghostTrack ? '' : ''}`} style={{ height: h }}
      onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
      onPointerDown={(e) => { if (e.target === e.currentTarget) { select(null); seek(timeAt(e.clientX)); } }}>
      {items.map((l) => {
        const on = selection?.kind === 'layer' && selection.id === l.id;
        const w = Math.max(6, (l.end - l.start) * zoom - 2);
        const kfTimes = l.kind === 'sfx' ? [] : [...new Set(Object.values(l.keyframes ?? {}).flatMap((k) => (k ?? []).map((x) => r3(x.t))))];
        const moving = ghostTrack?.id === l.id;
        return (
          <div key={l.id} role="button" tabIndex={0} aria-label={`${track.name}: ${label(project, l)} at ${formatShort(l.start)}`}
            onPointerDown={(e) => begin(e, l, 'move')} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onKeyDown={(e) => { if (e.key === 'Enter') { select({ kind: 'layer', id: l.id }); seek(l.start); } }}
            onDragOver={(e) => e.preventDefault()} onDrop={onDropOnItem(l)}
            title={`${label(project, l)} · ${formatShort(l.start)} – ${formatShort(l.end)}`}
            className={`absolute top-0 rounded-md text-[11px] flex items-center overflow-hidden whitespace-nowrap ring-1 ${COLORS[l.kind]} ${on ? '!ring-2 !ring-mint z-10' : ''} ${moving ? 'opacity-60 outline outline-2 outline-dashed outline-mint' : ''} ${track.locked ? 'cursor-default' : 'cursor-grab'} ${track.muted && l.kind === 'sfx' ? 'opacity-50' : ''}`}
            style={{ left: l.start * zoom, width: w, height: h }}>
            {/* Transition ramps */}
            {l.kind !== 'sfx' && l.transIn && <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 bg-white/25 pointer-events-none" style={{ width: Math.min(w / 2, l.transIn.duration * zoom), clipPath: 'polygon(0 100%, 100% 0, 100% 100%)' }} />}
            {l.kind !== 'sfx' && l.transOut && <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 bg-white/25 pointer-events-none" style={{ width: Math.min(w / 2, l.transOut.duration * zoom), clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }} />}
            {w > 36 && <span className="px-2 truncate pointer-events-none relative">{label(project, l)}</span>}
            {/* Keyframe diamonds */}
            {kfTimes.map((kt) => (
              <span key={kt} aria-hidden="true" className="absolute bottom-0.5 w-[7px] h-[7px] bg-[#ffd34d] rotate-45 -ml-[3.5px] pointer-events-none border border-black/40"
                style={{ left: kt * zoom }} />
            ))}
            {!track.locked && (
              <>
                <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30" onPointerDown={(e) => begin(e, l, 'in')} />
                <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-[6px] cursor-ew-resize hover:bg-white/30" onPointerDown={(e) => begin(e, l, 'out')} />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Thin drop zone under the overlay tracks: drop media here for a new overlay track. */
export function NewOverlayZone({ h, timeAt }: { h: number; timeAt: (clientX: number) => number }) {
  const [over, setOver] = useState(false);
  const select = useEditor((s) => s.select);
  return (
    <div data-new-overlay="1" className={`relative rounded border border-dashed text-[10px] flex items-center px-2 transition-colors ${over ? 'border-mint text-mint bg-mint/10' : 'border-transparent text-faint hover:border-line3'}`}
      style={{ height: h }}
      onDragOver={(e) => { if (hasType(e, MEDIA_DND)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const p = getProject();
        const m = p?.media.find((x) => x.id === e.dataTransfer.getData(MEDIA_DND));
        if (!p || !m || m.kind === 'audio') return;
        const l = newMediaLayer(m, Math.max(0, timeAt(e.clientX)));
        update((q) => {
          const r = addTrack(q, 'overlay');
          return { ...r.project, layers: [...(r.project.layers ?? []), { ...l, trackId: r.track.id }] };
        });
        select({ kind: 'layer', id: l.id });
      }}>
      <span className="sticky left-2 pointer-events-none whitespace-nowrap">{over ? 'Drop to add a new overlay track' : 'Drop a video or photo here for a new overlay track'}</span>
    </div>
  );
}

/** Transition badges at the cuts of the main track, with a duration handle. */
export function MainTransitions({ h, zoom }: { h: number; zoom: number }) {
  const project = useProjectStore((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const drag = useRef<{ id: string; px: number; d0: number; moved: boolean } | null>(null);
  const clips = project.videoTrack;
  return (
    <>
      {clips.map((c, i) => {
        if (i === 0 || !c.transitionIn) return null;
        const d = c.transitionIn.duration;
        const on = selection?.kind === 'transition' && selection.id === c.id;
        const w = Math.max(14, d * zoom);
        return (
          <div key={`tr-${c.id}`} role="button" tabIndex={0} aria-label={`Transition: ${c.transitionIn.type}, ${Math.round(d * 1000)} ms`}
            title={`${c.transitionIn.type} · ${Math.round(d * 1000)} ms (drag the edge to change)`}
            onPointerDown={(e) => { e.stopPropagation(); select({ kind: 'transition', id: c.id }); }}
            className={`absolute z-20 rounded flex items-center justify-center bg-white/85 text-black text-[9px] font-semibold cursor-pointer ${on ? 'ring-2 ring-mint' : ''}`}
            style={{ left: c.trackStart * zoom - w / 2, width: w, top: h / 2 - 9, height: 18 }}>
            <Icons.Split size={10} />
            <span aria-hidden="true" className="absolute right-0 top-0 bottom-0 w-[5px] cursor-ew-resize bg-black/20 rounded-r"
              onPointerDown={(e) => {
                e.stopPropagation();
                select({ kind: 'transition', id: c.id });
                try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ }
                drag.current = { id: c.id, px: e.clientX, d0: d, moved: false };
              }}
              onPointerMove={(e) => {
                const g = drag.current;
                if (!g) return;
                if (!g.moved) { g.moved = true; beginGesture(); }
                const nd = Math.min(2, Math.max(0.1, g.d0 + (2 * (e.clientX - g.px)) / zoom));
                update((p) => ({ ...p, videoTrack: p.videoTrack.map((x) => (x.id === g.id && x.transitionIn ? { ...x, transitionIn: { ...x.transitionIn, duration: r3(nd) } } : x)) }));
              }}
              onPointerUp={() => { if (drag.current?.moved) endGesture(); drag.current = null; }} />
          </div>
        );
      })}
    </>
  );
}

/** B-roll suggestion markers on the ruler. Click to jump, right-click to remove. */
export function RulerMarkers({ zoom }: { zoom: number }) {
  const markers = useProjectStore((s) => s.project?.markers ?? NONE);
  const seek = useEditor((s) => s.seek);
  return (
    <>
      {markers.filter((m) => m.kind === 'beat').map((m) => (
        <span key={m.id} aria-hidden="true" className="absolute top-0 z-10 w-px h-[7px] bg-mint/70 pointer-events-none" style={{ left: m.time * zoom }} />
      ))}
      {markers.filter((m) => m.kind !== 'beat').map((m) => (
        <button key={m.id} type="button" title={`B-roll: ${m.label} (right-click to remove)`} aria-label={`B-roll marker ${m.label} at ${formatShort(m.time)}`}
          onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) seek(m.time); }}
          onContextMenu={(e) => { e.preventDefault(); update((p) => ({ ...p, markers: (p.markers ?? []).filter((x) => x.id !== m.id) })); }}
          className="absolute top-0 z-20 h-[14px] px-1 rounded-sm bg-[#ffd34d] text-black text-[9px] font-semibold leading-[14px] whitespace-nowrap max-w-[90px] truncate"
          style={{ left: m.time * zoom }}>
          {m.label}
        </button>
      ))}
    </>
  );
}

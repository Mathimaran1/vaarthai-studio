// Click-to-select and drag handles for overlay / text layers on the preview.
// Moves write keyframes at the playhead when the layer already has keyframes.

import { useEffect, useRef } from 'react';
import { animatedProps, DEFAULT_CHROMA, visualLayersAt, type VisualLayer } from '../../../shared/layers.ts';

type CropSide = 'cropL' | 'cropT' | 'cropR' | 'cropB';
import { frameRangeAt, frameShift, normFrame } from '../../../shared/compositor.ts';
import { setProp } from '../lib/layerOps';
import { editedFrameAt, editFrameAt, fmtRange } from '../lib/frameRanges';
import { clipOverflow, mainClipAt, shiftedFrame } from './MainFrame';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { axisLock, posTip } from '../lib/stackOps';

/** Stable empty list so store selectors don't return a new array each call. */
const NONE: never[] = [];

/** Approximate on-screen box of a layer (frame px, centre + size). */
function boxOf(l: VisualLayer, t: number, W: number, H: number) {
  const a = animatedProps(l, t);
  if (l.kind === 'text') {
    const h = l.template === 'endcard' ? 1 : l.template === 'headline' ? 0.5 : l.template === 'lowerthird' ? 0.09 : 0.2;
    const w = l.template === 'endcard' ? 1 : 0.9;
    return { cx: a.x * W, cy: a.y * H, w: w * W * a.scale, h: h * H * a.scale, a };
  }
  return { cx: a.x * W, cy: a.y * H, w: a.w * W, h: a.h * H, a };
}

export default function LayerHandles({ frameW, frameH }: { frameW: number; frameH: number }) {
  const layers = useProjectStore((s) => s.project?.layers ?? NONE);
  const tracks = useProjectStore((s) => s.project?.layerTracks ?? NONE);
  const update = useProjectStore((s) => s.update);
  const time = useEditor((s) => s.time);
  const selection = useEditor((s) => s.selection);
  const mainFrames = useProjectStore((s) => (selection?.kind === 'video' ? s.project?.videoTrack.find((c) => c.id === selection.id)?.frames : undefined));
  const select = useEditor((s) => s.select);
  const pickKey = useEditor((s) => s.pickKey);
  const cropMode = useEditor((s) => s.cropMode);
  const rootRef = useRef<HTMLDivElement>(null);
  const mainDrag = useRef<{ id: string; t: number; px: number; py: number; sx: number; sy: number; moved: boolean } | null>(null);
  const drag = useRef<{ id: string; mode: 'move' | 'scale' | CropSide; px: number; py: number; x: number; y: number; w: number; h: number; s: number; crop: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (!pickKey && !cropMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') useEditor.getState().set({ pickKey: null, cropMode: null }); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickKey, cropMode]);

  const visible = visualLayersAt(layers, tracks, time).filter((l) => l.kind !== 'adjust');
  const lockedTrack = (l: VisualLayer) => !!tracks.find((t) => t.id === l.trackId)?.locked;
  const sel = selection?.kind === 'layer' ? visible.find((l) => l.id === selection.id) : undefined;

  const begin = (l: VisualLayer, mode: 'move' | 'scale' | CropSide, e: React.PointerEvent) => {
    const a = animatedProps(l, time);
    drag.current = { id: l.id, mode, px: e.clientX, py: e.clientY, x: a.x, y: a.y, w: a.w, h: a.h, s: a.scale, crop: mode.startsWith('crop') ? a[mode as CropSide] : 0, moved: false };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    if (pickKey) {
      // Eyedropper: read the un-keyed preview pixel under the pointer.
      const c = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Video preview"]');
      const d = c?.getContext('2d')?.getImageData(Math.round((px / frameW) * c.width), Math.round((py / frameH) * c.height), 1, 1).data;
      if (d) {
        const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        update((p) => ({ ...p, layers: (p.layers ?? []).map((l) => (l.id === pickKey && l.kind === 'media' ? { ...l, chroma: { ...DEFAULT_CHROMA, ...l.chroma, on: true, color: hex } } : l)) }));
      }
      useEditor.getState().set({ pickKey: null });
      return;
    }
    // Topmost layer under the pointer.
    const hit = [...visible].reverse().find((l) => {
      const b = boxOf(l, time, frameW, frameH);
      return Math.abs(px - b.cx) <= b.w / 2 && Math.abs(py - b.cy) <= b.h / 2;
    });
    if (!hit) {
      // Empty spot on the video: select the main clip under the playhead and drag its picture.
      const p = useProjectStore.getState().project;
      const c = p && !p.tracks?.video?.hidden ? mainClipAt(p, time) : undefined;
      if (!c) {
        select(null);
        return;
      }
      select({ kind: 'video', id: c.id });
      if (!p!.tracks?.video?.locked) {
        // Edits the framed range under the playhead, else the whole-clip frame.
        const f0 = editedFrameAt(c, time);
        const ov = clipOverflow(p!, c, f0);
        mainDrag.current = { id: c.id, t: time, px: e.clientX, py: e.clientY, sx: frameShift(f0, 'x', ov), sy: frameShift(f0, 'y', ov), moved: false };
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      }
      return;
    }
    select({ kind: 'layer', id: hit.id });
    if (!lockedTrack(hit)) begin(hit, 'move', e);
  };

  const onMove = (e: React.PointerEvent) => {
    const m = mainDrag.current;
    if (m) {
      let dx = (e.clientX - m.px) / frameW;
      let dy = (e.clientY - m.py) / frameH;
      if (!m.moved && Math.hypot(dx * frameW, dy * frameH) < 3) return;
      if (e.shiftKey) ({ dx, dy } = axisLock(dx, dy));
      if (!m.moved) { m.moved = true; beginGesture(); }
      update((p) => editFrameAt(p, m.id, m.t, (f, c) => shiftedFrame(p, c, 'y', m.sy + dy, shiftedFrame(p, c, 'x', m.sx + dx, f))));
      return;
    }
    const d = drag.current;
    if (!d) return;
    let dx = (e.clientX - d.px) / frameW;
    let dy = (e.clientY - d.py) / frameH;
    if (!d.moved && Math.hypot(dx * frameW, dy * frameH) < 3) return;
    if (!d.moved) {
      d.moved = true;
      beginGesture();
    }
    if (d.mode === 'move') {
      if (e.shiftKey) ({ dx, dy } = axisLock(dx, dy)); // Shift = horizontal or vertical only
      const r = rootRef.current?.getBoundingClientRect();
      const ratio = useProjectStore.getState().project?.ratio ?? '9:16';
      if (r) useEditor.getState().set({ dragTip: { x: (e.clientX - r.left) / frameW, y: (e.clientY - r.top) / frameH, text: posTip(d.x + dx, d.y + dy, ratio) } });
    }
    update((p) => ({
      ...p,
      layers: (p.layers ?? []).map((l) => {
        if (l.id !== d.id || l.kind === 'sfx') return l;
        if (d.mode === 'move') return setProp(setProp(l, 'x', +(d.x + dx).toFixed(4), time), 'y', +(d.y + dy).toFixed(4), time);
        if (d.mode.startsWith('crop')) {
          // Dragging an edge inward hides more of that side (fraction of the box).
          const side = d.mode as CropSide;
          const delta = side === 'cropL' ? dx / d.w : side === 'cropR' ? -dx / d.w : side === 'cropT' ? dy / d.h : -dy / d.h;
          return setProp(l, side, +Math.min(0.9, Math.max(0, d.crop + delta)).toFixed(4), time);
        }
        const k = Math.max(0.1, 1 + (dx + dy));
        if (l.kind === 'text') return setProp(l, 'scale', +(d.s * k).toFixed(3), time);
        return setProp(setProp(l, 'w', +(d.w * k).toFixed(4), time), 'h', +(d.h * k).toFixed(4), time);
      }),
    }));
  };
  const onUp = () => {
    if (drag.current?.moved || mainDrag.current?.moved) endGesture();
    drag.current = null;
    mainDrag.current = null;
    if (useEditor.getState().dragTip) useEditor.getState().set({ dragTip: null });
  };

  // Wheel / trackpad pinch over the video zooms the selected main clip (one undo step per burst).
  const mainSel = selection?.kind === 'video' ? selection.id : null;
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !mainSel) return;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      const p = useProjectStore.getState().project;
      const c = p?.videoTrack.find((x) => x.id === mainSel);
      if (!p || !c || p.tracks?.video?.locked) return;
      e.preventDefault();
      e.stopPropagation(); // not the player zoom
      if (!idle) beginGesture();
      clearTimeout(idle);
      idle = setTimeout(() => { idle = undefined; endGesture(); }, 350);
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const t = useEditor.getState().time;
      const s = Math.min(3, Math.max(1, (editedFrameAt(c, t)?.scale ?? 1) * k));
      update((q) => editFrameAt(q, mainSel, t, (f) => normFrame({ ...f, scale: Math.round(s * 1000) / 1000 })));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (idle) { clearTimeout(idle); endGesture(); }
    };
  }, [mainSel, update]);

  const hintRange = frameRangeAt(mainFrames, time);
  const framingHint = hintRange ? `Framing ${fmtRange(hintRange)}` : 'Framing the whole clip';
  const b = sel ? boxOf(sel, time, frameW, frameH) : null;
  const cropping = !!(b && sel && sel.kind === 'media' && cropMode === sel.id && !lockedTrack(sel));
  const crop = b ? { l: b.a.cropL * b.w, t: b.a.cropT * b.h, r: b.a.cropR * b.w, bt: b.a.cropB * b.h } : null;
  const edge = (side: CropSide, style: React.CSSProperties, cursor: string) => (
    <span key={side} role="slider" aria-label={`Crop ${side.slice(4).toLowerCase() === 'l' ? 'left' : side === 'cropR' ? 'right' : side === 'cropT' ? 'top' : 'bottom'}`}
      aria-valuenow={Math.round((b!.a[side] ?? 0) * 100)} tabIndex={-1}
      className="absolute bg-white border border-mint rounded-sm pointer-events-auto" style={{ ...style, cursor }}
      onPointerDown={(e) => { e.stopPropagation(); begin(sel!, side, e); }} />
  );
  return (
    <div ref={rootRef} className={`absolute inset-0 ${pickKey ? 'cursor-crosshair' : mainSel ? 'cursor-move' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ touchAction: 'none' }}>
      {mainSel && !pickKey && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-2 rounded-md bg-black/70 text-white text-[11px] px-2 py-1 pointer-events-none whitespace-nowrap">{framingHint}: drag to move, scroll to zoom</div>
      )}
      {pickKey && <div className="absolute left-2 right-2 top-2 rounded-md bg-black/75 text-white text-[11px] px-2 py-1 pointer-events-none text-center">Click the screen colour to key it out (Esc to cancel)</div>}
      {cropping && crop && (
        <div aria-hidden="false" className="absolute pointer-events-none border-2 border-dashed border-[#ffd34d]"
          style={{ left: b!.cx - b!.w / 2 + crop.l, top: b!.cy - b!.h / 2 + crop.t, width: Math.max(4, b!.w - crop.l - crop.r), height: Math.max(4, b!.h - crop.t - crop.bt) }}>
          {edge('cropL', { left: -5, top: '50%', width: 8, height: 26, marginTop: -13 }, 'ew-resize')}
          {edge('cropR', { right: -5, top: '50%', width: 8, height: 26, marginTop: -13 }, 'ew-resize')}
          {edge('cropT', { top: -5, left: '50%', height: 8, width: 26, marginLeft: -13 }, 'ns-resize')}
          {edge('cropB', { bottom: -5, left: '50%', height: 8, width: 26, marginLeft: -13 }, 'ns-resize')}
        </div>
      )}
      {b && sel && (
        <div aria-hidden="true" className="absolute border border-mint pointer-events-none"
          style={{ left: b.cx - b.w / 2, top: b.cy - b.h / 2, width: b.w, height: b.h, transform: `rotate(${b.a.rotation}deg)` }}>
          {!lockedTrack(sel) && (
            <span className="absolute -right-[6px] -bottom-[6px] w-3 h-3 bg-white border border-mint rounded-full pointer-events-auto cursor-nwse-resize"
              onPointerDown={(e) => { e.stopPropagation(); begin(sel, 'scale', e); }} />
          )}
        </div>
      )}
    </div>
  );
}

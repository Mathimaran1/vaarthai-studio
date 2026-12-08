// On-video editing of a stacked caption: every line has its own box.
// - drag a line = move that line only (snaps to the centre and the other lines' edges, with guides)
// - corner handles = that line's font size, side handles = that line's width
// - the small square "group" handle above the stack moves all lines
// The lines themselves are drawn by the canvas renderer (PremiumCanvas); these boxes are hit areas.
// Each drag is one undo step (beginGesture / endGesture).

import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../store/settingsStore';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { lineBoxes } from '../lib/premium';
import { axisLock, captionPos, clampDelta, keepLineInside, moveLine, moveStack, patchLine, posTip, snapBox } from '../lib/stackOps';
import type { Caption } from '../types';

/** Laid-out box (frame px) of line i; i = -1 is the number pop. Same layout as the canvas renderer. */
function boxOf(c: Caption, i: number, W: number, H: number): Box {
  if (i < 0) return c.numberPop ? lineBoxes({ ...c, lines: [c.numberPop] }, W, H)[0] : { x: 0, y: 0, w: 0, h: 0 };
  return lineBoxes(c, W, H)[i] ?? { x: 0, y: 0, w: 0, h: 0 };
}

type Mode = 'move' | 'group' | 'left' | 'right' | 'nw' | 'ne' | 'sw' | 'se';
type Box = { x: number; y: number; w: number; h: number };

/** true while Shift is held. */
function useShift(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = (e: KeyboardEvent) => setOn(e.shiftKey);
    const off = () => setOn(false);
    window.addEventListener('keydown', f);
    window.addEventListener('keyup', f);
    window.addEventListener('blur', off);
    return () => { window.removeEventListener('keydown', f); window.removeEventListener('keyup', f); window.removeEventListener('blur', off); };
  }, []);
  return on;
}

export default function StackBox({ c, frameW, frameH, selected }: { c: Caption; frameW: number; frameH: number; selected: boolean }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const locked = useProjectStore((s) => !!s.project?.tracks?.captions?.locked);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const edSet = useEditor((s) => s.set);
  const select = useEditor((s) => s.select);
  const snapOn = useEditor((s) => s.snap);
  const lineIndex = useEditor((s) => s.lineIndex);
  const shift = useShift();
  const advanced = useSettings((s) => s.advancedHandles) || shift;
  const drag = useRef<{ mode: Mode; i: number; px: number; py: number; c0: Caption; c0s: Map<string, Caption>; boxes: Box[]; np: Box | null; moved: boolean } | null>(null);
  const lines = c.lines ?? [];
  const boxes = lineBoxes(c, frameW, frameH);
  const npBox = c.numberPop ? boxOf(c, -1, frameW, frameH) : null;
  const union = boxes.length ? {
    x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)),
    r: Math.max(...boxes.map((b) => b.x + b.w)), b: Math.max(...boxes.map((b) => b.y + b.h)),
  } : { x: 0, y: 0, r: 0, b: 0 };

  const down = (mode: Mode, i: number) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if ((e.shiftKey || e.ctrlKey || e.metaKey) && mode !== 'group' && (c.lines?.length ?? 0) > 1) { // Shift-click a line: edit all its lines together
      select({ kind: 'caption', id: c.id }); edSet({ linesTogether: true, lineIndex: i, lineFocus: true, propsTab: 'lines' }); return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) { useEditor.getState().toggleGroup(c.id); return; }
    select({ kind: 'caption', id: c.id });
    if (mode !== 'group') edSet({ lineIndex: i, lineFocus: true, propsTab: 'lines' });
    if (locked) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    // Ctrl+A (lines together): dragging any line moves the whole stack, and with several captions selected, all of them by the same amount.
    const ed = useEditor.getState();
    const together = ed.linesTogether && lines.length > 1;
    const grp = ed.group.length > 1 && ed.group.includes(c.id) ? ed.group : [c.id];
    if (mode === 'move' && i >= 0 && (together || grp.length > 1)) mode = 'group';
    const c0s = new Map(useProjectStore.getState().project!.captions.filter((x) => grp.includes(x.id) && x.stacked && x.lines?.length).map((x) => [x.id, x] as const));
    c0s.set(c.id, c);
    drag.current = { mode, i, px: e.clientX, py: e.clientY, c0: c, c0s, boxes, np: npBox, moved: false };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    let dx = e.clientX - d.px;
    let dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    if (!d.moved) {
      d.moved = true;
      beginGesture(); // one undo step for the whole drag
      edSet({ dragging: true });
    }
    const l0 = d.i < 0 ? d.c0.numberPop! : d.c0.lines![d.i];
    const b0 = d.i < 0 ? d.np! : d.boxes[d.i];
    // Size / width changes start from the drag-start caption, then the line is shifted back inside the frame.
    const resized = (patch: { size?: number; width?: number }) => {
      const n = patchLine(d.c0, d.i, patch);
      return keepLineInside(n, d.i, boxOf(n, d.i, frameW, frameH), frameW, frameH);
    };
    // Shift while moving = horizontal or vertical only (the other axis stays where it started).
    const lock = (d.mode === 'group' || d.mode === 'move') && e.shiftKey;
    if (lock) ({ dx, dy } = axisLock(dx, dy));
    const fr = (e.currentTarget as HTMLElement).closest('[data-stack-frame]')?.getBoundingClientRect();
    const tip = (x: number, y: number) => fr && edSet({ dragTip: { x: (e.clientX - fr.left) / Math.max(1, fr.width), y: (e.clientY - fr.top) / Math.max(1, fr.height), text: posTip(x, y, ratio) } });
    const keepAxis = (s: { dx: number; dy: number; xs: number[]; ys: number[] }, ox: number, oy: number) =>
      lock ? (ox === 0 ? { ...s, dx: 0, xs: [] } : oy === 0 ? { ...s, dy: 0, ys: [] } : s) : s;
    if (d.mode === 'group') {
      const u = { x: Math.min(...d.boxes.map((b) => b.x)), y: Math.min(...d.boxes.map((b) => b.y)) };
      const r = Math.max(...d.boxes.map((b) => b.x + b.w)), bt = Math.max(...d.boxes.map((b) => b.y + b.h));
      dx = Math.min(Math.max(dx, -u.x), frameW - r);
      dy = Math.min(Math.max(dy, -u.y), frameH - bt);
      let xs: number[] = [], ys: number[] = [];
      if (snapOn) {
        const s = keepAxis(snapBox({ x: u.x + dx, y: u.y + dy, w: r - u.x, h: bt - u.y }, [], frameW, frameH), dx, dy);
        dx += s.dx; dy += s.dy; xs = s.xs; ys = s.ys;
      }
      ({ dx, dy } = clampDelta({ x: u.x, y: u.y, w: r - u.x, h: bt - u.y }, dx, dy, frameW, frameH)); // snapping never pushes it out
      edSet({ guides: { v: false, h: false, xs, ys } });
      useProjectStore.getState().update((p) => ({ ...p, captions: p.captions.map((x) => { const o = d.c0s.get(x.id); return o ? moveStack(o, dx / frameW, dy / frameH) : x; }) }));
      const p0 = captionPos(d.c0);
      tip(p0.x + dx / frameW, p0.y + dy / frameH);
    } else if (d.mode === 'move') {
      ({ dx, dy } = clampDelta(b0, dx, dy, frameW, frameH));
      let xs: number[] = [], ys: number[] = [];
      if (snapOn) {
        const s = keepAxis(snapBox({ ...b0, x: b0.x + dx, y: b0.y + dy }, d.boxes.filter((_, k) => k !== d.i), frameW, frameH), dx, dy);
        dx += s.dx; dy += s.dy; xs = s.xs; ys = s.ys;
      }
      edSet({ guides: { v: false, h: false, xs, ys } });
      // moveLine clamps again (after the snap) so the whole box stays inside the frame; only this line moves.
      const moved = moveLine(d.c0, d.i, b0, dx, dy, frameW, frameH);
      updateCaption(c.id, () => moved);
      const ml = d.i < 0 ? moved.numberPop : moved.lines?.[d.i];
      if (ml) tip(ml.x, ml.y);
    } else if (d.mode === 'left' || d.mode === 'right') {
      const frame = (e.currentTarget as HTMLElement).closest('[data-stack-frame]')!.getBoundingClientRect();
      const fx = e.clientX - frame.left;
      const w = Math.min(1, Math.max(0.1, (2 * Math.abs(fx - l0.x * frameW)) / frameW));
      updateCaption(c.id, () => resized({ width: +w.toFixed(4) }));
    } else {
      // Corner: font size scales with the pointer's distance from the line centre (centre stays put).
      const cx = b0.x + b0.w / 2, cy = b0.y + b0.h / 2;
      const frame = (e.currentTarget as HTMLElement).closest('[data-stack-frame]')!.getBoundingClientRect();
      const r0 = Math.hypot(d.px - frame.left - cx, d.py - frame.top - cy);
      const r1 = Math.hypot(e.clientX - frame.left - cx, e.clientY - frame.top - cy);
      const size = Math.round(Math.min(300, Math.max(12, l0.size * (r1 / Math.max(1, r0)))));
      updateCaption(c.id, () => resized({ size }));
    }
  };

  const up = () => {
    if (drag.current?.moved) endGesture();
    drag.current = null;
    edSet({ guides: { v: false, h: false }, dragging: false, dragTip: null });
  };

  const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  const handle = (mode: Mode, i: number, pos: React.CSSProperties, cursor: string) => {
    const side = mode === 'left' || mode === 'right';
    return (
      <span aria-hidden="true" data-handle={mode} onPointerDown={down(mode, i)} {...handlers}
        className="absolute flex items-center justify-center" style={{ width: side ? 14 : 16, height: side ? 24 : 16, ...pos, cursor, touchAction: 'none' }}>
        <span className={`pointer-events-none bg-white border border-mint ${side ? 'w-1.5 h-4 rounded-sm' : 'w-2.5 h-2.5 rounded-full'}`} />
      </span>
    );
  };
  const active = selected ? Math.min(lineIndex, lines.length - 1) : -1;
  const npActive = selected && lineIndex < 0;

  return (
    <div className="absolute inset-0 pointer-events-none" data-stack-frame="">
      {boxes.map((b, i) => (
        <div key={i} role="button" tabIndex={0} aria-label={`Caption line ${i + 1}: ${lines[i]?.text ?? ''}`} data-line={i} data-cap-id={c.id}
          onPointerDown={down('move', i)} {...handlers}
          onDoubleClick={(e) => { e.stopPropagation(); if (!locked) edSet({ editingId: c.id, playing: false }); }}
          style={{ position: 'absolute', left: b.x, top: b.y, width: Math.max(8, b.w), height: Math.max(8, b.h), pointerEvents: 'auto', cursor: locked ? 'default' : 'move', touchAction: 'none' }}>
          {selected && <span aria-hidden="true" className={`absolute -inset-[3px] border pointer-events-none ${i === active ? 'border-mint' : 'border-white/50 border-dashed'}`} />}
          {i === active && !locked && (
            <>
              {/* Side handles first (no taller than the line) so the corner handles stay on top on short lines. */}
              {advanced && handle('left', i, { left: -10, top: '50%', marginTop: -Math.min(12, b.h / 2), height: Math.min(24, b.h) }, 'ew-resize')}
              {advanced && handle('right', i, { right: -10, top: '50%', marginTop: -Math.min(12, b.h / 2), height: Math.min(24, b.h) }, 'ew-resize')}
              {handle('nw', i, { left: -11, top: -11 }, 'nwse-resize')}
              {handle('ne', i, { right: -11, top: -11 }, 'nesw-resize')}
              {handle('sw', i, { left: -11, bottom: -11 }, 'nesw-resize')}
              {handle('se', i, { right: -11, bottom: -11 }, 'nwse-resize')}
            </>
          )}
        </div>
      ))}
      {npBox && (
        <div role="button" tabIndex={0} aria-label={`Number pop: ${c.numberPop?.text ?? ''}`} data-line="number"
          onPointerDown={down('move', -1)} {...handlers}
          style={{ position: 'absolute', left: npBox.x, top: npBox.y, width: Math.max(8, npBox.w), height: Math.max(8, npBox.h), pointerEvents: 'auto', cursor: locked ? 'default' : 'move', touchAction: 'none' }}>
          {selected && <span aria-hidden="true" className={`absolute -inset-[3px] border pointer-events-none ${npActive ? 'border-mint' : 'border-white/50 border-dashed'}`} />}
        </div>
      )}
      {selected && !locked && advanced && boxes.length > 0 && (
        <span role="button" aria-label="Move the whole stack" title="Move the whole stack" data-handle="group" onPointerDown={down('group', Math.max(0, active))} {...handlers}
          className="absolute flex items-center justify-center bg-mint text-black rounded-sm text-[10px] font-bold"
          style={{ left: (union.x + union.r) / 2 - 9, top: Math.max(0, union.y - 26), width: 18, height: 18, cursor: 'move', pointerEvents: 'auto', touchAction: 'none' }}>
          ✥
        </span>
      )}
    </div>
  );
}

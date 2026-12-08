// Ctrl / Cmd + drag on the video draws a box; every caption it touches is selected together.
// (A plain drag already moves the picture or an overlay.) Listens on the video frame, its parent.
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';

type Box = { x: number; y: number; w: number; h: number };

export default function BoxSelect() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const frame = ref.current?.parentElement;
    if (!frame) return;
    let from: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      // Ctrl-click on a caption itself keeps its meaning (add / remove from the group).
      if (!(e.ctrlKey || e.metaKey) || e.button !== 0 || (e.target as HTMLElement).closest('[data-cap-id], [data-handle], textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      from = { x: e.clientX, y: e.clientY };
      frame.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!from) return;
      const r = frame.getBoundingClientRect();
      setBox({ x: Math.min(from.x, e.clientX) - r.left, y: Math.min(from.y, e.clientY) - r.top, w: Math.abs(e.clientX - from.x), h: Math.abs(e.clientY - from.y) });
    };
    const up = (e: PointerEvent) => {
      if (!from) return;
      const [l, rt, t, b] = [Math.min(from.x, e.clientX), Math.max(from.x, e.clientX), Math.min(from.y, e.clientY), Math.max(from.y, e.clientY)];
      from = null;
      setBox(null);
      const ids = [...frame.querySelectorAll<HTMLElement>('[data-cap-id]')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right >= l && r.left <= rt && r.bottom >= t && r.top <= b;
      }).map((el) => el.dataset.capId!);
      if (ids.length) useEditor.getState().selectGroup([...new Set(ids)]);
    };
    frame.addEventListener('pointerdown', down, true);
    frame.addEventListener('pointermove', move);
    frame.addEventListener('pointerup', up);
    return () => {
      frame.removeEventListener('pointerdown', down, true);
      frame.removeEventListener('pointermove', move);
      frame.removeEventListener('pointerup', up);
    };
  }, []);
  return <div ref={ref} aria-hidden="true" className="absolute z-40 pointer-events-none border border-mint bg-mint/15" style={box ? { left: box.x, top: box.y, width: box.w, height: box.h } : { display: 'none' }} />;
}

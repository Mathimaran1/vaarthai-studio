// Pointer-event drag of a text template from the Text tab onto the timeline
// (no HTML5 drag-and-drop, same approach as lib/mediaDrag.ts).
import { create } from 'zustand';

export interface TemplateDragItem { key: string; label: string; thumb?: string }
interface DragState { item: TemplateDragItem | null; x: number; y: number }
export const useTemplateDrag = create<DragState>(() => ({ item: null, x: 0, y: 0 }));

/** Returns true when the drop was handled (pointer was over the timeline). */
type DropFn = (key: string, x: number, y: number) => boolean;
let dropHandler: DropFn | null = null;
export function setTemplateDropHandler(fn: DropFn | null) { dropHandler = fn; }

let justDragged = false;
/** True right after a real drag so the tile's click doesn't also add a template. */
export const templateJustDragged = () => justDragged;

const THRESHOLD = 5;

export function startTemplateDrag(e: React.PointerEvent, item: TemplateDragItem) {
  if (e.button !== 0) return;
  const sx = e.clientX, sy = e.clientY;
  let active = false;
  const move = (ev: PointerEvent) => {
    if (!active && Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
    active = true;
    useTemplateDrag.setState({ item, x: ev.clientX, y: ev.clientY });
  };
  const end = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('keydown', esc);
    if (active) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 50);
      if (ev.type === 'pointerup') dropHandler?.(item.key, ev.clientX, ev.clientY);
    }
    useTemplateDrag.setState({ item: null });
  };
  const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(new PointerEvent('pointercancel')); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('keydown', esc);
}

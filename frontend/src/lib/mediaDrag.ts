// Pointer-event drag from the Media panel to the timeline (no HTML5 drag-and-drop, so it works in Brave).
import { create } from 'zustand';
import type { MediaItem } from '../types';

interface DragState { item: MediaItem | null; x: number; y: number }
export const useMediaDrag = create<DragState>(() => ({ item: null, x: 0, y: 0 }));

type DropFn = (m: MediaItem, x: number, y: number) => void;
let dropHandler: DropFn | null = null;
/** The timeline registers itself here; returns an unregister function. */
export function setMediaDropHandler(fn: DropFn | null) { dropHandler = fn; }

/** Set after a real drag so the tile's click/double-click doesn't also fire. */
export let justDragged = false;

const THRESHOLD = 5;

/** Call from onPointerDown of a media tile. Plain clicks (no movement) are left alone. */
export function startMediaDrag(e: React.PointerEvent, m: MediaItem) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
  const sx = e.clientX, sy = e.clientY;
  let active = false;
  const move = (ev: PointerEvent) => {
    if (!active && Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
    active = true;
    useMediaDrag.setState({ item: m, x: ev.clientX, y: ev.clientY });
  };
  const end = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('keydown', esc);
    if (active) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 50);
      if (ev.type === 'pointerup') dropHandler?.(m, ev.clientX, ev.clientY);
    }
    useMediaDrag.setState({ item: null });
  };
  const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(new PointerEvent('pointercancel')); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('keydown', esc);
}

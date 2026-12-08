// Auto-preview of one caption (Animation tab): play it once from its start to its end, then go back paused to where
// the playhead was. Pure helpers + one store action; never touches the project (no undo steps).
import { useEditor } from '../store/editorStore';

export type PreviewRange = { end: number; back: number };
type PlayState = { time: number; playing: boolean; previewRange: PreviewRange | null };

/** Patch that starts the preview of [start, end). A preview already running keeps its original playhead. */
export function previewStart(s: PlayState, start: number, end: number) {
  return { time: start, playing: true, playbackRate: 1, previewRange: { end, back: s.previewRange?.back ?? s.time } };
}

/** Clock step during a preview: null = keep playing; else the patch that stops it and restores the playhead. */
export function previewStep(range: PreviewRange | null, t: number) {
  if (!range || t < range.end) return null;
  return { time: range.back, playing: false, previewRange: null };
}

/** Play caption [start, end) once, then return to the previous playhead. */
export function previewCaption(start: number, end: number) {
  const ed = useEditor.getState();
  const p = previewStart(ed, start, end);
  ed.seek(p.time);
  ed.set(p);
}

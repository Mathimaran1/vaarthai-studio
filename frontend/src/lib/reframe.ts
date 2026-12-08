// Auto-reframe: make a clip fill the frame (cover instead of fit) and keep the person in the middle.
// Without any face detection: the person is taken to be at the face zone of the project (the middle by default).
import { frameOverflow, normFrame, withFrameShift } from '../../../shared/compositor.ts';
import { findSubject } from './api';
import { useProjectStore } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { DEFAULT_FACE_ZONE, type Project, type Ratio } from '../types';

export const ratioAspect = (r: Ratio) => (r === '16:9' ? 16 / 9 : r === '1:1' ? 1 : 9 / 16);

/** The zoom (1 = plain fit) at which a w×h picture exactly covers the frame. */
export function fillScale(w: number, h: number, ratio: Ratio): number {
  const fa = ratioAspect(ratio), ia = w / h;
  return Math.max(1, ia > fa ? ia / fa : fa / ia);
}

/** Fill the frame with the given main clips (all when `ids` is omitted). Clips that already fit are left alone. One update. */
export type Focus = { x: number; y: number };
/**
 * `focus` = where the person is per media id (from the backend); without it the project's face zone (the middle by default) is used.
 * The person is brought to the middle sideways and to about 40 % from the top.
 */
export function reframeClips(p: Project, ids?: string[], focus: Record<string, Focus | null | undefined> = {}): Project {
  const zone = p.faceZone ?? DEFAULT_FACE_ZONE;
  const fa = ratioAspect(p.ratio);
  const W = fa >= 1 ? 1000 : Math.round(1000 * fa), H = fa >= 1 ? Math.round(1000 / fa) : 1000;
  return {
    ...p,
    videoTrack: p.videoTrack.map((c) => {
      if (ids && !ids.includes(c.id)) return c;
      const m = p.media.find((x) => x.id === c.mediaId);
      if (!m?.width || !m.height || m.kind === 'audio') return c;
      const f0 = focus[c.mediaId] ?? { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
      const fx = f0.x, fy = f0.y;
      const need = fillScale(m.width, m.height, p.ratio);
      if (need < 1.02) return c;
      const sc = Math.min(4, need); // the zoom is capped at 400 %
      const ov = frameOverflow(m.width, m.height, W, H, { scale: sc });
      // shift the picture so the person (fx, fy of the source) lands in the middle of the frame
      const picW = (m.width * Math.min(W / m.width, H / m.height) * sc) / W, picH = (m.height * Math.min(W / m.width, H / m.height) * sc) / H;
      const lim = (v: number, o: number) => Math.max(-o, Math.min(o, v)); // never slide so far that an edge shows
      let f = withFrameShift({ scale: sc }, 'x', lim((0.5 - fx) * picW, ov.x), ov);
      f = withFrameShift(f, 'y', lim((0.4 - fy) * picH, ov.y), ov);
      return { ...c, frame: normFrame(f) };
    }),
  };
}

const subjectCache = new Map<string, Focus | null>();
/** Fill the frame with the person kept in the middle: asks the backend where the person is (once per file), then reframes in one undo step. */
export async function autoReframe(ids?: string[]): Promise<void> {
  const st = useProjectStore.getState();
  const p = st.project;
  if (!p) return;
  const want = [...new Set(p.videoTrack.filter((c) => !ids || ids.includes(c.id)).map((c) => c.mediaId))].filter((id) => !subjectCache.has(id));
  const toast = useEditor.getState().toast;
  if (want.length) toast({ kind: 'info', text: 'Finding the person…' });
  await Promise.all(want.map(async (id) => {
    try { const s = await findSubject(id); subjectCache.set(id, s ? { x: s.x, y: s.y } : null); } catch { /* offline model missing: use the face zone */ }
  }));
  const focus = Object.fromEntries([...subjectCache]);
  st.update((q) => reframeClips(q, ids, focus));
  if (want.some((id) => subjectCache.get(id) === null)) toast({ kind: 'info', text: 'Could not find a person in one clip, so it is centred.' });
}

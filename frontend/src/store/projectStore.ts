// Project state with undo/redo (zustand + zundo temporal, limit 200).
//
// Every project change goes through `update(fn)`. Drags/resizes call
// `beginGesture()` on the first pointer move and `endGesture()` on pointerup
// so a whole drag is ONE undo step. Bulk actions (import, paste, generate,
// replace all, apply to all) are a single `update` call = one undo step.

import { create } from 'zustand';
import { temporal } from 'zundo';
import { useStore } from 'zustand';
import type { Caption, Project } from '../types';
import { useEditor } from './editorStore';
import { clampCaption, fixCaptionWords, videoDuration } from '../lib/projectOps';
import { syncLines } from '../lib/stackOps';
import { syncFrameRanges } from '../lib/frameRanges';

/** Keep captions inside the video, their word timings fresh and text/lines in sync (old captions get `lines`);
 * keeps object identity when nothing changed. */
const withFixedWords = (p0: Project): Project => {
  const p = syncFrameRanges(p0); // framed ranges follow their overlay layer
  const dur = videoDuration(p);
  const caps = p.captions.map((c) => fixCaptionWords(clampCaption(syncLines(c, p.ratio), dur)));
  return caps.some((c, i) => c !== p.captions[i]) ? { ...p, captions: caps } : p;
};

type ProjectState = {
  project: Project | null;
  /** Replace project without recording history (used on load). */
  load: (p: Project | null) => void;
  /** Apply a change (recorded as one undo step unless a gesture is active). */
  update: (fn: (p: Project) => Project) => void;
  /** `group` = also apply to the other captions selected together with `id` (a plain object patch moves them by the same offset). */
  updateCaption: (id: string, patch: Partial<Caption> | ((c: Caption) => Caption), group?: boolean) => void;
};

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set, get) => ({
      project: null,
      load: (p) => {
        set({ project: p ? withFixedWords(p) : p });
        useProjectStore.temporal.getState().clear();
      },
      update: (fn) => {
        const p = get().project;
        if (!p) return;
        const next = fn(p);
        if (next === p) return;
        set({ project: { ...withFixedWords(next), updatedAt: new Date().toISOString() } });
      },
      updateCaption: (id, patch, group = false) => {
        const g = useEditor.getState().group;
        const ids = group && g.length > 1 && g.includes(id) ? g : [id];
        get().update((p) => {
          const prim = p.captions.find((c) => c.id === id);
          const dx = typeof patch === 'function' || !prim || patch.x === undefined ? 0 : patch.x - prim.x;
          const dy = typeof patch === 'function' || !prim || patch.y === undefined ? 0 : patch.y - prim.y;
          const clamp = (v: number) => Math.min(1, Math.max(0, +v.toFixed(4)));
          return {
            ...p,
            captions: p.captions.map((c) => {
              if (!ids.includes(c.id)) return c;
              if (typeof patch === 'function') return patch(c);
              if (c.id === id) return { ...c, ...patch };
              const { x: _x, y: _y, ...rest } = patch; // others keep their own place and only shift by the same offset
              return { ...c, ...rest, ...(patch.x !== undefined ? { x: clamp(c.x + dx) } : {}), ...(patch.y !== undefined ? { y: clamp(c.y + dy) } : {}) };
            }),
          };
        });
      },
    }),
    {
      limit: 200,
      partialize: (s) => ({ project: s.project }),
      equality: (a, b) => a.project === b.project,
    },
  ),
);

// ---- Gesture grouping ------------------------------------------------------

let gestureActive = false;

/** Call on the first move of a drag. Records the pre-drag state, then pauses history. */
export function beginGesture() {
  if (gestureActive) return;
  gestureActive = true;
  const t = useProjectStore.temporal.getState();
  const p = useProjectStore.getState().project;
  if (p) {
    // Push a checkpoint: a shallow copy makes zundo store the pre-drag state.
    useProjectStore.setState({ project: { ...p } });
  }
  t.pause();
}

/** Call on pointerup. Resumes history so the drag counts as one undo step. */
export function endGesture() {
  if (!gestureActive) return;
  gestureActive = false;
  useProjectStore.temporal.getState().resume();
}

export const undo = () => !gestureActive && useProjectStore.temporal.getState().undo();
export const redo = () => !gestureActive && useProjectStore.temporal.getState().redo();

export function useHistory() {
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0);
  return { canUndo, canRedo };
}

export const getProject = () => useProjectStore.getState().project;

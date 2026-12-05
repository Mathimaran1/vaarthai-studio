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
import { clampCaption, fixCaptionWords, videoDuration } from '../lib/projectOps';

/** Keep captions inside the video and their word timings fresh; keeps object identity when nothing changed. */
const withFixedWords = (p: Project): Project => {
  const dur = videoDuration(p);
  const caps = p.captions.map((c) => fixCaptionWords(clampCaption(c, dur)));
  return caps.some((c, i) => c !== p.captions[i]) ? { ...p, captions: caps } : p;
};

type ProjectState = {
  project: Project | null;
  /** Replace project without recording history (used on load). */
  load: (p: Project | null) => void;
  /** Apply a change (recorded as one undo step unless a gesture is active). */
  update: (fn: (p: Project) => Project) => void;
  updateCaption: (id: string, patch: Partial<Caption> | ((c: Caption) => Caption)) => void;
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
      updateCaption: (id, patch) =>
        get().update((p) => ({
          ...p,
          captions: p.captions.map((c) => (c.id !== id ? c : typeof patch === 'function' ? patch(c) : { ...c, ...patch })),
        })),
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

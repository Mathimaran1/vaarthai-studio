// Editor UI state (not part of undo history and not saved with the project).

import { create } from 'zustand';
import type { Caption, Selection } from '../types';
import { useSettings } from './settingsStore';

export type LeftPanel = 'media' | 'audio' | 'text' | 'captions' | 'styles' | 'layouts' | 'effects' | 'sounds' | 'animate' | 'settings';
export type CaptionsTab = 'auto' | 'local' | 'paste' | 'list';
export type MediaView = 'import' | 'videos' | 'photos' | 'music' | 'broll';
export type PropsTab = 'text' | 'animation' | 'highlight';
/** Player zoom: 'fit' or a scale where 1 = 100% (canvas short side 1080px * 0.5) */
export type PlayerZoom = 'fit' | 0.5 | 0.75 | 1 | 1.5 | 2;
export type Modal = 'find' | 'keys' | 'export' | null;

export type BackgroundTask = {
  label: string;
  progress: number;
  step?: string;
  cancel?: () => void;
};

export type Toast = { id: number; kind: 'info' | 'error' | 'success'; text: string; action?: { label: string; run: () => void } };

type EditorState = {
  time: number;
  playing: boolean;
  selection: Selection;
  editingId: string | null;
  zoom: number; // timeline pixels per second
  snap: boolean;
  safe: boolean;
  panel: LeftPanel;
  captionsTab: CaptionsTab;
  mediaView: MediaView;
  propsTab: PropsTab;
  playerZoom: PlayerZoom;
  dragging: boolean; // a caption is being dragged on the video (shows safe zones)
  /** Rough captions streamed while Auto captions runs (shown on the timeline only). */
  previewCaptions: Caption[];
  modal: Modal;
  savedAt: Date | null;
  task: BackgroundTask | null;
  toasts: Toast[];
  guides: { v: boolean; h: boolean };
  seekNonce: number; // bumps when the user seeks (player resyncs media)
  /** Overlay whose chroma-key colour is being picked on the video (keying is paused meanwhile). */
  pickKey: string | null;
  /** Overlay being cropped with handles on the video. */
  cropMode: string | null;
  set: (patch: Partial<EditorState>) => void;
  seek: (t: number) => void;
  select: (s: Selection) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
};

let toastId = 1;

export const useEditor = create<EditorState>()((set) => ({
  time: 0,
  playing: false,
  selection: null,
  editingId: null,
  zoom: 40,
  snap: useSettings.getState().defaults.snap,
  safe: useSettings.getState().defaults.safeZones,
  panel: 'captions',
  captionsTab: 'auto',
  mediaView: 'import',
  propsTab: 'text',
  playerZoom: 'fit',
  dragging: false,
  previewCaptions: [],
  pickKey: null,
  cropMode: null,
  modal: null,
  savedAt: null,
  task: null,
  toasts: [],
  guides: { v: false, h: false },
  seekNonce: 0,
  set: (patch) => set(patch),
  seek: (t) => set((s) => ({ time: Math.max(0, t), seekNonce: s.seekNonce + 1 })),
  select: (selection) => set({ selection }),
  toast: (t) => {
    if (useEditor.getState().toasts.some((x) => x.text === t.text)) return; // no duplicate stacks
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    if (!t.action) setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

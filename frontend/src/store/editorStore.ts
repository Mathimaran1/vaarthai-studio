// Editor UI state (not part of undo history and not saved with the project).

import { create } from 'zustand';
import type { Selection } from '../types';
import { useSettings } from './settingsStore';

export type LeftPanel = 'media' | 'audio' | 'text' | 'captions' | 'styles' | 'behind' | 'background' | 'spotlight' | 'looks' | 'layouts' | 'effects' | 'filters' | 'transitions' | 'sounds' | 'animate' | 'settings';
export type CaptionsTab = 'paste' | 'upload' | 'list';
export type MediaView = 'import' | 'videos' | 'photos' | 'music' | 'broll';
export type PropsTab = 'text' | 'lines' | 'animation' | 'highlight';
/** Player zoom: 'fit' or a scale where 1 = 100% (canvas short side 1080px * 0.5) */
export type PlayerZoom = 'fit' | 0.5 | 0.75 | 1 | 1.5 | 2;
/** Tabs of the middle panel. */
export type Dock = 'props' | 'colour' | 'effects' | 'sound' | 'templates';
export type TemplateFolder = 'styles' | 'layouts';
/** Older panel ids that now live in the middle panel. */
function dockFor(panel?: LeftPanel): Partial<{ dock: Dock; fxCat: string; tplFolder: TemplateFolder }> | null {
  if (panel === 'effects' || panel === 'filters' || panel === 'transitions') return { dock: 'effects', fxCat: panel === 'effects' ? 'all' : panel };
  if (panel === 'styles' || panel === 'layouts') return { dock: 'templates', tplFolder: panel };
  return null;
}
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
  /** Preview playback speed (Tap to sync offers 0.75x); 1 = normal. */
  playbackRate: number;
  selection: Selection;
  /** Captions selected together (2+ = a group; edits to the selected caption apply to all of them). Empty = just `selection`. */
  group: string[];
  /** Stacked captions: edit every line of the caption at once (Lines tab, or Shift-click a line on the video). */
  linesTogether: boolean;
  editingId: string | null;
  zoom: number; // timeline pixels per second
  snap: boolean;
  safe: boolean;
  panel: LeftPanel;
  dock: Dock;
  /** Effects browser category. */
  fxCat: string;
  tplFolder: TemplateFolder;
  captionsTab: CaptionsTab;
  mediaView: MediaView;
  /** Styles tab view: a premium style group, 'Stacked' or 'Simple'. */
  stylesView: string;
  propsTab: PropsTab;
  playerZoom: PlayerZoom;
  dragging: boolean; // a caption is being dragged on the video (shows safe zones)
  modal: Modal;
  savedAt: Date | null;
  task: BackgroundTask | null;
  toasts: Toast[];
  /** Snap guides: centre lines, plus extra x / y positions (0–1 of the frame) for line-edge snapping. */
  guides: { v: boolean; h: boolean; xs?: number[]; ys?: number[] };
  /** Live X / Y readout near the pointer while dragging on the video (x, y = pointer, 0–1 of the frame). */
  dragTip: { x: number; y: number; text: string } | null;
  /** Selected line of a stacked caption (Lines tab / on-video box). */
  lineIndex: number;
  /** true when a line (or the number pop, lineIndex -1) itself was clicked: Delete removes only that line. */
  lineFocus: boolean;
  /** Caption whose text box in the Caption list should take the focus (new caption); cleared once focused. */
  focusCaptionText: string | null;
  seekNonce: number; // bumps when the user seeks (player resyncs media)
  /** Short auto-preview (Animation tab): stop at `end`, then go back to `back` paused. */
  previewRange: { end: number; back: number } | null;
  /** Overlay whose chroma-key colour is being picked on the video (keying is paused meanwhile). */
  pickKey: string | null;
  /** Overlay being cropped with handles on the video. */
  cropMode: string | null;
  set: (patch: Partial<EditorState>) => void;
  seek: (t: number) => void;
  select: (s: Selection) => void;
  /** Shift / Ctrl-click: add or remove a caption from the group (the clicked one becomes the selection). */
  toggleGroup: (id: string) => void;
  selectGroup: (ids: string[]) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
};

let toastId = 1;
/** Toasts of the same kind: same type and same text once numbers and quoted names are ignored. */
export const toastKey = (t: { kind: string; text: string }) => `${t.kind}:${t.text.replace(/\d+/g, '#').replace(/“[^”]*”/g, '“”')}`;

export const useEditor = create<EditorState>()((set) => ({
  time: 0,
  playing: false,
  playbackRate: 1,
  selection: null,
  group: [],
  linesTogether: false,
  editingId: null,
  zoom: 40,
  snap: useSettings.getState().defaults.snap,
  safe: useSettings.getState().defaults.safeZones,
  panel: 'captions',
  dock: 'props',
  fxCat: 'all',
  tplFolder: 'styles',
  captionsTab: 'paste',
  mediaView: 'import',
  stylesView: 'Classic',
  propsTab: 'text',
  playerZoom: 'fit',
  dragging: false,
  pickKey: null,
  cropMode: null,
  modal: null,
  savedAt: null,
  task: null,
  toasts: [],
  guides: { v: false, h: false },
  dragTip: null,
  lineIndex: 0,
  lineFocus: false,
  focusCaptionText: null,
  seekNonce: 0,
  previewRange: null,
  set: (patch) => {
    const moved = dockFor(patch.panel);
    if (!moved) return set(patch);
    const { panel: _moved, ...rest } = patch;
    return set({ ...rest, ...moved });
  },
  seek: (t) => set((s) => ({ time: Math.max(0, t), seekNonce: s.seekNonce + 1 })),
  // Picking a caption that is in the group keeps the group (so dragging one moves them all); anything else ends it.
  select: (selection) => set((s) => ({
    selection, lineFocus: false,
    // Colour and Sound have nothing for text items: show their properties instead.
    dock: selection && selection.kind !== 'video' && selection.kind !== 'music' && (s.dock === 'colour' || s.dock === 'sound') ? 'props' : s.dock, lineIndex: s.lineIndex < 0 ? 0 : s.lineIndex,
    group: selection?.kind === 'caption' && s.group.includes(selection.id) ? s.group : [],
    linesTogether: selection?.kind === 'caption' ? s.linesTogether : false,
  })),
  toggleGroup: (id) => set((s) => {
    const base = s.group.length ? s.group : s.selection?.kind === 'caption' ? [s.selection.id] : [];
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    const keep = next.length ? (next.includes(id) ? id : next[next.length - 1]) : null;
    return { group: next.length > 1 ? next : [], selection: keep ? { kind: 'caption', id: keep } : null, lineFocus: false };
  }),
  selectGroup: (ids) => set(() => ({ group: ids.length > 1 ? ids : [], selection: ids.length ? { kind: 'caption', id: ids[0] } : null, lineFocus: false })),
  toast: (t) => {
    // A newer toast replaces older ones of the same kind (e.g. repeated "Applied to N captions"); at most 2 are kept.
    const id = toastId++;
    const same = toastKey(t);
    set((s) => ({ toasts: [...s.toasts.filter((x) => toastKey(x) !== same), { ...t, id }].slice(-2) }));
    // Success / info toasts go away after 5 s (Undo stays on Ctrl+Z); errors with an action stay until dismissed.
    if (!t.action || t.kind !== 'error') setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

// Editor: top bar · tool rail · left panel · player · properties · timeline.

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import EphemeralBanner from '../components/EphemeralBanner';
import ExportDialog from '../components/ExportDialog';
import FindReplaceDialog from '../components/FindReplaceDialog';
import Player from '../components/Player';
import Dock from '../components/pro/Dock';
import ToolStrip from '../components/pro/ToolStrip';
import ShortcutsDialog from '../components/ShortcutsDialog';
import Timeline from '../components/Timeline';
import LeftPanel from '../components/LeftPanel';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import TopBar from '../components/TopBar';
import { Toasts } from '../components/ui';
import { loadProject, saveProject } from '../lib/db';
import { fetchServerProjects } from '../lib/serverProjects';
import {
  addCaptionAtPlayhead, deleteKey, nudgeSelected, refreshMediaUntilReady, splitAtPlayhead, copySelected, pasteAtPlayhead, duplicateSelected,
} from '../lib/editorActions';
import { fixOverlaps, overlappingIds, timelineDuration } from '../lib/projectOps';
import { COMPACT_MAX_H } from '../lib/useViewport';
import { useEditor, type CaptionsTab } from '../store/editorStore';
import { redo, undo, useProjectStore } from '../store/projectStore';

/** True when the key event comes from a text field (shortcuts are ignored). */
function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  if (tag === 'TEXTAREA' || t.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = (t as HTMLInputElement).type;
    return !['checkbox', 'radio', 'range', 'button'].includes(type);
  }
  return tag === 'SELECT';
}

const TL_KEY = 'vs-timeline-h';
const TL_MIN = 200;
/** Keeps 160 px for the player area above the timeline. */
const tlMax = () => Math.max(TL_MIN, window.innerHeight - 40 - 220);
const clampTl = (h: number) => Math.round(Math.min(tlMax(), Math.max(TL_MIN, h)));

/** Timeline height in px: default 36% of the window, min 200 px, remembered in localStorage. */
function useTimelineHeight(): [number, (h: number) => void] {
  const [h, setH] = useState(() => {
    const saved = Number(localStorage.getItem(TL_KEY));
    return clampTl(saved > 0 ? saved : window.innerHeight * 0.36);
  });
  useEffect(() => {
    const onResize = () => setH((v) => clampTl(v));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const set = (v: number) => {
    const c = clampTl(v);
    setH(c);
    localStorage.setItem(TL_KEY, String(c));
  };
  return [h, set];
}

/** Drag handle on the timeline's top edge (pointer events; arrow keys also work). */
function TimelineSplitter({ height, onChange }: { height: number; onChange: (h: number) => void }) {
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.dataset.separator = 'active';
    const y0 = e.clientY;
    const h0 = height;
    const move = (ev: PointerEvent) => onChange(h0 + (y0 - ev.clientY));
    const up = () => {
      delete el.dataset.separator;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return (
    <div role="separator" aria-orientation="horizontal" aria-label="Resize timeline" title="Drag to resize the timeline"
      aria-valuenow={height} aria-valuemin={TL_MIN} tabIndex={0}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onChange(window.innerHeight * 0.36)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); onChange(height + 16); }
        if (e.key === 'ArrowDown') { e.preventDefault(); onChange(height - 16); }
      }}
      className="resize-handle-h shrink-0 cursor-row-resize touch-none" />
  );
}

export default function Editor() {
  const { id } = useParams();
  const nav = useNavigate();
  const [search] = useSearchParams();
  const project = useProjectStore((s) => s.project);
  const load = useProjectStore((s) => s.load);
  const modal = useEditor((s) => s.modal);
  const toasts = useEditor((s) => s.toasts);
  const dismiss = useEditor((s) => s.dismiss);
  const [missing, setMissing] = useState(false);
  const [tlH, setTlH] = useTimelineHeight();
  const cols = useDefaultLayout({ id: 'vs-pro-cols', storage: localStorage });
  const top = useDefaultLayout({ id: 'vs-pro-top', storage: localStorage });
  const loadedId = useRef<string | null>(null);

  // Load project from IndexedDB.
  useEffect(() => {
    let alive = true;
    if (!id) return;
    loadProject(id).then(async (loaded) => {
      let p = loaded;
      if (!p) {
        // Not in this browser: fall back to the copy saved on the server (data/projects).
        p = (await fetchServerProjects()).find((s) => s.id === id);
        if (p && alive) await saveProject(p);
      }
      if (!alive) return;
      if (!p) {
        setMissing(true);
        return;
      }
      loadedId.current = p.id;
      // One-off migration: captions now share a single lane without overlaps.
      const overlaps = overlappingIds(p.captions).size;
      if (overlaps) p = { ...p, captions: fixOverlaps(p.captions) };
      load(p);
      if (overlaps) {
        void saveProject(p);
        useEditor.getState().toast({ kind: 'info', text: `Fixed ${overlaps} overlapping captions so each one shows on its own.` });
      }
      if (window.innerHeight < COMPACT_MAX_H && !localStorage.getItem('vs-tip-f11')) {
        localStorage.setItem('vs-tip-f11', '1');
        useEditor.getState().toast({ kind: 'info', text: 'Tip: press F11 for more space.' });
      }
      const tab = search.get('tab') as CaptionsTab | null;
      useEditor.getState().set({
        time: 0, playing: false, selection: null, editingId: null, modal: null, task: null,
        panel: 'captions', captionsTab: tab && ['paste', 'upload', 'list'].includes(tab) ? tab : p.captions.length ? 'list' : 'paste',
        savedAt: new Date(p.updatedAt),
      });
      // Keep polling media still being processed (preview copy / waveform).
      p.media.filter((m) => !m.ready && m.kind !== 'image').forEach((m) => void refreshMediaUntilReady(m.id));
    });
    return () => {
      alive = false;
      useEditor.getState().set({ playing: false });
    };
  }, [id, load, search]);

  // Autosave (debounced 1 s) to IndexedDB.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useProjectStore.subscribe((s, prev) => {
      if (!s.project || s.project === prev.project || s.project.id !== loadedId.current) return;
      if (timer) clearTimeout(timer);
      const p = s.project;
      timer = setTimeout(() => {
        void saveProject(p).then(() => useEditor.getState().set({ savedAt: new Date() }));
      }, 1000);
    });
    const flush = () => {
      const p = useProjectStore.getState().project;
      if (timer && p) void saveProject(p);
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      unsub();
      flush();
      if (timer) clearTimeout(timer);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ed = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'a' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable)) {
        const ids = useProjectStore.getState().project?.captions.map((c) => c.id) ?? [];
        if (ids.length) { e.preventDefault(); ed.selectGroup(ids); ed.set({ linesTogether: true }); } // Ctrl+A: every caption and every line in them, edited together
        return;
      }
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        ed.set({ modal: 'find' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        ed.set({ modal: 'export' });
        return;
      }
      if (ed.modal || isTyping(e)) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') { // Ctrl+K: cut at the playhead (same as S)
        e.preventDefault();
        splitAtPlayhead();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && ['c', 'v', 'd'].includes(e.key.toLowerCase())) {
        const k = e.key.toLowerCase();
        if (k === 'c' && copySelected()) e.preventDefault();
        else if (k === 'v' && pasteAtPlayhead()) e.preventDefault();
        else if (k === 'd') { e.preventDefault(); duplicateSelected(); }
        return;
      }
      if (mod) return;
      switch (e.key) {
        case ' ': {
          e.preventDefault();
          const p = useProjectStore.getState().project;
          if (p && !ed.playing && ed.time >= timelineDuration(p) - 0.05) ed.seek(0);
          ed.set({ playing: !ed.playing });
          break;
        }
        case 's':
        case 'S':
          e.preventDefault();
          splitAtPlayhead();
          break;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          deleteKey();
          break;
        case 'c':
        case 'C':
          addCaptionAtPlayhead();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          // Nudge the selected caption / line / overlay by 1 px of the export frame (Shift = 10 px).
          const step = e.shiftKey ? 10 : 1;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]!;
          if ((ed.selection?.kind === 'caption' || ed.selection?.kind === 'layer') && nudgeSelected(d[0], d[1])) {
            e.preventDefault();
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            ed.seek(ed.time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30));
          }
          break;
        }
        case 'Escape':
          ed.select(null);
          ed.set({ linesTogether: false });
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (missing) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4">
        <p className="text-muted">This project was not found in this browser.</p>
        <button type="button" className="btn-primary h-10 px-5" onClick={() => nav('/')}>Back to projects</button>
      </div>
    );
  }
  if (!project || project.id !== id) return <div className="h-full flex items-center justify-center text-muted">Loading project…</div>;

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <EphemeralBanner />
      <TopBar />
      {/* Left: library + panels over the tool strip + timeline. Right: a tall video monitor. */}
      <div className="flex-1 min-h-0">
        <Group orientation="horizontal" id="vs-pro-cols" className="h-full" defaultLayout={cols.defaultLayout} onLayoutChanged={cols.onLayoutChanged}>
          <Panel id="work" defaultSize="73%" minSize="560px">
            <div className="h-full flex flex-col min-w-0">
              <div className="flex-1 min-h-[160px]">
                <Group orientation="horizontal" id="vs-pro-top" className="h-full" defaultLayout={top.defaultLayout} onLayoutChanged={top.onLayoutChanged}>
                  <Panel id="library" defaultSize="40%" minSize="280px">
                    <section aria-label="Tools panel" className="h-full overflow-hidden"><LeftPanel /></section>
                  </Panel>
                  <Separator className="resize-handle-v" />
                  <Panel id="dock" defaultSize="60%" minSize="280px">
                    <Dock />
                  </Panel>
                </Group>
              </div>
              <TimelineSplitter height={tlH} onChange={setTlH} />
              <div className="shrink-0 min-h-0 flex" style={{ height: tlH }}>
                <ToolStrip />
                <div className="flex-1 min-w-0"><Timeline /></div>
              </div>
            </div>
          </Panel>
          <Separator className="resize-handle-v" />
          <Panel id="monitor" defaultSize="27%" minSize="240px">
            <section aria-label="Program monitor" className="h-full flex flex-col bg-panel">
              <div className="shrink-0 h-9 flex border-b border-line"><span className="panel-tab on truncate">Program: {project.name}</span></div>
              <div className="flex-1 min-h-0"><Player /></div>
            </section>
          </Panel>
        </Group>
      </div>
      {modal === 'find' && <FindReplaceDialog />}
      {modal === 'keys' && <ShortcutsDialog />}
      {modal === 'export' && <ExportDialog />}
      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

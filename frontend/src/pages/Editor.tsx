// Editor: top bar · tool rail · left panel · player · properties · timeline.

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ExportDialog from '../components/ExportDialog';
import FindReplaceDialog from '../components/FindReplaceDialog';
import Player from '../components/Player';
import PropertiesPanel from '../components/PropertiesPanel';
import ShortcutsDialog from '../components/ShortcutsDialog';
import Timeline from '../components/Timeline';
import LeftPanel from '../components/LeftPanel';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import TopBar from '../components/TopBar';
import { Toasts } from '../components/ui';
import { loadProject, saveProject } from '../lib/db';
import {
  addCaptionAtPlayhead, deleteSelection, nudgeSelected, refreshMediaUntilReady, splitAtPlayhead,
} from '../lib/editorActions';
import { fixOverlaps, overlappingIds, timelineDuration } from '../lib/projectOps';
import { COMPACT_MAX_H, useViewport } from '../lib/useViewport';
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
  const { compact } = useViewport();
  // Compact (short window) and full layouts are remembered separately.
  const rowsId = compact ? 'vs-rows-compact' : 'vs-rows';
  const rows = useDefaultLayout({ id: rowsId, storage: localStorage });
  const cols = useDefaultLayout({ id: 'vs-cols', storage: localStorage });
  const loadedId = useRef<string | null>(null);

  // Load project from IndexedDB.
  useEffect(() => {
    let alive = true;
    if (!id) return;
    loadProject(id).then((loaded) => {
      let p = loaded;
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
        panel: 'captions', captionsTab: tab && ['auto', 'local', 'paste', 'list'].includes(tab) ? tab : p.captions.length ? 'list' : 'auto', previewCaptions: [],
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
          deleteSelection();
          break;
        case 'c':
        case 'C':
          addCaptionAtPlayhead();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          const step = 0.005;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]!;
          if (ed.selection?.kind === 'caption') {
            e.preventDefault();
            nudgeSelected(d[0], d[1]);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            ed.seek(ed.time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30));
          }
          break;
        }
        case 'Escape':
          ed.select(null);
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
      <TopBar />
      {/* 4 resizable areas like CapCut; sizes are remembered in localStorage. */}
      <Group key={rowsId} orientation="vertical" id={rowsId} className="flex-1 min-h-0" defaultLayout={rows.defaultLayout} onLayoutChanged={rows.onLayoutChanged}>
        <Panel id="top" defaultSize={compact ? '66%' : '60%'} minSize="25%">
          <Group orientation="horizontal" id="vs-cols" className="h-full" defaultLayout={cols.defaultLayout} onLayoutChanged={cols.onLayoutChanged}>
            <Panel id="left" defaultSize="28%" minSize="300px">
              <section aria-label="Tools panel" className="h-full overflow-hidden"><LeftPanel /></section>
            </Panel>
            <Separator className="resize-handle-v" />
            <Panel id="player" defaultSize="46%" minSize="20%">
              <Player />
            </Panel>
            <Separator className="resize-handle-v" />
            <Panel id="right" defaultSize="26%" minSize="240px">
              <PropertiesPanel />
            </Panel>
          </Group>
        </Panel>
        <Separator className="resize-handle-h" />
        <Panel id="timeline" defaultSize={compact ? '34%' : '40%'} minSize="18%">
          <Timeline />
        </Panel>
      </Group>
      {modal === 'find' && <FindReplaceDialog />}
      {modal === 'keys' && <ShortcutsDialog />}
      {modal === 'export' && <ExportDialog />}
      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

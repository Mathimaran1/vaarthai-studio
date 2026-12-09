// Editor top bar: logo, project name (click to rename), autosave status, tools, Export.
// Undo/redo live in the timeline toolbar only.
// Compact mode (short windows): 44px tall, Find & replace becomes an icon button.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { hhmm } from '../lib/time';
import { Icons } from './ui';

function ProjectName() {
  const name = useProjectStore((s) => s.project?.name ?? '');
  const update = useProjectStore((s) => s.update);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const v = (draft ?? '').trim();
    if (v && v !== name) update((p) => ({ ...p, name: v }));
    setDraft(null);
  };
  if (draft !== null) {
    return (
      <input aria-label="Project name" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }}
        className="field min-w-0 flex-1 max-w-[520px]" />
    );
  }
  return (
    <button type="button" title={`${name} — click to rename`} onClick={() => setDraft(name)}
      className="min-w-0 max-w-[520px] h-8 px-2 rounded-md text-left text-ink text-[13px] font-medium truncate hover:bg-field">
      {name || 'Untitled project'}
    </button>
  );
}

export default function TopBar() {
  const savedAt = useEditor((s) => s.savedAt);
  const modal = useEditor((s) => s.modal);
  const set = useEditor((s) => s.set);
  const icon = 'btn-icon w-8 h-8 shrink-0';
  const tab = (on: boolean) => `h-10 px-3 text-[13px] border-b-2 rounded-none ${on ? 'border-ink text-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`;

  return (
    <header className="h-10 shrink-0 grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 px-2 bg-bar border-b border-line">
      <nav aria-label="Workspace" className="flex items-center">
        <Link to="/" aria-label="All projects" title="All projects" className={`${icon} no-underline`}>⌂</Link>
        <button type="button" className={tab(false)} onClick={() => set({ panel: 'media', mediaView: 'import' })}>Import</button>
        <button type="button" aria-current={modal !== 'export' ? 'page' : undefined} className={tab(modal !== 'export')}>Edit</button>
        <button type="button" title="Export (Ctrl+E)" className={tab(modal === 'export')} onClick={() => set({ modal: 'export' })}>Export</button>
      </nav>
      <div className="min-w-0 flex items-center justify-center gap-2">
        <ProjectName />
        <span className="flex items-center gap-1 text-muted text-xs whitespace-nowrap shrink-0" aria-live="polite">
          {savedAt ? `Saved · ${hhmm(savedAt)}` : 'Edited'}
        </span>
      </div>
      <div className="flex items-center justify-end gap-1">
        <button type="button" aria-label="Find & replace" title="Find & replace (Ctrl+F)" onClick={() => set({ modal: 'find' })} className={icon}><Icons.Search size={16} /></button>
        <button type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => set({ modal: 'keys' })} className={icon}><Icons.Keyboard size={17} strokeWidth={1.8} /></button>
      </div>
    </header>
  );
}

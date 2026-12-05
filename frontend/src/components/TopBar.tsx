// Editor top bar: logo, project name (click to rename), autosave status, tools, Export.
// Undo/redo live in the timeline toolbar only.
// Compact mode (short windows): 44px tall, Find & replace becomes an icon button.

import { useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { hhmm } from '../lib/time';
import { useViewport } from '../lib/useViewport';
import { Icons, Logo } from './ui';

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
  const set = useEditor((s) => s.set);
  const { compact } = useViewport();
  const icon = 'btn-icon w-8 h-8 shrink-0';

  return (
    <header className={`${compact ? 'h-11' : 'h-14'} shrink-0 flex items-center gap-2 px-3 bg-bar border-b border-line`}>
      <Logo />
      <span className="text-faint">/</span>
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <ProjectName />
        <span className="flex items-center gap-1 text-muted text-xs whitespace-nowrap shrink-0" aria-live="polite">
          <Icons.Check size={13} strokeWidth={2.4} className="text-mint" />
          {savedAt ? `Saved · ${hhmm(savedAt)}` : 'Not saved yet'}
        </span>
      </div>
      {compact ? (
        <button type="button" aria-label="Find & replace" title="Find & replace (Ctrl+F)" onClick={() => set({ modal: 'find' })} className={icon}><Icons.Search size={16} /></button>
      ) : (
        <button type="button" title="Find & replace (Ctrl+F)" onClick={() => set({ modal: 'find' })} className="btn-secondary h-8 px-3 text-[13px] shrink-0"><Icons.Search size={15} />Find &amp; replace</button>
      )}
      <button type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => set({ modal: 'keys' })} className={icon}><Icons.Keyboard size={17} strokeWidth={1.8} /></button>
      <button type="button" onClick={() => set({ modal: 'export' })} title="Export (Ctrl+E)" className="btn-primary h-8 px-4 ml-1 text-[13px] shrink-0">
        <Icons.Download strokeWidth={2.2} size={15} />Export
      </button>
    </header>
  );
}

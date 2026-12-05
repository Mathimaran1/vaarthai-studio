// Editor top bar: logo, project name, autosave status, tools, undo/redo, Export.
// Compact mode (short windows): 44px tall, Find & replace becomes an icon button.

import { useEditor } from '../store/editorStore';
import { redo, undo, useHistory, useProjectStore } from '../store/projectStore';
import { hhmm } from '../lib/time';
import { useViewport } from '../lib/useViewport';
import { Icons, Logo } from './ui';

export default function TopBar() {
  const name = useProjectStore((s) => s.project?.name ?? '');
  const update = useProjectStore((s) => s.update);
  const savedAt = useEditor((s) => s.savedAt);
  const set = useEditor((s) => s.set);
  const { canUndo, canRedo } = useHistory();
  const { compact } = useViewport();
  const icon = 'btn-icon w-8 h-8';

  return (
    <header className={`${compact ? 'h-11' : 'h-14'} shrink-0 flex items-center gap-2 px-3 bg-bar border-b border-line`}>
      <Logo />
      <span className="text-faint">/</span>
      <label className="sr-only" htmlFor="project-name">Project name</label>
      <input id="project-name" value={name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
        className="bg-transparent text-ink text-[13px] hover:bg-field focus:bg-field rounded-md px-2 h-8 min-w-0 w-52" />
      <span className="flex items-center gap-1 text-muted text-xs whitespace-nowrap" aria-live="polite">
        <Icons.Check size={13} strokeWidth={2.4} className="text-mint" />
        {savedAt ? `Saved · ${hhmm(savedAt)}` : 'Not saved yet'}
      </span>
      <div className="flex-1" />
      {compact ? (
        <button type="button" aria-label="Find & replace" title="Find & replace (Ctrl+F)" onClick={() => set({ modal: 'find' })} className={icon}><Icons.Search size={16} /></button>
      ) : (
        <button type="button" title="Ctrl+F" onClick={() => set({ modal: 'find' })} className="btn-secondary h-8 px-3 text-[13px]"><Icons.Search size={15} />Find &amp; replace</button>
      )}
      <button type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => set({ modal: 'keys' })} className={icon}><Icons.Keyboard size={17} strokeWidth={1.8} /></button>
      <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo} className={icon}><Icons.Undo /></button>
      <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo} className={icon}><Icons.Redo /></button>
      <button type="button" onClick={() => set({ modal: 'export' })} title="Export (Ctrl+E)" className="btn-primary h-8 px-4 ml-1 text-[13px]">
        <Icons.Download strokeWidth={2.2} size={15} />Export
      </button>
    </header>
  );
}

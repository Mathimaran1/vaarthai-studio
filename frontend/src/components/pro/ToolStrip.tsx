// Narrow tool column beside the timeline.

import { ADD_CAPTION_BLOCKED, addCaptionAtPlayhead, deleteSelection, splitAtPlayhead } from '../../lib/editorActions';
import { canAddCaptionAt } from '../../lib/projectOps';
import { useProjectStore } from '../../store/projectStore';
import { useEditor } from '../../store/editorStore';
import { Icons } from '../ui';

export default function ToolStrip() {
  const selection = useEditor((s) => s.selection);
  const time = useEditor((s) => s.time);
  const canAddCap = useProjectStore((s) => (s.project ? canAddCaptionAt(s.project, time) : false));
  const set = useEditor((s) => s.set);
  const b = 'btn-icon w-8 h-8 shrink-0';
  return (
    <div role="toolbar" aria-orientation="vertical" aria-label="Tools" className="w-11 shrink-0 flex flex-col items-center gap-1 py-2 bg-panel border-r border-line overflow-y-auto no-scrollbar">
      <button type="button" aria-label="Select tool" title="Select" aria-pressed="true" className={`${b} !bg-mint !text-bg`} onClick={() => set({ cropMode: null, pickKey: null })}><Icons.Pointer size={16} /></button>
      <button type="button" aria-label="Split (S)" title="Split at playhead (S)" className={b} onClick={splitAtPlayhead}><Icons.Split size={16} /></button>
      <span title={canAddCap ? 'Add caption at playhead (C)' : ADD_CAPTION_BLOCKED} className="inline-flex">
        <button type="button" aria-label="Add caption at playhead" disabled={!canAddCap} className={b} onClick={() => addCaptionAtPlayhead()}><Icons.Text size={16} /></button>
      </span>
      <button type="button" aria-label="Delete selected" title="Delete (Del)" className={b} disabled={!selection} onClick={deleteSelection}><Icons.Trash size={16} /></button>
    </div>
  );
}

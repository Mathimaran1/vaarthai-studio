// What the Colour and Sound tabs work on: the selection, else the main clip under the playhead.

import { targetOf, type FxTarget } from '../../lib/itemFx';
import { clipAt } from '../../lib/projectOps';
import { useEditor } from '../../store/editorStore';
import { useProjectStore } from '../../store/projectStore';

export function useTarget(): FxTarget | null {
  const project = useProjectStore((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const clipId = useEditor((s) => clipAt(project.videoTrack, s.time)?.id);
  return targetOf(selection, project) ?? (clipId ? { kind: 'clip', id: clipId } : null);
}

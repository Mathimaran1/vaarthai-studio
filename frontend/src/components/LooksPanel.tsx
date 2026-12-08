// Effects > Looks: one-click styles for the whole video (caption look + colour grade).
import { clearGrade, applyPack, PACKS } from '../lib/packs';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { PanelGroup } from './ui';

export default function LooksPanel() {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const captions = useProjectStore((s) => s.project?.captions.length ?? 0);
  const clips = useProjectStore((s) => s.project?.videoTrack.length ?? 0);
  return (
    <div className="p-3 flex flex-col gap-4">
      <PanelGroup title="Looks" hint="One click styles the whole video: every caption gets the font and colours, every clip gets the colour grade. One undo step. Fine-tune anything afterwards.">
        <div className="grid grid-cols-2 gap-2">
          {PACKS.map((k) => (
            <button key={k.id} type="button" aria-label={`Apply the ${k.name} look`} title={k.hint} disabled={!clips}
              onClick={() => {
                update((p) => applyPack(p, k));
                toast({ kind: 'success', text: `“${k.name}” applied${captions ? ` to ${captions} caption${captions === 1 ? '' : 's'}` : ''} and the colour grade`, action: { label: 'Undo', run: () => useProjectStore.temporal.getState().undo() } });
              }}
              className="flex flex-col gap-1.5 p-2 rounded-lg border border-line bg-raised hover:bg-hover text-left disabled:opacity-40">
              <span aria-hidden="true" className="h-10 rounded-md flex items-center justify-center text-sm font-bold" style={{ background: k.swatch[1], color: k.swatch[0] }}>Aa</span>
              <span className="text-xs font-semibold truncate">{k.name}</span>
              <span className="text-[11px] text-muted leading-snug line-clamp-2">{k.hint}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn-soft h-8 text-xs" disabled={!clips} onClick={() => update((p) => clearGrade(p))} title="Takes the colour grade off every clip. Caption looks stay.">Remove colour grade</button>
      </PanelGroup>
    </div>
  );
}

// Find & replace across all captions. "Replace all" is one undo step.

import { useMemo, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import { countMatches, replaceAll, replaceNext } from '../lib/projectOps';
import { Check, Dialog } from './ui';

export default function FindReplaceDialog() {
  const captions = useProjectStore((s) => s.project?.captions ?? []);
  const update = useProjectStore((s) => s.update);
  const set = useEditor((s) => s.set);
  const select = useEditor((s) => s.select);
  const seek = useEditor((s) => s.seek);
  const toast = useEditor((s) => s.toast);
  const addWord = useSettings((s) => s.addWord);
  const [find, setFind] = useState('');
  const [rep, setRep] = useState('');
  const [whole, setWhole] = useState(true);
  const [addToList, setAddToList] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const stats = useMemo(() => countMatches(captions, find, whole), [captions, find, whole]);

  const remember = () => {
    if (addToList && find.trim() && rep.trim()) addWord({ hears: find.trim(), write: rep.trim() });
  };

  const next = () => {
    const r = replaceNext(captions, find, rep, whole, lastId);
    if (!r.id) return;
    update((p) => ({ ...p, captions: r.captions }));
    const c = r.captions.find((x) => x.id === r.id)!;
    select({ kind: 'caption', id: c.id });
    seek(c.start);
    setLastId(r.id);
    remember();
  };

  const all = () => {
    const n = stats.matches;
    update((p) => ({ ...p, captions: replaceAll(p.captions, find, rep, whole) }));
    remember();
    toast({ kind: 'success', text: `Replaced ${n} match${n === 1 ? '' : 'es'}${addToList && rep.trim() ? ' and added to your word list' : ''}` });
    set({ modal: null });
  };

  const field = 'h-10 rounded-lg bg-[#26262c] text-ink border border-line3 px-2.5';
  return (
    <Dialog title="Find & replace" onClose={() => set({ modal: null })}>
      <label className="label">Find
        <input value={find} onChange={(e) => { setFind(e.target.value); setLastId(null); }} className={field} />
      </label>
      <label className="label">Replace with
        <input value={rep} onChange={(e) => setRep(e.target.value)} className={field} />
      </label>
      <Check checked={whole} onChange={setWhole}>Whole word only</Check>
      <Check checked={addToList} onChange={setAddToList}>Also add to my word list</Check>
      <span className="text-muted" aria-live="polite">{find ? `${stats.matches} match${stats.matches === 1 ? '' : 'es'} in ${stats.captions} caption${stats.captions === 1 ? '' : 's'}` : 'Type a word to find'}</span>
      <div className="flex gap-2 justify-end">
        <button type="button" disabled={!stats.matches} onClick={next} className="btn-outline h-10 px-4 font-normal">Replace next</button>
        <button type="button" disabled={!stats.matches} onClick={all} className="btn-primary h-10 px-4">Replace all</button>
      </div>
    </Dialog>
  );
}

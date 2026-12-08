// "Beat sync" for a music clip: find the beats, mark them on the ruler, make the picture pulse on them.
import { useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { beatPunch, clearBeats, findBeats, setBeatMarkers, timelineBeats } from '../lib/beatOps';
import SliderField from './SliderField';

const EVERY = [1, 2, 4];

export default function BeatSync({ id }: { id: string }) {
  const update = useProjectStore((s) => s.update);
  const clip = useProjectStore((s) => s.project?.musicTrack.find((c) => c.id === id));
  const media = useProjectStore((s) => s.project?.media.find((m) => m.id === clip?.mediaId));
  const marked = useProjectStore((s) => (s.project?.markers ?? []).filter((m) => m.kind === 'beat').length);
  const toast = useEditor((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const [bpm, setBpm] = useState<number | null>(null);
  const [every, setEvery] = useState(2);
  const [strength, setStrength] = useState(0.1);
  if (!clip || !media) return null;

  const find = async () => {
    setBusy(true);
    try {
      const r = await findBeats(media);
      if (!r) { toast({ kind: 'info', text: 'No clear beat found in this music. Try a track with drums.' }); return; }
      const times = timelineBeats(clip, r.beats);
      update((p) => setBeatMarkers(p, times));
      setBpm(r.bpm);
      toast({ kind: 'success', text: `${Math.round(r.bpm)} BPM · ${times.length} beats marked on the ruler` });
    } catch {
      toast({ kind: 'error', text: 'Could not read the audio of this music clip.' });
    } finally { setBusy(false); }
  };

  return (
    <div role="group" aria-label="Beat sync" className="flex flex-col gap-2">
      <button type="button" className="btn-primary h-8 text-xs" disabled={busy} onClick={find}
        title="Finds the beat of this music (on your computer) and marks it on the ruler. The timeline snaps to the marks.">
        {busy ? 'Listening…' : marked ? 'Find beats again' : 'Find beats'}
      </button>
      {marked > 0 && (
        <>
          <p className="m-0 text-xs text-muted" aria-live="polite">{bpm ? `${Math.round(bpm)} BPM · ` : ''}{marked} beats marked</p>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Pulse on every">
            <span className="text-xs text-muted mr-1">Pulse on every</span>
            {EVERY.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={every === n} onClick={() => setEvery(n)}
                className={`h-7 min-w-8 px-2 rounded-md text-xs ${every === n ? 'bg-sel text-mint font-semibold' : 'bg-field hover:bg-hover text-muted'}`}>{n === 1 ? 'beat' : `${n} beats`}</button>
            ))}
          </div>
          <SliderField label="Pulse strength" min={0.03} max={0.3} step={0.01} unit="%" scale={100} value={strength} onChange={setStrength} />
          <div className="flex gap-2">
            <button type="button" className="btn-soft h-8 flex-1 text-xs" onClick={() => { update((p) => beatPunch(p, every, strength)); toast({ kind: 'success', text: 'The picture now zooms on the beat' }); }}
              title="The video zooms in a little on the beat and eases back. One undo step.">Zoom on the beat</button>
            <button type="button" className="btn-soft h-8 text-xs" onClick={() => update((p) => clearBeats(p))} title="Removes the marks and the zoom pulses">Clear</button>
          </div>
        </>
      )}
    </div>
  );
}

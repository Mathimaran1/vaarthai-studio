// Sound-effect layers in the preview: one <audio> per SFX item, synced to the clock.

import { useEffect, useMemo, useRef } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';

/** Stable empty list so store selectors don't return a new array each call. */
const NONE: never[] = [];

export default function SfxPlayers() {
  const allLayers = useProjectStore((s) => s.project?.layers ?? NONE);
  const items = useMemo(() => allLayers.filter((l) => l.kind === 'sfx'), [allLayers]);
  const tracks = useProjectStore((s) => s.project?.layerTracks ?? NONE);
  const playing = useEditor((s) => s.playing);
  const time = useEditor((s) => s.time);
  const refs = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    for (const l of items) {
      if (l.kind !== 'sfx') continue;
      const a = refs.current.get(l.id);
      if (!a) continue;
      const muted = !!tracks.find((t) => t.id === l.trackId)?.muted;
      const local = time - l.start;
      const inRange = local >= 0 && time < l.end;
      a.volume = Math.max(0, Math.min(1, l.volume));
      a.muted = muted;
      if (!inRange || !playing) {
        if (!a.paused) a.pause();
        if (!inRange) a.currentTime = 0;
        continue;
      }
      if (Math.abs(a.currentTime - local) > 0.25) a.currentTime = local;
      if (a.paused) void a.play().catch(() => undefined);
    }
  }, [items, tracks, time, playing]);

  return (
    <>
      {items.map((l) => l.kind === 'sfx' && (
        <audio key={l.id} src={`/assets-sfx/${l.sfx}.mp3`} preload="auto" ref={(el) => { if (el) refs.current.set(l.id, el); else refs.current.delete(l.id); }} />
      ))}
    </>
  );
}

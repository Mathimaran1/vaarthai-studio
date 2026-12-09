// Sound tab: voice enhance and loudness (applied when you export), clip level and mute.

import { clipDur } from '../../lib/projectOps';
import { useEditor } from '../../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../../store/projectStore';
import { useSettings } from '../../store/settingsStore';
import type { ReactNode } from 'react';
import Scrub from './Scrub';
import { Help } from '../ui';

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative w-8 h-4 shrink-0 rounded-full ${on ? 'bg-mint' : 'bg-line3'}`}>
      <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-bg transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

function Block({ title, help, action, children }: { title: string; help?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-line pt-2 flex flex-col gap-2">
      <div className="flex items-center gap-2 min-h-6"><h3 className="m-0 flex-1 text-[12px]">{title}</h3>{help && <Help text={help} />}{action}</div>
      {children}
    </section>
  );
}

function Level({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_56px] items-center gap-2">
      <input type="range" aria-label={label} min={0} max={150} step={1} value={value * 100} onPointerDown={beginGesture} onPointerUp={endGesture}
        onChange={(e) => onChange(Number(e.target.value) / 100)} className="grade-range plain w-full" />
      <Scrub label={`${label} value`} unit="%" min={0} max={150} value={value * 100} onChange={(v) => onChange(v / 100)} />
    </div>
  );
}

export default function SoundPanel() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const selection = useEditor((s) => s.selection);
  const time = useEditor((s) => s.time);
  const audio = useSettings((s) => s.exportAudio);
  const setAudio = useSettings((s) => s.setExportAudio);

  const music = selection?.kind === 'music' ? project.musicTrack.find((c) => c.id === selection.id) : undefined;
  const clip = music ? undefined : (selection?.kind === 'video' ? project.videoTrack.find((c) => c.id === selection.id) : undefined)
    ?? project.videoTrack.find((c) => time >= c.trackStart && time < c.trackStart + clipDur(c)) ?? project.videoTrack[0];
  const item = music ?? clip;
  const name = project.media.find((m) => m.id === item?.mediaId)?.name;
  const setClip = (patch: { volume?: number; fadeIn?: number; fadeOut?: number; duck?: boolean }) => update((p) => (music
    ? { ...p, musicTrack: p.musicTrack.map((c) => (c.id === music.id ? { ...c, ...patch } : c)) }
    : { ...p, videoTrack: p.videoTrack.map((c) => (c.id === clip?.id ? { ...c, ...patch } : c)) }));
  const trackKey = music ? 'music' : 'video';
  const muted = !!project.tracks?.[trackKey]?.muted;

  return (
    <div className="p-3 flex flex-col gap-3">
      <div>
        <div className="text-[13px] font-semibold truncate" title={name}>{name ?? 'No clip'}</div>
        <div className="text-[12px] text-muted">{music ? 'Music' : 'Dialogue'}</div>
      </div>
      {!music && (
        <>
          <Block title="Enhance speech" help="Cleans up the voice and reduces noise. You hear it in the exported video, not in the preview." action={<Toggle label="Enhance speech" on={audio.cleanup} onChange={(v) => setAudio({ cleanup: v })} />}>
            {audio.cleanup && (
              <div role="radiogroup" aria-label="Noise removal strength" className="flex gap-1">
                {([['Light', false], ['Strong', true]] as const).map(([label, strong]) => (
                  <button key={label} type="button" role="radio" aria-checked={!!audio.strong === strong} onClick={() => setAudio({ strong })}
                    className={`h-7 px-3 rounded-md text-xs ${!!audio.strong === strong ? 'bg-sel text-mint' : 'bg-field hover:bg-hover'}`}>{label}</button>
                ))}
              </div>
            )}
            <p className="m-0 text-[11px] text-faint">Removes hiss and room noise. Heard in the exported video, not in the preview.</p>
          </Block>
          <Block title="Loudness" help="Makes the whole video the same loudness. Applied when you export." action={<Toggle label="Normalise loudness" on={audio.normalize} onChange={(v) => setAudio({ normalize: v })} />}>
            <p className="m-0 text-[11px] text-faint">Evens the level to −14 LUFS for Instagram and YouTube, at export.</p>
          </Block>
        </>
      )}
      {item && (
        <Block title={music ? 'Music volume' : 'Clip volume'}>
          <Level label="Clip volume" value={item.volume ?? 1} onChange={(v) => setClip({ volume: v })} />
          {!music && <p className="m-0 text-[11px] text-faint">The preview cannot play above 100 %; the export can.</p>}
        </Block>
      )}
      {music && (
        <Block title="Fades" help="Fade the sound in at the start and out at the end.">
          {([['fadeIn', 'Fade in'], ['fadeOut', 'Fade out']] as const).map(([k, label]) => (
            <div key={k} className="flex items-center gap-2"><span className="prop-label w-[84px]">{label}</span>
              <Scrub label={label} unit="s" digits={1} step={0.1} min={0} max={Math.min(5, clipDur(music))} value={music[k] ?? 0} onChange={(v) => setClip({ [k]: Math.round(v * 10) / 10 })} /></div>
          ))}
          <label className="flex items-center gap-2"><Toggle label="Duck under voice" on={!!music.duck} onChange={(v) => setClip({ duck: v })} />Duck under voice</label>
        </Block>
      )}
      <Block title={`Mute ${music ? 'music' : 'main'} track`}
        action={<Toggle label="Mute track" on={muted} onChange={(v) => update((p) => ({ ...p, tracks: { ...p.tracks, [trackKey]: { ...p.tracks?.[trackKey], muted: v } } }))} />} />
    </div>
  );
}

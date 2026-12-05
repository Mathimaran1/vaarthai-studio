// Media panel: import, search, tabs (All/Videos/Photos/Music), thumbnail
// grid with "+" (add at playhead), music list with preview, drag to timeline.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import { importFiles } from '../lib/editorActions';
import { addMusicAt, insertMediaAt } from '../lib/projectOps';
import { formatShort } from '../lib/time';
import type { MediaItem } from '../types';
import { createPortal } from 'react-dom';
import { startMediaDrag, useMediaDrag, justDragged } from '../lib/mediaDrag';
import { addOverlayMedia } from '../lib/layerOps';
import { Icons } from './ui';

type Tab = 'All' | 'Videos' | 'Photos' | 'Music';
const TINTS = ['#2a3b4a', '#2a4036', '#3a2a40', '#40382a', '#2a2f45', '#402a2f'];

/** Overlay at the playhead on a NEW track above Main (5 s for images, full length for video), selected for editing. */
function addOverlay(m: MediaItem) {
  if (justDragged || m.kind === 'audio') return;
  const ed = useEditor.getState();
  let id = '';
  useProjectStore.getState().update((q) => { const r = addOverlayMedia(q, m, ed.time); id = r.layerId; return r.project; });
  ed.select({ kind: 'layer', id });
}

/** Floating ghost that follows the pointer while dragging a media item. */
function DragGhost() {
  const { item, x, y } = useMediaDrag();
  if (!item) return null;
  return createPortal(
    <div className="fixed z-[1000] pointer-events-none w-16 h-16 rounded-lg overflow-hidden ring-2 ring-mint shadow-xl opacity-90 bg-raised" style={{ left: x + 8, top: y + 8 }}>
      {item.thumbUrl && <img src={item.thumbUrl} alt="" className="w-full h-full object-cover" />}
    </div>, document.body);
}

export default function MediaPanel() {
  const media = useProjectStore((s) => s.project?.media ?? []);
  const musicTrack = useProjectStore((s) => s.project?.musicTrack ?? []);
  const update = useProjectStore((s) => s.update);
  const previewQuality = useSettings((s) => s.previewQuality);
  const view = useEditor((s) => s.mediaView);
  const tab: Tab = ({ import: 'All', videos: 'Videos', photos: 'Photos', music: 'Music', broll: 'All' } as const)[view];
  const [q, setQ] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  const filtered = useMemo(() => media.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())), [media, q]);
  const visual = filtered.filter((m) => (tab === 'All' && m.kind !== 'audio') || (tab === 'Videos' && m.kind === 'video') || (tab === 'Photos' && m.kind === 'image'));
  const music = filtered.filter((m) => m.kind === 'audio' && (tab === 'All' || tab === 'Music'));

  const addAtPlayhead = (m: MediaItem) => {
    const t = useEditor.getState().time;
    update((p) => (m.kind === 'audio' ? addMusicAt(p, m, t) : insertMediaAt(p, m, t)));
  };

  const togglePreview = (m: MediaItem) => {
    if (playingId === m.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const a = new Audio(m.url);
    a.onended = () => setPlayingId(null);
    void a.play();
    audioRef.current = a;
    setPlayingId(m.id);
  };

  return (
    <div className="p-3 flex flex-col gap-2 min-h-full text-[13px]">
      <DragGhost />
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold flex-1">{tab === 'All' ? 'Import' : tab}</h2>
        <button type="button" onClick={() => fileRef.current?.click()} className="btn-primary h-8 px-3 text-xs"><Icons.Plus size={13} strokeWidth={2.6} />Import</button>
        <input ref={fileRef} type="file" multiple accept="video/*,image/*,audio/*,.mp4,.mov,.mkv,.webm,.gif,.webp,.png,.jpg,.jpeg" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; void importFiles(f, 'library', previewQuality); }} />
      </div>
      <input aria-label="Search media" placeholder="Search media…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 rounded-md bg-field px-2 w-full" />
      {tab !== 'Music' && (
        visual.length ? (
          <div className="grid grid-cols-3 gap-2">
            {visual.map((m, i) => (
              <div key={m.id} className="group flex flex-col gap-1 touch-none" onPointerDown={(e) => startMediaDrag(e, m)}>
                <div className="relative aspect-square rounded-lg overflow-hidden cursor-grab" style={{ background: TINTS[i % 6] }} onDoubleClick={() => addOverlay(m)}>
                  {m.thumbUrl && <img src={m.thumbUrl} alt="" className="w-full h-full object-cover" draggable={false} />}
                  <span className="absolute left-1 bottom-1 bg-black/70 px-1.5 py-px rounded-[3px] text-[10px] text-white">{m.kind === 'image' ? 'Photo' : formatShort(m.duration)}</span>
                  <button type="button" aria-label={`Add ${m.name} as overlay at the playhead`} title="Add as overlay (new track above Main) at playhead" onClick={() => addOverlay(m)}
                    className="absolute right-1 top-1 w-8 h-8 rounded-md bg-mint text-bg font-extrabold text-[15px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">+</button>
                  <button type="button" aria-label={`Add ${m.name} to the main video at the playhead`} title="Add to main video at playhead" onClick={() => addAtPlayhead(m)}
                    className="absolute right-1 top-10 w-8 h-8 rounded-md bg-black/75 text-white flex items-center justify-center hover:bg-black opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"><Icons.Film size={14} /></button>
                </div>
                <span className="text-[11px] text-muted truncate" title={m.name}>{m.name}</span>
              </div>
            ))}
          </div>
        ) : tab !== 'All' || !music.length ? (
          <p className="m-0 text-muted">{media.length ? 'Nothing here yet.' : 'Import videos, photos or music to use them in this project.'}</p>
        ) : null
      )}

      {(tab === 'All' || tab === 'Music') && (
        <div className="flex flex-col gap-1.5">
          {(music.length > 0 || tab === 'Music') && <span className="text-faint text-xs mt-1">Music and sounds</span>}
          {music.map((m) => {
            const inUse = musicTrack.some((c) => c.mediaId === m.id);
            return (
              <div key={m.id} onPointerDown={(e) => startMediaDrag(e, m)}
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-raised cursor-grab">
                <button type="button" aria-label={playingId === m.id ? `Stop ${m.name}` : `Preview ${m.name}`} onClick={() => togglePreview(m)}
                  className="w-[30px] h-[30px] rounded-full bg-mclip text-[#e4dcfb] flex items-center justify-center shrink-0">
                  {playingId === m.id ? <Icons.Pause size={12} /> : <Icons.Play size={12} />}
                </button>
                <div className="flex-1 flex flex-col gap-0.5 min-w-0">
                  <span className="truncate">{m.name}</span>
                  <span className="text-faint text-[11px]">{formatShort(m.duration)}{inUse ? ' · in use' : ''}</span>
                </div>
                <button type="button" aria-label={`Add ${m.name} at playhead`} onClick={() => addAtPlayhead(m)}
                  className="w-[30px] h-[30px] rounded-md text-mint text-base font-bold shrink-0">+</button>
              </div>
            );
          })}
          {tab === 'Music' && !music.length && <p className="m-0 text-muted">Import MP3, WAV or M4A files to add background music.</p>}
        </div>
      )}

      <div className="mt-auto border border-dashed border-line3 rounded-lg p-2.5 text-muted text-xs text-center leading-snug">
        Drag any item onto the timeline. <b className="text-ink">+</b> (or double-click) adds it as an overlay on a new track; <Icons.Film size={11} className="inline -mt-0.5" /> adds it to the main video.
      </div>
    </div>
  );
}

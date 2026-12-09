// Transform and Crop rows of a main-track clip (Premiere-style). Edits the framing under the playhead.

import { frameOverflow, frameShift, normFrame, withFrameShift, type ClipFrame } from '../../../../shared/compositor.ts';
import { editFrameAt } from '../../lib/frameRanges';
import { setClipFrame } from '../../lib/projectOps';
import { fillScale } from '../../lib/reframe';
import { frameOf } from '../../lib/stackOps';
import { useEditor } from '../../store/editorStore';
import { useProjectStore } from '../../store/projectStore';
import type { Clip } from '../../types';
import { Section } from '../ui';
import Scrub from './Scrub';

const row = 'grid grid-cols-[88px_1fr_1fr] items-center gap-2 min-h-7';

export default function ClipTransform({ clip }: { clip: Clip }) {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const time = useEditor((s) => s.time);
  const media = project.media.find((m) => m.id === clip.mediaId);
  const { W, H } = frameOf(project.ratio);
  const iw = media?.width || W;
  const ih = media?.height || H;
  const range = clip.frames?.find((r) => time >= r.start && time < r.end);
  const f = normFrame(range?.frame ?? clip.frame);
  const ov = frameOverflow(iw, ih, W, H, f);
  const edit = (fn: (f: ClipFrame) => ClipFrame) => update((p) => editFrameAt(p, clip.id, time, (old) => fn(normFrame(old))));
  const move = (axis: 'x' | 'y', px: number) => edit((o) => withFrameShift(o, axis, px / (axis === 'x' ? W : H) - 0.5, frameOverflow(iw, ih, W, H, o)));
  const pos = (axis: 'x' | 'y') => (0.5 + frameShift(f, axis, ov)) * (axis === 'x' ? W : H);
  const reset = (keys: (keyof ClipFrame)[], base: Partial<ClipFrame>) => edit((o) => {
    const next: ClipFrame = { ...o, ...base };
    for (const k of keys) delete next[k];
    return next;
  });
  const resetBtn = (label: string, run: () => void) => (
    <button type="button" aria-label={label} title={label} onClick={run} className="btn-icon w-6 h-6 text-muted">↺</button>
  );
  const crop: [keyof ClipFrame, string][] = [['cropL', 'Left'], ['cropT', 'Top'], ['cropR', 'Right'], ['cropB', 'Bottom']];
  return (
    <>
      <Section id="clip.transform.v2" title="Transform" defaultOpen help="Fill covers the whole frame, Fit shows the whole picture. Drag a blue number, or click it and type, to move, scale, rotate or fade the clip."
        actions={resetBtn('Reset transform', () => reset(['rotation', 'opacity'], { scale: 1, panX: 0, panY: 0, x: 0, y: 0 }))}>
        <div className="flex gap-2">
          <button type="button" className="btn-soft h-7 px-3 text-xs" onClick={() => edit((o) => ({ ...o, scale: Math.round(fillScale(iw, ih, project.ratio) * 1000) / 1000, panX: 0, panY: 0, x: 0, y: 0 }))}>Fill</button>
          <button type="button" className="btn-soft h-7 px-3 text-xs" onClick={() => update((p) => setClipFrame(p, [clip.id], null))}>Fit</button>
        </div>
        <div className={row}><span className="prop-label">Position</span>
          <Scrub label="Position X" unit="X" min={0} max={W} step={2} value={pos('x')} onChange={(v) => move('x', v)} />
          <Scrub label="Position Y" unit="Y" min={0} max={H} step={2} value={pos('y')} onChange={(v) => move('y', v)} />
        </div>
        <div className={row}><span className="prop-label">Scale</span>
          <Scrub label="Scale" unit="%" min={100} max={400} value={f.scale * 100} onChange={(v) => edit((o) => ({ ...o, scale: v / 100 }))} /></div>
        <div className={row}><span className="prop-label">Rotation</span>
          <Scrub label="Rotation" unit="°" min={-180} max={180} value={f.rotation ?? 0} onChange={(v) => edit((o) => ({ ...o, rotation: v }))} /></div>
        <div className={row}><span className="prop-label">Opacity</span>
          <Scrub label="Opacity" unit="%" min={0} max={100} value={(f.opacity ?? 1) * 100} onChange={(v) => edit((o) => ({ ...o, opacity: v / 100 }))} /></div>
      </Section>
      <Section id="clip.crop.v2" title="Crop" defaultOpen help="Hides the edges of the picture. Each number is the percent cut from that side." actions={resetBtn('Reset crop', () => reset(['cropL', 'cropT', 'cropR', 'cropB'], {}))}>
        {crop.map(([k, label]) => (
          <div key={k} className={row}><span className="prop-label">{label}</span>
            <Scrub label={`Crop ${label.toLowerCase()}`} unit="%" digits={1} step={0.5} min={0} max={90} value={((f[k] as number | undefined) ?? 0) * 100}
              onChange={(v) => edit((o) => ({ ...o, [k]: v / 100 }))} /></div>
        ))}
      </Section>
    </>
  );
}

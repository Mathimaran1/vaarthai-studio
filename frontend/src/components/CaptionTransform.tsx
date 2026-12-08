// "Position & size" for a whole caption / stack: X, Y (export-frame px, centre), Scale %, Rotation, Opacity,
// centre buttons and Top / Middle / Bottom safe-zone presets. Each scrub / typed value / click = one undo step.

import { useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { captionPos, frameOf, safeY, setCaptionPos, setLinesProp } from '../lib/stackOps';
import { isStacked, patchStackedLines, stackedSize } from '../lib/stackStyle';
import type { Caption } from '../types';
import NumberField from './NumberField';
import { FieldRow } from './ui';

/** Size the Scale % is measured against (the caption's size when it was selected). */
const sizeOf = (c: Caption) => (isStacked(c) ? stackedSize(c) : c.style.premium ? c.style.premium.sizePctOfWidth : c.style.size);

function resize(c: Caption, size: number): Caption {
  if (isStacked(c)) return patchStackedLines(c, { size });
  if (c.style.premium) return { ...c, style: { ...c.style, premium: { ...c.style.premium, sizePctOfWidth: +Math.min(20, Math.max(3, size)).toFixed(2) } } };
  return { ...c, style: { ...c.style, size: Math.round(Math.min(300, Math.max(16, size))) } };
}

export default function CaptionTransform({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const { W, H } = frameOf(ratio);
  const base = useRef<{ id: string; size: number }>({ id: cap.id, size: sizeOf(cap) });
  if (base.current.id !== cap.id) base.current = { id: cap.id, size: sizeOf(cap) };
  const pos = captionPos(cap);
  const stacked = isStacked(cap);
  const set = (fn: (c: Caption) => Caption) => updateCaption(cap.id, fn);
  const scalePct = (sizeOf(cap) / Math.max(0.001, base.current.size)) * 100;
  const rotation = stacked ? cap.lines![0].rotation ?? 0 : cap.style.premium?.rotateDeg ?? 0;
  const btn = 'h-7 px-2 rounded-md bg-field hover:bg-hover text-[11px]';

  return (
    <div role="group" aria-label="Position and size" className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
        <NumberField label="X" unit="px" value={pos.x} scale={W} min={0} max={W} onChange={(x) => set((c) => setCaptionPos(c, x, captionPos(c).y))} />
        <NumberField label="Y" unit="px" value={pos.y} scale={H} min={0} max={H} onChange={(y) => set((c) => setCaptionPos(c, captionPos(c).x, y))} />
        <NumberField label="Scale" unit="%" value={scalePct} min={10} max={500} onChange={(v) => set((c) => resize(c, (v / 100) * base.current.size))} />
        {(stacked || cap.style.premium) && (
          <NumberField label="Rotation" unit="°" value={rotation} min={-180} max={180}
            onChange={(v) => set((c) => (isStacked(c) ? setLinesProp(c, { rotation: v }) : { ...c, style: { ...c.style, premium: { ...c.style.premium!, rotateDeg: v || undefined } } }))} />
        )}
        {stacked && (
          <NumberField label="Opacity" unit="%" value={cap.lines![0].opacity ?? 1} scale={100} min={0} max={100} onChange={(v) => set((c) => setLinesProp(c, { opacity: v }))} />
        )}
      </div>
      <FieldRow label="Centre">
        <button type="button" className={`${btn} flex-1`} aria-label="Centre horizontally" title="Centre horizontally" onClick={() => set((c) => setCaptionPos(c, 0.5, captionPos(c).y))}>Horizontally</button>
        <button type="button" className={`${btn} flex-1`} aria-label="Centre vertically" title="Centre vertically" onClick={() => set((c) => setCaptionPos(c, captionPos(c).x, 0.5))}>Vertically</button>
      </FieldRow>
      <FieldRow label="Safe zone">
        <div className="flex gap-1 flex-1" role="group" aria-label="Place in the safe zone">
          {(['top', 'middle', 'bottom'] as const).map((w) => (
            <button key={w} type="button" className={`${btn} flex-1 capitalize`} title={`Put the caption at the ${w} of the safe zone`}
              onClick={() => set((c) => setCaptionPos(c, captionPos(c).x, safeY(ratio, w)))}>{w}</button>
          ))}
        </div>
      </FieldRow>
    </div>
  );
}

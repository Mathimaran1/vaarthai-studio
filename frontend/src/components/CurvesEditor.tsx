// Tone curves: drag the five points up or down. Saved to the project when the pointer is released (one undo step).
import { useState } from 'react';
import { curveAt, CURVE_X, type Curves } from '../../../shared/grade.ts';

const CHANNELS = [['m', 'All', '#e8e8ea'], ['r', 'Red', '#ff6b6b'], ['g', 'Green', '#5bd68a'], ['b', 'Blue', '#6ba8ff']] as const;

export default function CurvesEditor({ curves, onChange }: { curves: Curves; onChange: (c: Curves) => void }) {
  const [ch, setCh] = useState<keyof Curves>('m');
  const [drag, setDrag] = useState<{ i: number; ys: number[] } | null>(null);
  const ys = drag?.ys ?? curves[ch] ?? CURVE_X;
  const color = CHANNELS.find((c) => c[0] === ch)![2];
  const set = (i: number, v: number) => ys.map((y, k) => (k === i ? Math.round(Math.min(1, Math.max(0, v)) * 100) / 100 : y));
  const height = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return 1 - ((e.clientY - r.top) / r.height * 112 - 6) / 100;
  };
  const path = Array.from({ length: 41 }, (_, k) => `${k ? 'L' : 'M'}${k * 2.5} ${100 - curveAt(ys, k / 40) * 100}`).join('');
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-1">
        {CHANNELS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={ch === id} onClick={() => setCh(id)} className={`h-6 px-2 rounded text-[11px] ${ch === id ? 'bg-mint text-black' : 'bg-field text-ink'}`}>{label}</button>
        ))}
        <button type="button" className="ml-auto text-[11px] text-muted hover:underline" onClick={() => onChange({ ...curves, [ch]: undefined })}>Reset</button>
      </div>
      <svg viewBox="-6 -6 112 112" className="w-full max-w-[200px] aspect-square rounded bg-field touch-none self-center"
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.min(4, Math.max(0, Math.round(((e.clientX - r.left) / r.width * 112 - 6) / 25)));
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({ i, ys: set(i, height(e)) });
        }}
        onPointerMove={(e) => drag && setDrag({ i: drag.i, ys: set(drag.i, height(e)) })}
        onPointerUp={() => { if (drag) onChange({ ...curves, [ch]: drag.ys }); setDrag(null); }}
        onPointerCancel={() => setDrag(null)}>
        <path d="M0 100L100 0" stroke="#666" strokeDasharray="3 3" fill="none" />
        <path d={path} stroke={color} strokeWidth="2" fill="none" />
        {ys.map((y, i) => <circle key={i} cx={CURVE_X[i] * 100} cy={100 - y * 100} r="4" fill={color} />)}
      </svg>
    </div>
  );
}

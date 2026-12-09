// A blue value that you drag left / right, or click to type (Properties rows).

import { useState } from 'react';
import { beginGesture, endGesture } from '../../store/projectStore';

export default function Scrub({ label, value, min, max, step = 1, digits = 0, unit = '', onChange }: {
  label: string; value: number; min: number; max: number; step?: number; digits?: number; unit?: string; onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const commit = () => {
    const v = Number(draft);
    if (draft !== null && draft.trim() !== '' && Number.isFinite(v)) onChange(clamp(v));
    setDraft(null);
  };
  if (draft !== null) {
    return (
      <input aria-label={label} autoFocus value={draft} inputMode="decimal" onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }}
        className="w-16 h-6 rounded bg-field px-1 text-[12px] tabular-nums" />
    );
  }
  return (
    <button type="button" aria-label={`${label}: ${value.toFixed(digits)}${unit}. Drag or click to change`} title={`${label}: drag, or click to type`}
      className="h-6 min-w-0 text-left text-[12px] tabular-nums cursor-ew-resize touch-none rounded"
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); onChange(clamp(value + step)); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); onChange(clamp(value - step)); }
        if (e.key === 'Enter') { e.preventDefault(); setDraft(value.toFixed(digits)); }
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        let moved = false;
        const move = (ev: PointerEvent) => {
          if (!moved && Math.abs(ev.clientX - x0) < 3) return;
          if (!moved) { moved = true; beginGesture(); }
          onChange(clamp(value + Math.round((ev.clientX - x0) / 2) * step));
        };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          if (moved) endGesture(); else setDraft(value.toFixed(digits));
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}>
      <span className="text-mint">{value.toFixed(digits)}</span> <span className="text-muted">{unit}</span>
    </button>
  );
}

// Premiere-style number field: drag the label left / right to scrub, type a value (Enter / blur commits),
// ↑ / ↓ = ±step (Shift ±10 steps). One undo step per scrub, per typed commit and per held arrow key.
// `scale` maps the stored value to the shown one (e.g. 0–1 position -> px: scale = frame width).

import { useEffect, useRef, useState } from 'react';
import { beginGesture as beginG, endGesture as endG } from '../store/projectStore';

const noop = () => {};

export type NumberFieldProps = {
  label: string;
  /** Accessible name when the visible label is only a scrub handle. */
  ariaLabel?: string;
  value: number;
  onChange: (v: number) => void;
  /** Shown value = value * scale (+ offset). */
  scale?: number;
  min?: number; // in shown units
  max?: number;
  step?: number; // shown units per arrow press / per scrub px
  digits?: number;
  unit?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  /** false = value is not in the project (no undo grouping), e.g. a local setting. */
  history?: boolean;
};

export const clampShown = (v: number, min = -Infinity, max = Infinity) => Math.min(max, Math.max(min, v));
/** Parse typed text ("540", "540px", "12,5 %"); NaN when not a number. */
export const parseNumber = (s: string) => parseFloat(s.replace(',', '.').replace(/[^\d.+-]/g, ''));

export default function NumberField({ label, ariaLabel, value, onChange, scale = 1, min, max, step = 1, digits = 0, unit, title, className = '', disabled, history = true }: NumberFieldProps) {
  const beginGesture = history ? beginG : noop;
  const endGesture = history ? endG : noop;
  const shown = +(value * scale).toFixed(digits);
  const [draft, setDraft] = useState<string | null>(null);
  const scrub = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  const held = useRef(false);
  useEffect(() => () => { if (held.current || scrub.current?.moved) endGesture(); }, []);
  const emit = (v: number) => {
    const c = +clampShown(v, min, max).toFixed(digits);
    if (c !== shown) onChange(c / scale);
  };
  const commit = () => {
    if (draft == null) return;
    const v = parseNumber(draft);
    setDraft(null);
    if (Number.isFinite(v)) emit(v);
  };
  return (
    <label className={`flex items-center gap-1 min-w-0 text-xs ${disabled ? 'opacity-40' : ''} ${className}`} title={title ?? `${label}: drag the label, type, or use ↑ / ↓ (Shift = ×10)`}>
      {label && <span
        className="text-faint shrink-0 select-none cursor-ew-resize hover:text-mint"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.preventDefault();
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ }
          scrub.current = { x: e.clientX, v: shown, moved: false };
        }}
        onPointerMove={(e) => {
          const s = scrub.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (!s.moved && Math.abs(dx) < 2) return;
          if (!s.moved) { s.moved = true; beginGesture(); }
          emit(s.v + Math.round(dx) * step * (e.shiftKey ? 10 : 1));
        }}
        onPointerUp={() => { if (scrub.current?.moved) endGesture(); scrub.current = null; }}
        onPointerCancel={() => { if (scrub.current?.moved) endGesture(); scrub.current = null; }}
      >{label}</span>}
      <span className="relative flex-1 min-w-0">
        <input
          type="text" inputMode="decimal" aria-label={ariaLabel ?? label} disabled={disabled}
          value={draft ?? String(shown)}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); }
            else if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); }
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              e.stopPropagation();
              if (!held.current) { held.current = true; beginGesture(); }
              const base = draft != null && Number.isFinite(parseNumber(draft)) ? parseNumber(draft) : shown;
              setDraft(null);
              emit(base + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
            }
          }}
          onKeyUp={(e) => { if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && held.current) { held.current = false; endGesture(); } }}
          className={`h-7 w-full rounded-md bg-field border border-line pl-1.5 ${unit ? 'pr-6' : 'pr-1.5'} text-[12px] text-ink tabular-nums`}
        />
        {unit && <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] text-faint pointer-events-none">{unit}</span>}
      </span>
    </label>
  );
}

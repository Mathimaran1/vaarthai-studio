// Slider + editable number box bound to the same value (the client wants a typed % / px / s next to every slider).
// The slider drag is one undo step; the box (NumberField) types, steps with ↑ / ↓ (Shift ×10) and clamps to min / max.
// `scale` maps the stored value to the shown one (0–1 stored -> 0–100 %: scale = 100).

import type { ReactNode } from 'react';
import { beginGesture, endGesture } from '../store/projectStore';
import NumberField from './NumberField';

export type SliderFieldProps = {
  /** Accessible name of the slider; the box gets "<label> value". */
  label: string;
  /** Optional visible label on the left. */
  text?: ReactNode;
  textClass?: string;
  value: number;
  onChange: (v: number) => void;
  min: number; // stored units
  max: number;
  step: number;
  unit?: string;
  scale?: number;
  /** Decimals in the box; default from step * scale. */
  digits?: number;
  title?: string;
  disabled?: boolean;
  className?: string;
  /** false = not a project value (no undo grouping). */
  history?: boolean;
};

const round = (v: number, d = 8) => +v.toFixed(d);

/** Decimals needed to show one step in display units (0.05 * 100 -> 0, 0.05 -> 2). */
export function shownDigits(step: number, scale = 1) {
  const s = String(round(step * scale, 6));
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

/** Stored value -> shown value. */
export const toShown = (v: number, scale = 1, digits = 0) => round(v * scale, digits);

/** Shown (typed) value -> stored value, clamped to the stored min / max. */
export function fromShown(shown: number, min: number, max: number, scale = 1) {
  return round(Math.min(max, Math.max(min, shown / scale)));
}

export default function SliderField({ label, text, textClass = 'prop-label w-[88px] shrink-0', value, onChange, min, max, step, unit, scale = 1, digits, title, disabled, className = '', history = true }: SliderFieldProps) {
  const d = digits ?? shownDigits(step, scale);
  const begin = history ? beginGesture : undefined;
  const end = history ? endGesture : undefined;
  return (
    <div className={`flex items-center gap-2 min-w-0 ${className}`}>
      {text != null && <span className={textClass}>{text}</span>}
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} disabled={disabled}
        className="flex-1 min-w-0 disabled:opacity-40"
        onPointerDown={begin} onPointerUp={end} onPointerCancel={end} onKeyUp={end} onBlur={end}
        onChange={(e) => onChange(Number(e.target.value))} />
      <NumberField className="w-16 shrink-0" label="" ariaLabel={`${label} value`} unit={unit} digits={d} disabled={disabled} history={history}
        value={value} scale={scale} step={round(step * scale, 6)} min={round(min * scale, 6)} max={round(max * scale, 6)}
        title={title ?? `${label}: type a value, ↑ / ↓ (Shift = ×10)`}
        onChange={(v) => onChange(fromShown(v * scale, min, max, scale))} />
    </div>
  );
}

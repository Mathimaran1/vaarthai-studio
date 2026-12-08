// One option component for every caption timing choice (plain text, time blocks), so "Time with Google" is offered
// the same way everywhere. The Caption list button uses the same GOOGLE_OPTION label and description.

import type { ReactNode } from 'react';
import { GOOGLE_OPTION, NO_GOOGLE_KEY } from '../lib/googleTiming';

const box = (on: boolean, off: boolean) =>
  `flex gap-2.5 items-start rounded-lg p-2.5 ${off ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${on ? 'bg-sel ring-1 ring-mint/60' : 'bg-bg'}`;

export function TimingOption({ name, value, mode, setMode, label, description, disabled = false, note, title, children }: {
  name: string; value: string; mode: string; setMode: (v: string) => void; label: string; description: string;
  disabled?: boolean; note?: ReactNode; title?: string; children?: ReactNode;
}) {
  const on = mode === value;
  return (
    <label className={box(on, disabled)} title={title}>
      <input type="radio" name={name} value={value} checked={on} disabled={disabled} onChange={() => setMode(value)} className="mt-0.5" />
      <span className="flex flex-col gap-0.5 flex-1"><span className="font-semibold">{label}</span>
        <span className="text-muted text-xs">{description}</span>
        {note}
        {children}
      </span>
    </label>
  );
}

/** "Time with Google": disabled with a Settings link when no key is saved (opens in a new tab, so nothing is lost). */
export function GoogleTimingOption({ name, mode, setMode, hasKey, hasAudio = true }: {
  name: string; mode: string; setMode: (v: string) => void; hasKey: boolean; hasAudio?: boolean;
}) {
  const note = !hasKey ? (
    <span className="text-xs">{NO_GOOGLE_KEY} · <a href="/settings#google" target="_blank" rel="noreferrer" className="text-mint">Open Settings</a></span>
  ) : !hasAudio ? <span className="text-xs">Add a video first.</span> : undefined;
  return (
    <TimingOption name={name} value="google" mode={mode} setMode={setMode} label={GOOGLE_OPTION.label} description={GOOGLE_OPTION.description}
      disabled={!hasKey || !hasAudio} note={note} title={hasKey ? undefined : NO_GOOGLE_KEY} />
  );
}

// "Time with Google" (optional): exact word times from the user's own Google AI key, matched to the user's caption
// words in the backend. Text, manual lines and styling are never changed; the result is ONE undo step.

import { useEffect, useState } from 'react';
import { ApiError, googleStatus, timeWithGoogle, type GoogleTiming } from './api';
import { replaceCaptions, sortCaptions, videoDuration } from './projectOps';
import { useProjectStore } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import type { Caption, Project } from '../types';

export const NO_GOOGLE_KEY = 'Add a Google AI key in Settings';
export const GOOGLE_OPTION = {
  label: 'Time with Google',
  description: 'Exact: each line starts when you say it. Sends only the audio to Google (your key).',
};

/** Caption times + word times from Google applied to the given captions (by id); everything else kept. */
export function withGoogleTimes(caps: Caption[], r: GoogleTiming): Caption[] {
  const byId = new Map(r.captions.map((t) => [t.id, t]));
  return caps.map((c) => {
    const t = byId.get(c.id);
    return t ? { ...c, start: t.start, end: t.end, words: t.words.map((w) => ({ text: w.text, start: w.start, end: w.end })) } : c;
  });
}

/** The project with Google's times (pure; use inside one `update`). Times are exact, not estimated. */
export function applyGoogleTiming(p: Project, r: GoogleTiming): Project {
  return { ...p, captions: replaceCaptions(withGoogleTimes(p.captions, r), videoDuration(p)), captionTiming: { estimated: false, shift: 0 } };
}

export const googleToast = (n: number, r: GoogleTiming) => `Timed ${n} caption${n === 1 ? '' : 's'} with Google (match ${Math.round(r.matchRate * 100)} %)`;

export function googleErrorText(e: unknown): string {
  if (e instanceof ApiError && e.code === 'no_key') return `${NO_GOOGLE_KEY}.`;
  return e instanceof Error ? e.message : 'Google timing failed.';
}

/** Caption list button: time the current captions. On failure nothing changes and the error is shown. */
export async function timeCaptionsWithGoogle(): Promise<void> {
  const ed = useEditor.getState();
  const p = useProjectStore.getState().project;
  if (!p?.captions.length) return;
  const caps = sortCaptions(p.captions);
  try {
    const r = await timeWithGoogle(p, caps.map((c) => ({ id: c.id, text: c.text })));
    useProjectStore.getState().update((q) => applyGoogleTiming(q, r));
    ed.toast({ kind: 'success', text: `${googleToast(r.captions.length, r)}. Ctrl+Z to undo.` });
    for (const w of r.warnings) ed.toast({ kind: 'info', text: w });
  } catch (e) {
    ed.toast({ kind: 'error', text: googleErrorText(e) });
  }
}

let knownKey: boolean | undefined;

/** Asks the backend whether a Google AI key is saved and remembers the answer (false when the backend is down). */
export async function refreshGoogleKey(): Promise<boolean> {
  knownKey = await googleStatus().then((s) => s.hasKey).catch(() => false);
  return knownKey;
}

/** Whether a Google AI key is saved (the key itself never reaches the browser). Starts from the last known answer and
 *  checks again on mount and when the window gets focus (e.g. back from Settings in another tab). */
export function useGoogleKey(): boolean {
  const [has, setHas] = useState(knownKey ?? false);
  useEffect(() => {
    let live = true;
    const check = () => void refreshGoogleKey().then((h) => live && setHas(h));
    check();
    window.addEventListener('focus', check);
    return () => { live = false; window.removeEventListener('focus', check); };
  }, []);
  return has;
}

// "Animations & effects on this item": list and remove the transitions, motion
// and effects applied to an overlay / text / adjustment layer or a main clip.
// Pure helpers + store actions (each removal is one undo step with an Undo toast).

import { filterById } from '../../../shared/filters.ts';
import { EFFECTS, MOTION_PRESETS, TRANSITIONS, type Effect, type EffectType, type MotionPreset, type TransitionType, type VisualLayer } from '../../../shared/layers.ts';
import { templateDef } from '../../../shared/textTemplates.ts';
import { useEditor } from '../store/editorStore';
import { undo, useProjectStore } from '../store/projectStore';
import type { Clip, Project, Selection } from '../types';
import { addLayer, newAdjustLayer, removeMotion } from './layerOps';

export type FxTarget = { kind: 'layer' | 'clip'; id: string };
export type AppliedKind = 'transIn' | 'transOut' | 'motion' | 'effect';
export type Applied = { key: string; kind: AppliedKind; label: string; name: string; effect?: EffectType };

const transName = (t: TransitionType) => TRANSITIONS.find((x) => x.type === t)?.label ?? t;
const effectName = (t: EffectType) => EFFECTS.find((x) => x.type === t)?.label ?? t;
const motionName = (m: MotionPreset) => MOTION_PRESETS.find((x) => x.id === m)?.label ?? m;
export const EMPTY_FX_TEXT = 'No animations or effects. Add them from the Effects tab on the left.';
export const secs = (d: number) => `${(Math.round(d * 10) / 10).toFixed(1)} s`;

/** The item the Properties panel / Effects tab works on, from the editor selection. */
export function targetOf(sel: Selection, p: Project): FxTarget | null {
  if (!sel) return null;
  if (sel.kind === 'layer') {
    const l = p.layers?.find((x) => x.id === sel.id);
    return l && l.kind !== 'sfx' ? { kind: 'layer', id: l.id } : null;
  }
  if (sel.kind === 'video' || sel.kind === 'transition') return p.videoTrack.some((c) => c.id === sel.id) ? { kind: 'clip', id: sel.id } : null;
  return null;
}

function findLayer(p: Project, id: string): VisualLayer | undefined {
  const l = p.layers?.find((x) => x.id === id);
  return l && l.kind !== 'sfx' ? l : undefined;
}
const findClip = (p: Project, id: string): Clip | undefined => p.videoTrack.find((c) => c.id === id);

export function targetName(p: Project, t: FxTarget): string {
  if (t.kind === 'clip') {
    const c = findClip(p, t.id);
    return p.media.find((m) => m.id === c?.mediaId)?.name ?? 'Clip';
  }
  const l = findLayer(p, t.id);
  if (!l) return '';
  if (l.kind === 'media') return p.media.find((m) => m.id === l.mediaId)?.name ?? 'Overlay';
  if (l.kind === 'text') return templateDef(l.template).label;
  return 'Adjustment layer';
}

const hasKeyframes = (l: VisualLayer) => Object.values(l.keyframes ?? {}).some((k) => k && k.length);

export function appliedItems(p: Project, t: FxTarget): Applied[] {
  const out: Applied[] = [];
  const fx = (effects: { type: EffectType; amount: number; look?: string }[] | undefined) => {
    for (const e of effects ?? []) {
      const name = (e.type === 'filter' && filterById(e.look)?.label) || effectName(e.type);
      out.push({ key: `effect:${e.type}`, kind: 'effect', label: `Effect: ${name} ${e.type === 'temperature' ? Math.round((e.amount - 0.5) * 200) : `${Math.round(e.amount * 100)} %`}`, name, effect: e.type });
    }
  };
  if (t.kind === 'clip') {
    const c = findClip(p, t.id);
    if (!c) return out;
    if (c.transitionIn) out.push({ key: 'transIn', kind: 'transIn', name: transName(c.transitionIn.type), label: `Transition in: ${transName(c.transitionIn.type)} (${secs(c.transitionIn.duration)})` });
    fx(c.effects);
    return out;
  }
  const l = findLayer(p, t.id);
  if (!l) return out;
  if (l.transIn) out.push({ key: 'transIn', kind: 'transIn', name: transName(l.transIn.type), label: `Transition in: ${transName(l.transIn.type)} (${secs(l.transIn.duration)})` });
  if (l.transOut) out.push({ key: 'transOut', kind: 'transOut', name: transName(l.transOut.type), label: `Transition out: ${transName(l.transOut.type)} (${secs(l.transOut.duration)})` });
  if (hasKeyframes(l)) {
    const name = l.motionBase?.preset ? motionName(l.motionBase.preset) : 'Custom keyframes';
    out.push({ key: 'motion', kind: 'motion', name, label: `Motion: ${name}` });
  }
  fx(l.effects);
  return out;
}

/** Keys of applied items matching an Effects-tab tile (used to show "Applied" and to toggle it off). */
export function appliedKeysFor(p: Project, t: FxTarget | null, what: 'transition' | 'effect' | 'motion', type: string): string[] {
  if (!t) return [];
  if (what === 'effect') return appliedItems(p, t).some((a) => a.key === `effect:${type}`) ? [`effect:${type}`] : [];
  if (t.kind === 'clip') {
    const c = findClip(p, t.id);
    return what === 'transition' && c?.transitionIn?.type === type ? ['transIn'] : [];
  }
  const l = findLayer(p, t.id);
  if (!l) return [];
  if (what === 'motion') return l.motionBase?.preset === type && hasKeyframes(l) ? ['motion'] : [];
  return [l.transIn?.type === type ? 'transIn' : '', l.transOut?.type === type ? 'transOut' : ''].filter(Boolean);
}

function removeFromLayer(l: VisualLayer, key: string): VisualLayer {
  if (key === 'transIn') return { ...l, transIn: undefined };
  if (key === 'transOut') return { ...l, transOut: undefined };
  if (key === 'motion') return removeMotion(l);
  if (key.startsWith('effect:')) return { ...l, effects: (l.effects ?? []).filter((e) => `effect:${e.type}` !== key) };
  return l;
}

function removeFromClip(c: Clip, key: string): Clip {
  if (key === 'transIn') return { ...c, transitionIn: undefined };
  if (key.startsWith('effect:')) return { ...c, effects: (c.effects ?? []).filter((e) => `effect:${e.type}` !== key) };
  return c;
}

/** Remove the applied items with these keys (pure). */
export function removeApplied(p: Project, t: FxTarget, keys: string[]): Project {
  if (t.kind === 'clip') return { ...p, videoTrack: p.videoTrack.map((c) => (c.id === t.id ? keys.reduce(removeFromClip, c) : c)) };
  return { ...p, layers: (p.layers ?? []).map((l) => (l.id === t.id && l.kind !== 'sfx' ? keys.reduce(removeFromLayer, l as VisualLayer) : l)) };
}

export const removeAllApplied = (p: Project, t: FxTarget) => removeApplied(p, t, appliedItems(p, t).map((a) => a.key));

/** Store action: remove in ONE undo step and show "Removed X. Undo". */
export function removeFx(t: FxTarget, keys: string[], name: string) {
  if (!keys.length) return;
  useProjectStore.getState().update((p) => removeApplied(p, t, keys));
  const ed = useEditor.getState();
  const text = `Removed ${name}.`;
  ed.toast({ kind: 'success', text, action: { label: 'Undo', run: () => { undo(); } } });
  const id = useEditor.getState().toasts.find((x) => x.text === text)?.id;
  if (id !== undefined) setTimeout(() => useEditor.getState().dismiss(id), 6000);
}

const effectsOf = (p: Project, t: FxTarget): Effect[] => (t.kind === 'clip' ? findClip(p, t.id)?.effects : findLayer(p, t.id)?.effects) ?? [];
const copy = (e: Effect[]) => e.map((x) => ({ ...x }));

/** Give every main clip this item's effects (replacing theirs). */
export function effectsToAllClips(p: Project, t: FxTarget): Project {
  const fx = effectsOf(p, t);
  return fx.length ? { ...p, videoTrack: p.videoTrack.map((c) => ({ ...c, effects: copy(fx) })) } : p;
}

/** Move this item's effects to one adjustment layer over the whole video (removed from the item, so they apply once). */
export function effectsToWholeVideo(p: Project, t: FxTarget): Project {
  const fx = effectsOf(p, t);
  const end = p.videoTrack.reduce((a, c) => Math.max(a, c.trackStart + (c.out - c.in) / (c.speed || 1)), 0);
  if (!fx.length || end <= 0) return p;
  const without = removeApplied(p, t, fx.map((e) => `effect:${e.type}`));
  return addLayer(without, { ...newAdjustLayer(0, end), effects: copy(fx) }, 'overlay');
}

/** Add a saved set of effects in one go (one undo step), replacing effects of the same kind. */
export function addEffects(p: Project, t: FxTarget, effects: Effect[]): Project {
  const merge = (old: Effect[] | undefined) => [...(old ?? []).filter((e) => !effects.some((x) => x.type === e.type)), ...copy(effects)];
  return t.kind === 'clip'
    ? { ...p, videoTrack: p.videoTrack.map((c) => (c.id === t.id ? { ...c, effects: merge(c.effects) } : c)) }
    : { ...p, layers: (p.layers ?? []).map((l) => (l.id === t.id && l.kind !== 'sfx' ? { ...l, effects: merge(l.effects) } : l)) };
}

// "Looks": one click gives the whole video a style: the caption look (font, colours, animation) plus a colour grade.
import { GRADE_EFFECTS, type Effect, type EffectType } from '../../../shared/layers.ts';
import { presetById } from '../../../shared/premiumPresets.ts';
import type { Project } from '../types';
import { applyPreset, BUILTIN_PRESETS } from './presets';
import { restyleCaptions } from './stackStyle';

export type Pack = {
  id: string;
  name: string;
  hint: string;
  /** Premium caption look id (shared/premiumPresets) or a simple preset name (lib/presets). */
  captions: { premium: string } | { simple: string };
  grade: { type: EffectType; amount: number }[];
  /** Two colours for the little preview card. */
  swatch: [string, string];
};

export const PACKS: Pack[] = [
  { id: 'clean', name: 'Clean story', hint: 'Calm, clean words with a touch of warmth', captions: { premium: 'editorial' }, grade: [{ type: 'warm', amount: 0.35 }], swatch: ['#f4efe6', '#222222'] },
  { id: 'hype', name: 'Hype reel', hint: 'Big shouting letters, punchy colour', captions: { premium: 'hype' }, grade: [{ type: 'vivid', amount: 0.5 }, { type: 'contrast', amount: 0.25 }], swatch: ['#ffd60a', '#111111'] },
  { id: 'neon', name: 'Neon night', hint: 'Glowing letters on a dark, cool picture', captions: { premium: 'neon' }, grade: [{ type: 'moody', amount: 0.5 }, { type: 'cool', amount: 0.5 }], swatch: ['#14f1ff', '#0a0a1a'] },
  { id: 'gold', name: 'Gold cinema', hint: 'Golden letters, film colours', captions: { premium: 'golden' }, grade: [{ type: 'cinema', amount: 0.8 }], swatch: ['#f5c842', '#2a1c05'] },
  { id: 'spot', name: 'Spotlight', hint: 'Clear white words, bright and clean', captions: { premium: 'spotlight' }, grade: [{ type: 'brighten', amount: 0.15 }, { type: 'vivid', amount: 0.25 }], swatch: ['#ffffff', '#3ee0b5'] },
  { id: 'viral', name: 'Viral', hint: 'Bold italic, strong colour', captions: { premium: 'viral' }, grade: [{ type: 'saturate', amount: 0.3 }, { type: 'contrast', amount: 0.3 }], swatch: ['#ff3d71', '#ffffff'] },
  { id: 'tamil', name: 'Soft Tamil', hint: 'Rounded Tamil-friendly font, soft faded colour', captions: { simple: 'Rounded' }, grade: [{ type: 'faded', amount: 0.3 }, { type: 'warm', amount: 0.2 }], swatch: ['#ffe9c7', '#7a4b1e'] },
];

// Your own temperature, curves and LUT stay when a look is applied or cleared.
const isGrade = (e: Effect) => GRADE_EFFECTS.includes(e.type) && !['temperature', 'curves', 'lut', 'adjust', 'filter'].includes(e.type);

/** Apply a pack to the whole project: every caption gets the look, every main clip gets the grade (replacing earlier grades). One undo step. */
export function applyPack(p: Project, pack: Pack): Project {
  let q = p;
  if ('premium' in pack.captions) {
    const prem = presetById(pack.captions.premium);
    if (prem) q = restyleCaptions(q, 'all', (c) => ({ ...c, style: { ...c.style, premium: structuredClone(prem) } })).project;
  } else {
    const st = BUILTIN_PRESETS[pack.captions.simple];
    if (st) q = restyleCaptions(q, 'all', (c) => ({ ...c, style: applyPreset(c.style, st, pack.captions && 'simple' in pack.captions ? pack.captions.simple : '') })).project;
  }
  return {
    ...q,
    videoTrack: q.videoTrack.map((c) => ({ ...c, effects: [...(c.effects ?? []).filter((e) => !isGrade(e)), ...pack.grade.map((g) => ({ ...g }))] })),
  };
}

/** Take the grade off every main clip (the caption look is left alone). */
export function clearGrade(p: Project): Project {
  return { ...p, videoTrack: p.videoTrack.map((c) => (c.effects?.some(isGrade) ? { ...c, effects: c.effects.filter((e) => !isGrade(e)) } : c)) };
}

// User settings, persisted in localStorage.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CaptionStyle, SpellingStyle, WordListEntry } from '../types';
import { BUILTIN_PRESETS } from '../lib/presets';
import { PREMIUM_PRESETS, type Preset } from '../../../shared/premiumPresets.ts';
import { defaultSize } from '../lib/projectOps';
import type { Ratio } from '../types';

export type CaptionDefaults = {
  maxLines: 1 | 2;
  charsPerLine: number;
  preset: string;
  exportQuality: '720p' | '1080p' | '4K';
  exportFps: 30 | 60;
  wordHighlight: boolean;
  safeZones: boolean;
  snap: boolean;
};

/** "My brand" — used by the Lower-third badge and End card templates. logo = media id of an uploaded image. */
export type Brand = { handle: string; subtitle: string; logo: string; logoUrl: string; cta: string };

type SettingsState = {
  spelling: SpellingStyle;
  wordList: WordListEntry[];
  defaults: CaptionDefaults;
  previewQuality: 540 | 720 | 0; // 0 = original file
  userPresets: Record<string, CaptionStyle>;
  /** Premium presets the user duplicated and edited. */
  userPremium: Preset[];
  /** Premium preset id used for new captions (null = simple default preset). */
  defaultPremium: string | null;
  saveUserPremium: (p: Preset) => void;
  deleteUserPremium: (id: string) => void;
  setDefaultPremium: (id: string | null) => void;
  brand: Brand;
  setBrand: (patch: Partial<Brand>) => void;
  /** Volume for auto sound effects on cuts and transitions (0–1). */
  autoSfxVolume: number;
  setAutoSfxVolume: (v: number) => void;
  setSpelling: (patch: Partial<SpellingStyle>) => void;
  addWord: (w: WordListEntry) => void;
  removeWord: (i: number) => void;
  setDefaults: (patch: Partial<CaptionDefaults>) => void;
  setPreviewQuality: (q: 540 | 720 | 0) => void;
  savePreset: (name: string, style: CaptionStyle) => void;
  deletePreset: (name: string) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      spelling: { zh: 'zh', longVowel: 'double', cha: 'ch', verb: 'panren' },
      wordList: [{ hears: 'vaarthai studio', write: 'Vaarthai Studio' }],
      defaults: {
        maxLines: 2, charsPerLine: 20, preset: 'Bold', exportQuality: '1080p', exportFps: 30,
        wordHighlight: true, safeZones: false, snap: true,
      },
      previewQuality: 540,
      userPresets: {},
      userPremium: [],
      defaultPremium: null,
      brand: { handle: '@yourhandle', subtitle: 'Tamil creator · Chennai', logo: '', logoUrl: '', cta: 'Follow' },
      setBrand: (patch) => set((s) => ({ brand: { ...s.brand, ...patch } })),
      autoSfxVolume: 0.4,
      setAutoSfxVolume: (v) => set({ autoSfxVolume: v }),
      saveUserPremium: (p) => set((s) => ({ userPremium: [...s.userPremium.filter((x) => x.id !== p.id), p] })),
      deleteUserPremium: (id) => set((s) => ({ userPremium: s.userPremium.filter((x) => x.id !== id), defaultPremium: s.defaultPremium === id ? null : s.defaultPremium })),
      setDefaultPremium: (id) => set({ defaultPremium: id }),
      setSpelling: (patch) => set((s) => ({ spelling: { ...s.spelling, ...patch } })),
      addWord: (w) =>
        set((s) => ({
          wordList: [...s.wordList.filter((x) => x.hears.toLowerCase() !== w.hears.toLowerCase()), w],
        })),
      removeWord: (i) => set((s) => ({ wordList: s.wordList.filter((_, k) => k !== i) })),
      setDefaults: (patch) => set((s) => ({ defaults: { ...s.defaults, ...patch } })),
      setPreviewQuality: (q) => set({ previewQuality: q }),
      savePreset: (name, style) => set((s) => ({ userPresets: { ...s.userPresets, [name]: { ...style, preset: name } } })),
      deletePreset: (name) =>
        set((s) => {
          const next = { ...s.userPresets };
          delete next[name];
          return { userPresets: next };
        }),
    }),
    {
      name: 'vaarthai-settings',
      version: 2,
      // v2: safe zones are shown while dragging; the "always show" default is off.
      migrate: (state, version) => {
        const s = state as SettingsState;
        if (version < 2 && s?.defaults) s.defaults = { ...s.defaults, safeZones: false };
        return s;
      },
    },
  ),
);

/** All presets: built-in + user. */
export function allPresets(user: Record<string, CaptionStyle>): Record<string, CaptionStyle> {
  return { ...BUILTIN_PRESETS, ...user };
}

/** Style used for new captions (default preset + word-highlight default).
 * Size is scaled for the ratio: presets are designed at 64px for 9:16; a 16:9
 * frame gets 56px-equivalent (export px on a 1920-wide frame). */
export function defaultCaptionStyle(ratio: Ratio = '9:16'): CaptionStyle {
  const s = useSettings.getState();
  const preset = allPresets(s.userPresets)[s.defaults.preset] || BUILTIN_PRESETS.Bold;
  const premium = s.defaultPremium ? allPremium(s.userPremium).find((p) => p.id === s.defaultPremium) : undefined;
  return {
    ...preset, size: Math.round((preset.size * defaultSize(ratio)) / 64), wordHighlight: s.defaults.wordHighlight,
    ...(premium ? { premium: structuredClone(premium) } : {}),
  };
}

/** Built-in premium presets followed by the user's own. */
export function allPremium(user: Preset[]): Preset[] {
  return [...PREMIUM_PRESETS, ...user];
}

// User settings, persisted in localStorage.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CaptionStyle } from '../types';
import { BUILTIN_PRESETS } from '../lib/presets';
import { PREMIUM_PRESETS, type Preset } from '../../../shared/premiumPresets.ts';
import { defaultSize } from '../lib/projectOps';
import type { Ratio } from '../types';
import type { Effect } from '../../../shared/layers.ts';
import type { SavedLayout } from '../lib/layerOps';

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
  /** Layouts the user saved from an adjusted overlay ("My layouts"), reusable in any project. */
  myLayouts: SavedLayout[];
  saveMyLayout: (l: SavedLayout) => void;
  deleteMyLayout: (id: string) => void;
  /** Effect sets the user saved ("My filters"), reusable in any project. */
  myFilters: { name: string; effects: Effect[] }[];
  saveMyFilter: (name: string, effects: Effect[]) => void;
  deleteMyFilter: (name: string) => void;
  /** Volume for auto sound effects on cuts and transitions (0–1). */
  autoSfxVolume: number;
  /** Stacked captions: always show the width and group handles (otherwise hold Shift). */
  advancedHandles: boolean;
  /** Stopwords for the Story emphasis line (null = presets/stopwords.txt). */
  stopwords: string | null;
  /** Stacked looks: add a big number pop to captions with numbers. */
  numberPop: boolean;
  /** Story tile switches: white first line (whiteText variant), Gelasio last line (threeFamilies variant). */
  storyWhite: boolean;
  storyThree: boolean;
  /** Animation tab: play the caption once after each animation change. */
  autoPreview: boolean;
  /** One-time hints already shown. */
  hints: Record<string, boolean>;
  /** Open / closed state of collapsible panel sections (closed when missing). */
  sections: Record<string, boolean>;
  setSection: (id: string, open: boolean) => void;
  /** Export audio: two-pass loudnorm to -14 LUFS, light voice cleanup. */
  exportAudio: { normalize: boolean; cleanup: boolean; strong?: boolean };
  setExportAudio: (patch: Partial<{ normalize: boolean; cleanup: boolean; strong: boolean }>) => void;
  setAutoSfxVolume: (v: number) => void;
  setDefaults: (patch: Partial<CaptionDefaults>) => void;
  setPreviewQuality: (q: 540 | 720 | 0) => void;
  savePreset: (name: string, style: CaptionStyle) => void;
  deletePreset: (name: string) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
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
      myLayouts: [],
      saveMyLayout: (l) => set((s) => ({ myLayouts: [...s.myLayouts.filter((x) => x.id !== l.id), l] })),
      deleteMyLayout: (id) => set((s) => ({ myLayouts: s.myLayouts.filter((x) => x.id !== id) })),
      myFilters: [],
      saveMyFilter: (name, effects) => set((s) => ({ myFilters: [...s.myFilters.filter((x) => x.name !== name), { name, effects: structuredClone(effects) }] })),
      deleteMyFilter: (name) => set((s) => ({ myFilters: s.myFilters.filter((x) => x.name !== name) })),
      autoSfxVolume: 0.4,
      advancedHandles: false,
      stopwords: null,
      numberPop: true,
      storyWhite: false,
      storyThree: false,
      autoPreview: true,
      hints: {},
      sections: {},
      setSection: (id, open) => set((s) => ({ sections: { ...s.sections, [id]: open } })),
      exportAudio: { normalize: true, cleanup: false },
      setExportAudio: (patch) => set((s) => ({ exportAudio: { ...s.exportAudio, ...patch } })),
      setAutoSfxVolume: (v) => set({ autoSfxVolume: v }),
      saveUserPremium: (p) => set((s) => ({ userPremium: [...s.userPremium.filter((x) => x.id !== p.id), p] })),
      deleteUserPremium: (id) => set((s) => ({ userPremium: s.userPremium.filter((x) => x.id !== id), defaultPremium: s.defaultPremium === id ? null : s.defaultPremium })),
      setDefaultPremium: (id) => set({ defaultPremium: id }),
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

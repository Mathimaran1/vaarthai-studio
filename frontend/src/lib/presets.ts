// Caption style presets, swatches and defaults.

import type { CaptionStyle, Ratio } from '../types';
import { CAPTION_FONTS } from './fonts';

/** Caption font families (details in ./fonts). */
export const FONTS = CAPTION_FONTS.map((f) => f.family);

export const TEXT_SWATCHES: [string, string][] = [
  ['White', '#ffffff'],
  ['Yellow', '#ffd23f'],
  ['Mint', '#3ee0b5'],
  ['Pink', '#ff6fae'],
  ['Black', '#000000'],
];

export const HIGHLIGHT_SWATCHES: [string, string][] = [
  ['Mint', '#3ee0b5'],
  ['Yellow', '#ffd23f'],
  ['Orange', '#ff8a3d'],
  ['Blue', '#5aa9ff'],
  ['Pink', '#ff6fae'],
];

export const ANIMATIONS: { id: CaptionStyle['animation']; label: string }[] = [
  { id: 'pop', label: 'Pop in' },
  { id: 'none', label: 'None' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'fade', label: 'Fade' },
  { id: 'typewriter', label: 'Typewriter' },
];

export type PresetTag = 'Popular' | 'Bold' | 'Fun' | 'Clean' | 'Boxed';

type P = Omit<CaptionStyle, 'preset' | 'align' | 'lineSpacing' | 'wordHighlight' | 'stroke' | 'strokeWidth'> &
  Partial<Pick<CaptionStyle, 'align' | 'lineSpacing' | 'wordHighlight' | 'stroke' | 'strokeWidth'>>;
const make = (name: string, p: P): CaptionStyle => ({
  align: 'center', lineSpacing: 1.15, wordHighlight: true, stroke: '#000000', strokeWidth: 5, ...p, preset: name,
});

/** Built-in caption styles (original designs). Sizes are export px on a 1080-wide 9:16 frame. */
export const BUILTIN_PRESETS: Record<string, CaptionStyle> = {
  // Popular
  Bold: make('Bold', { font: 'Poppins', size: 84, color: '#ffffff', highlightColor: '#3ee0b5', animation: 'pop', lineSpacing: 1.2 }),
  Pop: make('Pop', { font: 'Anton', size: 92, color: '#ffd23f', highlightColor: '#ff6fae', strokeWidth: 6, animation: 'bounce', lineSpacing: 1.1 }),
  Box: make('Box', { font: 'Montserrat', size: 81, color: '#ffffff', highlightColor: '#3ee0b5', strokeWidth: 0, bg: '#000000b3', animation: 'fade', wordHighlight: false, lineSpacing: 1.25 }),
  Punch: make('Punch', { font: 'Archivo Black', size: 82, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 6, animation: 'pop' }),
  Headline: make('Headline', { font: 'Bebas Neue', size: 110, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 0, bg: '#e11d48e6', animation: 'pop', lineSpacing: 1.05 }),
  // Bold
  'Yellow Shout': make('Yellow Shout', { font: 'Montserrat', size: 84, color: '#ffd23f', highlightColor: '#ffffff', strokeWidth: 7, animation: 'bounce' }),
  Tall: make('Tall', { font: 'Oswald', size: 96, color: '#ffffff', highlightColor: '#5aa9ff', strokeWidth: 5, animation: 'pop', lineSpacing: 1.1 }),
  'Red Pop': make('Red Pop', { font: 'Rubik', size: 82, color: '#ffffff', highlightColor: '#ff4d4d', strokeWidth: 6, animation: 'bounce' }),
  // Fun
  Comic: make('Comic', { font: 'Bangers', size: 90, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 6, animation: 'bounce', lineSpacing: 1.05 }),
  Bubble: make('Bubble', { font: 'Luckiest Guy', size: 82, color: '#ffd23f', highlightColor: '#ff6fae', strokeWidth: 7, animation: 'pop' }),
  Candy: make('Candy', { font: 'Lilita One', size: 84, color: '#ffffff', highlightColor: '#ffd23f', stroke: '#7c3aed', strokeWidth: 7, animation: 'bounce' }),
  Glow: make('Glow', { font: 'Archivo Black', size: 80, color: '#ffffff', highlightColor: '#3ee0b5', stroke: '#000000', strokeWidth: 2, glow: 36, glowColor: '#3ee0b5', animation: 'fade', animLoop: 'pulse' }),
  Marker: make('Marker', { font: 'Permanent Marker', size: 93, color: '#ffffff', highlightColor: '#ff8a3d', strokeWidth: 5, animation: 'fade' }),
  Script: make('Script', { font: 'Kaushan Script', size: 88, color: '#ffffff', highlightColor: '#ff6fae', stroke: '#1a0f14', strokeWidth: 3, animation: 'fade', wordHighlight: false, lineSpacing: 1.3 }),
  // Clean
  Clean: make('Clean', { font: 'Inter', size: 84, color: '#ffffff', highlightColor: '#5aa9ff', strokeWidth: 3, animation: 'none' }),
  'Soft Box': make('Soft Box', { font: 'Inter', size: 75, color: '#111111', highlightColor: '#3ee0b5', strokeWidth: 0, bg: '#ffffffe6', animation: 'fade', wordHighlight: false, lineSpacing: 1.25 }),
  // Rounded faces
  Rounded: make('Rounded', { font: 'Mukta Malar', size: 84, color: '#ffffff', highlightColor: '#3ee0b5', strokeWidth: 5, animation: 'pop', lineSpacing: 1.25 }),
  Chunky: make('Chunky', { font: 'Baloo Thambi 2', size: 86, color: '#ffd23f', highlightColor: '#ff6fae', strokeWidth: 6, animation: 'bounce', lineSpacing: 1.2 }),
  Label: make('Label', { font: 'Hind Madurai', size: 84, color: '#ffffff', highlightColor: '#ffd23f', strokeWidth: 0, bg: '#000000b3', animation: 'fade', wordHighlight: false, lineSpacing: 1.3 }),
  Smooth: make('Smooth', { font: 'Catamaran', size: 87, color: '#ffffff', highlightColor: '#5aa9ff', strokeWidth: 4, animation: 'none', lineSpacing: 1.25 }),
};

/** Near-duplicates: still render (old projects use them) but are hidden from the Styles gallery. */
export const DEPRECATED_PRESETS = new Set(['Rounded', 'Smooth', 'Chunky', 'Label', 'Tall', 'Punch']);

export const PRESET_TAGS: Record<string, PresetTag[]> = {
  Bold: ['Popular', 'Bold'], Pop: ['Popular', 'Bold'], Box: ['Popular', 'Boxed'], Punch: ['Popular', 'Bold'], Headline: ['Popular', 'Boxed'],
  'Yellow Shout': ['Bold'], Tall: ['Bold'], 'Red Pop': ['Bold'],
  Comic: ['Fun'], Bubble: ['Fun'], Candy: ['Fun'], Glow: ['Fun'], Marker: ['Fun'], Script: ['Fun'],
  Clean: ['Clean'], 'Soft Box': ['Clean', 'Boxed'],
  Rounded: ['Popular', 'Bold'], Chunky: ['Fun'], Label: ['Boxed'], Smooth: ['Clean'],
};
export const PRESET_FILTERS: (PresetTag | 'All' | 'Mine')[] = ['All', 'Popular', 'Bold', 'Fun', 'Clean', 'Boxed', 'Mine'];

export const DEFAULT_STYLE: CaptionStyle = BUILTIN_PRESETS.Bold;

export function defaultY(ratio: Ratio): number {
  // Inside the Reels/Shorts safe zone.
  return ratio === '9:16' ? 0.62 : 0.78;
}

/** Style properties a preset controls (everything visual except per-caption text). */
export function applyPreset(style: CaptionStyle, preset: CaptionStyle, name: string): CaptionStyle {
  // A simple style replaces any premium (canvas) style.
  // Animations the new style doesn't set are reset, so e.g. a pulse from the previous style doesn't stick.
  return { ...style, animOut: 'none', animLoop: 'none', italic: false, keywordColor: undefined, ...preset, bg: preset.bg, preset: name, premium: undefined };
}

/** Safe-zone overlay boxes (percent of frame) for Reels/Shorts UI. */
export function safeZones(ratio: Ratio): { bottom: number; right: number } {
  if (ratio === '9:16') return { bottom: 20, right: 16 };
  if (ratio === '16:9') return { bottom: 12, right: 0 };
  return { bottom: 12, right: 0 };
}

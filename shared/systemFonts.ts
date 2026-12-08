// Optional SYSTEM fonts (never bundled, copied or redistributed). They are offered under
// "System fonts" only when this computer has them installed (fontconfig), and rendered from
// the local file in the preview (browser FontFace from the local backend) and the export (Node).

import { FONT_FILES } from './premiumPresets.ts';

export type SystemFont = { key: string; family: string; weight: number; italic: boolean; style: string };
/** Candidates: fontconfig family + style. key = premium font key ('Times New Roman 400i'). */
export const SYSTEM_FONTS: SystemFont[] = [
  { key: 'Times New Roman 400', family: 'Times New Roman', weight: 400, italic: false, style: 'Regular' },
  { key: 'Times New Roman 400i', family: 'Times New Roman', weight: 400, italic: true, style: 'Italic' },
  { key: 'Times New Roman 700', family: 'Times New Roman', weight: 700, italic: false, style: 'Bold' },
  { key: 'Impact 400', family: 'Impact', weight: 400, italic: false, style: 'Regular' },
];
export const systemFamilyName = (key: string) => `VSP SYS ${key}`;
const present = new Set<string>();

/** Make found system fonts usable by the canvas renderer (font key -> registered family). */
export function addSystemFonts(keys: string[]): void {
  for (const k of keys) {
    if (!SYSTEM_FONTS.some((f) => f.key === k)) continue;
    FONT_FILES[k] = systemFamilyName(k);
    present.add(k);
  }
}
export const isSystemFontKey = (k: string) => present.has(k);
export const systemFamilies = () => [...new Set(SYSTEM_FONTS.filter((f) => present.has(f.key)).map((f) => f.family))];

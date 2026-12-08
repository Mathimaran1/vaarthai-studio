// Caption font registry (keep in sync with backend/services/fonts.py).
// Each font is ONE static file served by the backend at /fonts — the same
// file libass uses for export — so preview and export look identical.

import { create } from 'zustand';

export type FontGroup = 'My fonts' | 'Bold' | 'Display' | 'Serif' | 'Fun' | 'Clean' | 'Rounded' | 'System fonts';
export type FontInfo = { family: string; file: string; weight: number; tamil: boolean; group: FontGroup };

export const CAPTION_FONTS: FontInfo[] = [
  { family: 'Poppins', file: 'Poppins-ExtraBold.ttf', weight: 800, tamil: false, group: 'Bold' },
  { family: 'Montserrat', file: 'Montserrat-ExtraBold.ttf', weight: 800, tamil: false, group: 'Bold' },
  { family: 'Archivo Black', file: 'ArchivoBlack-Regular.ttf', weight: 400, tamil: false, group: 'Bold' },
  { family: 'Montserrat Black Italic', file: 'MontserratBlackItalic.ttf', weight: 400, tamil: false, group: 'Bold' },
  { family: 'Poppins Black Italic', file: 'PoppinsBlackItalic.ttf', weight: 400, tamil: false, group: 'Bold' },
  { family: 'Rubik', file: 'Rubik-ExtraBold.ttf', weight: 800, tamil: false, group: 'Bold' },
  { family: 'Anton', file: 'Anton-Regular.ttf', weight: 400, tamil: false, group: 'Display' },
  { family: 'Bebas Neue', file: 'BebasNeue-Regular.ttf', weight: 400, tamil: false, group: 'Display' },
  { family: 'Oswald', file: 'Oswald-Bold.ttf', weight: 700, tamil: false, group: 'Display' },
  { family: 'Bangers', file: 'Bangers-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Luckiest Guy', file: 'LuckiestGuy-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Lilita One', file: 'LilitaOne-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Righteous', file: 'Righteous-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Permanent Marker', file: 'PermanentMarker-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Pacifico', file: 'Pacifico-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Kaushan Script', file: 'KaushanScript-Regular.ttf', weight: 400, tamil: false, group: 'Fun' },
  { family: 'Tinos', file: 'Tinos-Regular.ttf', weight: 400, tamil: false, group: 'Serif' },
  { family: 'Tinos Italic', file: 'Tinos-Italic.ttf', weight: 400, tamil: false, group: 'Serif' },
  { family: 'Gelasio', file: 'Gelasio-Regular.ttf', weight: 400, tamil: false, group: 'Serif' },
  { family: 'Inter', file: 'Inter-ExtraBold.ttf', weight: 800, tamil: false, group: 'Clean' },
  { family: 'Mukta Malar', file: 'MuktaMalar-ExtraBold.ttf', weight: 800, tamil: true, group: 'Rounded' },
  { family: 'Baloo Thambi 2', file: 'BalooThambi2-ExtraBold.ttf', weight: 800, tamil: true, group: 'Rounded' },
  { family: 'Hind Madurai', file: 'HindMadurai-Bold.ttf', weight: 700, tamil: true, group: 'Rounded' },
  { family: 'Catamaran', file: 'Catamaran-ExtraBold.ttf', weight: 800, tamil: true, group: 'Rounded' },
];

export const FONT_GROUPS: FontGroup[] = ['My fonts', 'Bold', 'Display', 'Serif', 'Fun', 'Clean', 'Rounded', 'System fonts'];
export const TAMIL_FALLBACK = 'Mukta Malar';
export const TAMIL_RE = /[஀-௿]/;

const byFamily = new Map(CAPTION_FONTS.map((f) => [f.family, f]));
export const isBuiltinFont = (family: string) => CAPTION_FONTS.some((f) => f.family === family);
export const fontInfo = (family: string): FontInfo | undefined => byFamily.get(family);
export const fontWeight = (family: string) => fontInfo(family)?.weight ?? 700;
export const fontHasTamil = (family: string) => !!fontInfo(family)?.tamil;

/** CSS font-family: chosen font, then the Tamil fallback (export does the same). */
export const cssFontFamily = (family: string) => `'${family}', '${TAMIL_FALLBACK}', 'Inter UI', system-ui, sans-serif`;

const faceCss = (f: FontInfo) =>
  `@font-face{font-family:'${f.family.replace(/'/g, "\\'")}';src:url('/fonts/${encodeURIComponent(f.file)}');font-weight:${f.weight};font-style:normal;font-display:swap;}`;

/** Register every caption font once (each declared at its file's real weight, so no faux bold). */
export function registerCaptionFonts() {
  if (document.getElementById('vs-caption-fonts')) return;
  const el = document.createElement('style');
  el.id = 'vs-caption-fonts';
  el.textContent = CAPTION_FONTS.map(faceCss).join('\n');
  document.head.appendChild(el);
}

// ---------------------------------------------------------------------------
// Imported ("My fonts"): stored by the backend in backend/fonts, so exports use them too.
// ---------------------------------------------------------------------------

type UserFontRow = { family: string; file: string; weight: number; tamil: boolean };

function registerUserFonts(list: FontInfo[]) {
  let el = document.getElementById('vs-user-fonts');
  if (!el) {
    el = document.createElement('style');
    el.id = 'vs-user-fonts';
    document.head.appendChild(el);
  }
  el.textContent = list.map(faceCss).join('\n');
  for (const f of list) byFamily.set(f.family, f);
}

export const useUserFonts = create<{
  fonts: FontInfo[];
  load: () => Promise<void>;
  upload: (file: File) => Promise<FontInfo>;
  remove: (family: string) => Promise<void>;
}>()((set, get) => ({
  fonts: [],
  load: async () => {
    const r = await fetch('/api/fonts/user').catch(() => null);
    const rows: UserFontRow[] = r && r.ok ? await r.json() : [];
    const fonts = rows.map((x) => ({ ...x, group: 'My fonts' as const }));
    registerUserFonts(fonts);
    set({ fonts });
  },
  upload: async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    let r: Response;
    try {
      r = await fetch('/api/fonts/upload', { method: 'POST', body: fd });
    } catch {
      throw new Error('Cannot reach the Vaarthai backend. Is it running?');
    }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body?.error?.message || 'Could not import this font.');
    const f: FontInfo = { ...(body as UserFontRow), group: 'My fonts' };
    const fonts = [...get().fonts.filter((x) => x.family !== f.family), f];
    registerUserFonts(fonts);
    await document.fonts.load(`${f.weight} 20px '${f.family}'`).catch(() => undefined);
    set({ fonts });
    return f;
  },
  remove: async (family) => {
    await fetch(`/api/fonts/user/${encodeURIComponent(family)}`, { method: 'DELETE' }).catch(() => undefined);
    const fonts = get().fonts.filter((x) => x.family !== family);
    byFamily.delete(family);
    registerUserFonts(fonts);
    set({ fonts });
  },
}));

// ---------------------------------------------------------------------------
// System fonts (Times New Roman, Impact): only when installed on this computer. Never bundled;
// the local backend serves the installed file so preview and export use the same outlines.
// ---------------------------------------------------------------------------

const SYSTEM_CAPTION = [{ key: 'Times New Roman 400', family: 'Times New Roman' }, { key: 'Impact 400', family: 'Impact' }];

export const useSystemFonts = create<{ fonts: FontInfo[]; keys: string[]; load: () => Promise<string[]> }>()((set) => ({
  fonts: [],
  keys: [],
  load: async () => {
    const r = await fetch('/api/fonts/system').catch(() => null);
    const keys: string[] = r && r.ok ? (await r.json()).fonts : [];
    const fonts: FontInfo[] = SYSTEM_CAPTION.filter((f) => keys.includes(f.key))
      .map((f) => ({ family: f.family, file: '', weight: 400, tamil: false, group: 'System fonts' as const }));
    let el = document.getElementById('vs-system-fonts');
    if (!el) {
      el = document.createElement('style');
      el.id = 'vs-system-fonts';
      document.head.appendChild(el);
    }
    el.textContent = SYSTEM_CAPTION.filter((f) => keys.includes(f.key))
      .map((f) => `@font-face{font-family:'${f.family}';src:url('/api/fonts/system/file/${encodeURIComponent(f.key)}');font-weight:400;font-style:normal;font-display:swap;}`).join('\n');
    for (const f of fonts) byFamily.set(f.family, f);
    set({ fonts, keys });
    return keys;
  },
}));

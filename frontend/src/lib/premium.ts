// Browser side of the premium (canvas) caption renderer.
// The drawing code itself lives in shared/captionRenderer.ts and is the same
// code the Node export uses, with the same font files (/assets-fonts).

import { captionBounds, type RenderCaption } from '../../../shared/captionRenderer.ts';
import { PREMIUM_PRESETS, type Preset } from '../../../shared/premiumPresets.ts';
import { layoutLine } from '../../../shared/stack.ts';
import { SYSTEM_FONTS, addSystemFonts, systemFamilyName } from '../../../shared/systemFonts.ts';
import type { Caption } from '../types';

export { PREMIUM_PRESETS };
export type { Preset };

let fontsPromise: Promise<void> | null = null;
let fontsLoaded = false;

/** Register every premium font with FontFace once; resolves when all are loaded. */
export function loadPremiumFonts(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  fontsPromise = (async () => {
    // no-cache: a stale list would silently leave newly added fonts out.
    const r = await fetch('/assets-fonts/manifest.json', { cache: 'no-cache' });
    const list: { family: string; file: string }[] = await r.json();
    // Installed system fonts (Times New Roman, Impact): served by the local backend from their own file.
    const sr = await fetch('/api/fonts/system').catch(() => null);
    const sys: string[] = sr && sr.ok ? (await sr.json()).fonts : [];
    const known = sys.filter((k) => SYSTEM_FONTS.some((f) => f.key === k));
    const all = [...list.map((f) => ({ family: f.family, url: `/assets-fonts/${encodeURIComponent(f.file)}` })),
      ...known.map((k) => ({ family: systemFamilyName(k), url: `/api/fonts/system/file/${encodeURIComponent(k)}` }))];
    await Promise.all(all.map(async (f) => {
      const face = new FontFace(f.family, `url(${f.url})`);
      await face.load();
      document.fonts.add(face);
    }));
    addSystemFonts(known);
    fontsLoaded = true;
  })().catch((e) => {
    fontsPromise = null;
    throw e;
  });
  return fontsPromise;
}
export const premiumFontsLoaded = () => fontsLoaded;

/** Drawn by the canvas renderer: premium style or stacked lines. */
export const isCanvasCaption = (c: Caption) => !!c.style.premium || (!!c.stacked && !!c.lines?.length);

/** Project caption -> renderer input (only for canvas captions). Same shape as backend render_caption(). */
export function toRenderCaption(c: Caption): RenderCaption | null {
  if (!isCanvasCaption(c)) return null;
  const stack = c.stacked && c.lines?.length ? { lines: c.lines, lineTiming: c.lineTiming ?? 'together', ...(c.lineIn ? { lineIn: c.lineIn } : {}), ...(c.numberPop ? { numberPop: c.numberPop } : {}) } : {};
  return {
    id: c.id, text: c.text, start: c.start, end: c.end, x: c.x, y: c.y, maxWidth: c.maxWidth, align: c.style.align, words: c.words,
    preset: c.style.premium ?? PREMIUM_PRESETS[0], ...stack, ...(c.followVideo ? { followVideo: true } : {}),
  };
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Caption bounds in frame px (selection box / drag clamping in the editor). */
export function premiumBounds(c: Caption, W: number, H: number) {
  const rc = toRenderCaption(c);
  if (!rc) return null;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  return captionBounds(measureCtx!, rc, W, H);
}

/** Draw the current video frame, blurred, inside `rect` (frosted glass in the preview). */
export function videoBackdrop(media: HTMLVideoElement | HTMLImageElement | null, W: number, H: number) {
  return (ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }) => {
    if (!media) return;
    const vw = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
    const vh = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
    if (!vw || !vh) return;
    // object-fit: contain inside the frame (same as the export's scale+pad).
    const s = Math.min(W / vw, H / vh);
    const dw = vw * s;
    const dh = vh * s;
    ctx.save();
    ctx.filter = `blur(${Math.max(4, Math.round(W * 0.012))}px)`;
    ctx.drawImage(media, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
    void rect;
  };
}

/** New preset id for user copies. */
export const newPresetId = () => 'user-' + Math.random().toString(36).slice(2, 9);

/** Boxes (frame px) of a stacked caption's lines, from the renderer's own layout. */
export function lineBoxes(c: Caption, W: number, H: number) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  return (c.lines ?? []).map((l) => layoutLine(measureCtx!, l, W, H).box);
}

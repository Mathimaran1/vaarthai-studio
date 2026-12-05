// Browser side of the premium (canvas) caption renderer.
// The drawing code itself lives in shared/captionRenderer.ts and is the same
// code the Node export uses, with the same font files (/assets-fonts).

import { captionBounds, type RenderCaption } from '../../../shared/captionRenderer.ts';
import { PREMIUM_PRESETS, type Preset } from '../../../shared/premiumPresets.ts';
import type { Caption } from '../types';

export { PREMIUM_PRESETS };
export type { Preset };

let fontsPromise: Promise<void> | null = null;
let fontsLoaded = false;

/** Register every premium font with FontFace once; resolves when all are loaded. */
export function loadPremiumFonts(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  fontsPromise = (async () => {
    const r = await fetch('/assets-fonts/manifest.json');
    const list: { family: string; file: string }[] = await r.json();
    await Promise.all(list.map(async (f) => {
      const face = new FontFace(f.family, `url(/assets-fonts/${encodeURIComponent(f.file)})`);
      await face.load();
      document.fonts.add(face);
    }));
    fontsLoaded = true;
  })().catch((e) => {
    fontsPromise = null;
    throw e;
  });
  return fontsPromise;
}
export const premiumFontsLoaded = () => fontsLoaded;

/** Project caption -> renderer input (only for captions with a premium style). */
export function toRenderCaption(c: Caption): RenderCaption | null {
  const p = c.style.premium;
  if (!p) return null;
  return { id: c.id, text: c.text, start: c.start, end: c.end, x: c.x, y: c.y, maxWidth: c.maxWidth, align: c.style.align, words: c.words, preset: p };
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

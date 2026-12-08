// Canvas layer over the video frame that draws premium captions with the
// shared renderer (the export draws the very same pixels in Node).
// Selection handles and in-place editing stay in the DOM overlay above it.

import { useEffect, useRef, type RefObject } from 'react';
import { drawCaptions, type RenderCaption } from '../../../shared/captionRenderer.ts';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { isCanvasCaption, loadPremiumFonts, premiumFontsLoaded, toRenderCaption, videoBackdrop } from '../lib/premium';

export default function PremiumCanvas({ frameW, frameH, videoRef, imageUrl }: {
  frameW: number; frameH: number; videoRef: RefObject<HTMLVideoElement | null>; imageUrl?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    void loadPremiumFonts().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!imageUrl) {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.src = imageUrl;
    imgRef.current = img;
  }, [imageUrl]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(frameW * dpr);
    canvas.height = Math.round(frameH * dpr);
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let last = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!premiumFontsLoaded()) return; // wait for fonts so the first frame is already correct
      const p = useProjectStore.getState().project;
      const ed = useEditor.getState();
      if (!p) return;
      const t = ed.time;
      const editing = ed.editingId;
      const caps: RenderCaption[] = [];
      for (const c of p.captions) {
        if (c.id === editing || !isCanvasCaption(c) || t < c.start || t >= c.end) continue;
        const rc = toRenderCaption(c);
        if (rc) caps.push(rc);
      }
      // Skip redraws when nothing that affects the picture changed (paused, same frame).
      const key = ed.playing || caps.some((c) => c.preset.box?.frost) ? `${Math.random()}` : `${t}|${ed.playing}|${frameW}|${frameH}|${JSON.stringify(caps)}`;
      if (key === last) return;
      last = key;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, frameW, frameH);
      if (!caps.length || p.tracks?.captions?.hidden) return;
      drawCaptions(ctx, caps, t, frameW, frameH, { allLines: !ed.playing, backdrop: videoBackdrop(imgRef.current ?? videoRef.current, frameW, frameH) });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [frameW, frameH, videoRef]);

  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ width: frameW, height: frameH }} />;
}

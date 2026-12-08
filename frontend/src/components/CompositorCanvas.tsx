// The preview frame: the shared compositor (same code as the export) drawing
// main video, overlays, text layers, effects, transitions and premium captions.
// Lower resolution while playing, full resolution when paused.

import { useEffect, useRef } from 'react';
import { drawFrame } from '../../../shared/compositor.ts';
import type { CanvasLike } from '../../../shared/fx.ts';
import { loadPremiumFonts, premiumFontsLoaded } from '../lib/premium';
import { buildScene, SourcePool } from '../lib/previewSources';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { Project } from '../types';

const makeCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c as unknown as CanvasLike;
};

export default function CompositorCanvas({ frameW, frameH }: { frameW: number; frameH: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pool = useRef(new SourcePool());

  useEffect(() => {
    void loadPremiumFonts().catch(() => undefined);
    const p = pool.current;
    return () => p.stopAll();
  }, []);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let lastProject: Project | null = null;
    let scene = null as ReturnType<typeof buildScene> | null;
    let lastKey = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const p = useProjectStore.getState().project;
      if (!p) return;
      const ed = useEditor.getState();
      if (p !== lastProject) {
        lastProject = p;
        pool.current.setMedia(p, useSettings.getState().previewQuality);
      }
      scene = { ...buildScene(p, ed.editingId, ed.pickKey), allLines: !ed.playing };
      pool.current.sync(p, scene, ed.time, ed.playing);
      // Resolution: full device pixels when paused. While playing, cap the long side at 720 px to stay smooth,
      // but never shrink a small preview (that made captions and video look mushy).
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const q = ed.playing ? Math.min(dpr, Math.max(0.6, 720 / Math.max(frameW, frameH))) : dpr;
      const W = Math.max(2, Math.round(frameW * q));
      const H = Math.max(2, Math.round(frameH * q));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
        lastKey = '';
      }
      // While paused, redraw only when something changed (or media is still loading).
      const key = `${ed.time}|${ed.playing}|${W}|${premiumFontsLoaded()}|${ed.editingId}|${ed.pickKey}`;
      if (!ed.playing && key === lastKey && p === lastProject && (performance.now() % 500) > 40) return;
      lastKey = key;
      drawFrame(canvas as unknown as CanvasLike, scene, ed.time, W, H, pool.current.env(makeCanvas));
      void ctx;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [frameW, frameH]);

  return <canvas ref={ref} aria-label="Video preview" className="absolute inset-0" style={{ width: frameW, height: frameH }} />;
}

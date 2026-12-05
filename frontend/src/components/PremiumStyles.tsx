// Premium styles grid: each tile loops the sample caption through the real
// canvas renderer (same code as the export). Click = apply to the selected
// caption; "⋯" = Apply to all, Set as default, Duplicate and edit.

import { useEffect, useRef, useState } from 'react';
import { drawCaptions, type RenderCaption } from '../../../shared/captionRenderer.ts';
import type { Preset } from '../../../shared/premiumPresets.ts';
import { loadPremiumFonts, newPresetId, premiumFontsLoaded } from '../lib/premium';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { allPremium, useSettings } from '../store/settingsStore';

const SAMPLE = 'Naan content sales-la work panren';
const LOOP = 3.4; // seconds

function sampleCaption(p: Preset): RenderCaption {
  const words = SAMPLE.split(' ').map((t, k) => ({ text: t, start: 0.3 + k * 0.5, end: 0.8 + k * 0.5, emphasis: k === 2 }));
  return { id: p.id, text: SAMPLE, start: 0.1, end: 3.25, x: 0.5, y: 0.56, maxWidth: 0.9, words, preset: p };
}

function Tile({ preset, on, onClick, onMenu }: { preset: Preset; on: boolean; onClick: () => void; onMenu: (e: React.MouseEvent) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    const canvas = ref.current!;
    const W = canvas.clientWidth || 160;
    const H = canvas.clientHeight || 100;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d')!;
    const cap = sampleCaption(preset);
    const t0 = performance.now();
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!premiumFontsLoaded()) return;
      // Still frame (all words shown, one highlighted) unless hovered: animate on hover only.
      const t = hover ? ((performance.now() - t0) / 1000) % LOOP : 1.6;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, preset.tileBg || '#2a2a32');
      g.addColorStop(1, '#141418');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      drawCaptions(ctx, [cap], t, W, H);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [preset, hover]);
  return (
    <div className="relative group" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" onClick={onClick} onContextMenu={onMenu} aria-pressed={on} title={`${preset.name}: click to apply, right-click for more`}
        className={`block w-full rounded-lg overflow-hidden ${on ? 'ring-2 ring-mint' : 'hover:ring-1 hover:ring-[#3a3a42]'}`}>
        <canvas ref={ref} aria-hidden="true" className="block w-full h-[100px]" />
      </button>
      <span className="pointer-events-none absolute left-1.5 bottom-1 text-[10px] text-white/90 bg-black/50 px-1 rounded">{preset.name}</span>
      <button type="button" aria-label={`More options for ${preset.name}`} onClick={onMenu}
        className="absolute right-1 top-1 w-6 h-6 rounded bg-black/50 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center text-sm leading-none">⋯</button>
    </div>
  );
}

export default function PremiumStyles() {
  const selection = useEditor((s) => s.selection);
  const toast = useEditor((s) => s.toast);
  const set = useEditor((s) => s.set);
  const cap = useProjectStore((s) => (selection?.kind === 'caption' ? s.project?.captions.find((c) => c.id === selection.id) : undefined));
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const { userPremium, defaultPremium, setDefaultPremium, saveUserPremium, deleteUserPremium } = useSettings();
  const presets = allPremium(userPremium);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    void loadPremiumFonts().catch(() => toast({ kind: 'error', text: 'Premium fonts could not load. Is the backend running?' }));
  }, [toast]);

  const apply = (p: Preset) => {
    if (!cap) return toast({ kind: 'info', text: 'Select a caption first, or use ⋯ → Apply to all.' });
    updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: structuredClone(p) } }));
  };
  const openMenu = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ id, x: e.type === 'contextmenu' ? e.clientX : r.right - 170, y: e.type === 'contextmenu' ? e.clientY : r.bottom + 4 });
  };
  const preset = menu ? presets.find((p) => p.id === menu.id) : undefined;
  const isUser = !!preset && userPremium.some((p) => p.id === preset.id);

  const items: [string, () => void][] = preset ? [
    ['Apply to all', () => {
      update((q) => ({ ...q, captions: q.captions.map((c) => ({ ...c, style: { ...c.style, premium: structuredClone(preset) } })) }));
      toast({ kind: 'success', text: `“${preset.name}” applied to all captions` });
    }],
    defaultPremium === preset.id
      ? ['Stop using as default', () => setDefaultPremium(null)]
      : ['Set as default', () => { setDefaultPremium(preset.id); toast({ kind: 'success', text: `New captions will use “${preset.name}”` }); }],
    ['Duplicate and edit', () => {
      if (!cap) return toast({ kind: 'info', text: 'Select a caption first: the copy opens on it in the properties panel.' });
      const copy: Preset = { ...structuredClone(preset), id: newPresetId(), name: `${preset.name} copy` };
      saveUserPremium(copy);
      updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: structuredClone(copy) } }));
      set({ propsTab: 'text' });
      toast({ kind: 'success', text: `Editing “${copy.name}” in the properties panel` });
    }],
    ...(isUser ? [['Delete style', () => deleteUserPremium(preset.id)] as [string, () => void]] : []),
  ] : [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h3 className="m-0 text-[13px] font-semibold">Premium</h3>
        <span className="text-faint text-xs">Hover to preview · same in export</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {presets.map((p) => (
          <Tile key={p.id} preset={p} on={cap?.style.premium?.id === p.id} onClick={() => apply(p)} onMenu={(e) => openMenu(p.id, e)} />
        ))}
      </div>
      {cap?.style.premium && (
        <button type="button" className="btn-secondary h-8 text-xs" onClick={() => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: undefined } }))}>
          Use a simple style instead
        </button>
      )}
      {menu && preset && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" className="fixed z-50 w-[170px] bg-raised rounded-lg p-1 shadow-xl" style={{ left: Math.min(menu.x, window.innerWidth - 180), top: Math.min(menu.y, window.innerHeight - 160) }}>
            {items.map(([label, run]) => (
              <button key={label} role="menuitem" type="button" onClick={() => { run(); setMenu(null); }}
                className="w-full h-8 px-2 rounded-md text-left text-[13px] text-ink hover:bg-hover">{label}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

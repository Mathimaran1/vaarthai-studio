// Premium styles grid: each tile loops the sample caption through the real
// canvas renderer (same code as the export). Click = apply to the selected
// caption; "⋯" = Apply to all, Set as default, Duplicate and edit.

import { useEffect, useRef, useState } from 'react';
import { drawCaptions, type RenderCaption } from '../../../shared/captionRenderer.ts';
import { styleGroup, type Preset } from '../../../shared/premiumPresets.ts';
import { loadPremiumFonts, newPresetId, premiumFontsLoaded } from '../lib/premium';
import { isStacked, restyleCaptions, unstack, unstackNote } from '../lib/stackStyle';
import { alphaBBox, drawContain, type Box } from '../lib/thumbFit';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { allPremium, useSettings } from '../store/settingsStore';

const SAMPLE = 'Naan work panren';
const LOOP = 3.4; // seconds
const VW = 360;
const VH = 640;

function sampleCaption(p: Preset): RenderCaption {
  const words = SAMPLE.split(' ').map((t, k) => ({ text: t, start: 0.3 + k * 0.5, end: 0.8 + k * 0.5, emphasis: k === 1 }));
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
    // Render into a virtual 9:16 frame, then fit (contain) the drawn area into the tile with padding.
    const off = document.createElement('canvas');
    off.width = VW;
    off.height = VH;
    const octx = off.getContext('2d', { willReadFrequently: true })!;
    let box: Box | null = null;
    const t0 = performance.now();
    let raf = 0;
    const draw = () => {
      // Idle tiles are drawn once; only a hovered tile (or one still waiting for fonts) keeps redrawing.
      if (!premiumFontsLoaded()) { raf = requestAnimationFrame(draw); return; }
      if (hover) raf = requestAnimationFrame(draw);
      if (!box) {
        octx.clearRect(0, 0, VW, VH);
        drawCaptions(octx, [cap], 1.6, VW, VH);
        const b = alphaBBox(off);
        if (!b) return;
        const m = Math.round(Math.max(b.w, b.h) * 0.08); // room for animation overshoot
        box = { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 };
      }
      // Still frame (all words shown, one highlighted) unless hovered: animate on hover only.
      const t = hover ? ((performance.now() - t0) / 1000) % LOOP : 1.6;
      octx.clearRect(0, 0, VW, VH);
      drawCaptions(octx, [cap], t, VW, VH);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1a1a1f';
      ctx.fillRect(0, 0, W, H);
      drawContain(ctx, off, box, W, H, 10);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [preset, hover]);
  return (
    <div className="relative group flex flex-col gap-1 min-w-0" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" onClick={onClick} onContextMenu={onMenu} aria-pressed={on} title={`${preset.name}: click to apply, right-click for more`}
        className={`block w-full rounded-lg overflow-hidden border ${on ? 'border-mint' : 'border-line hover:border-line3'}`}>
        <canvas ref={ref} aria-hidden="true" className="block w-full h-[72px]" />
      </button>
      <span className="text-xs text-muted truncate" title={preset.name}>{preset.name}</span>
      <button type="button" aria-label={`More options for ${preset.name}`} title={`More options for ${preset.name}`} onClick={onMenu}
        className="absolute right-1 top-1 w-8 h-8 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 flex items-center justify-center text-sm leading-none">⋯</button>
    </div>
  );
}

export default function PremiumStyles({ group }: { group: string }) {
  const selection = useEditor((s) => s.selection);
  const toast = useEditor((s) => s.toast);
  const set = useEditor((s) => s.set);
  const cap = useProjectStore((s) => (selection?.kind === 'caption' ? s.project?.captions.find((c) => c.id === selection.id) : undefined));
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const { userPremium, defaultPremium, setDefaultPremium, saveUserPremium, deleteUserPremium } = useSettings();
  const presets = allPremium(userPremium);
  const mine = new Set(userPremium.map((p) => p.id));
  const shown = presets.filter((p) => group === 'All' || (group === 'Mine' ? mine.has(p.id) : !mine.has(p.id) && styleGroup(p) === group));
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    void loadPremiumFonts().catch(() => toast({ kind: 'error', text: 'Premium fonts could not load. Is the backend running?' }));
  }, [toast]);

  const apply = (p: Preset) => {
    if (!cap) return toast({ kind: 'info', text: 'Select a caption first, or use ⋯ → Apply to all.' });
    const was = isStacked(cap);
    updateCaption(cap.id, (c) => { const u = unstack(c); return { ...u, style: { ...u.style, premium: structuredClone(p) } }; });
    if (was) toast({ kind: 'success', text: `“${p.name}” applied${unstackNote(1)}` });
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
      let n = 0;
      update((q) => { const r = restyleCaptions(q, 'all', (c) => ({ ...c, style: { ...c.style, premium: structuredClone(preset) } })); n = r.unstacked; return r.project; });
      toast({ kind: 'success', text: `“${preset.name}” applied to all captions${unstackNote(n)}` });
    }],
    defaultPremium === preset.id
      ? ['Stop using as default', () => setDefaultPremium(null)]
      : ['Set as default', () => { setDefaultPremium(preset.id); toast({ kind: 'success', text: `New captions will use “${preset.name}”` }); }],
    ['Duplicate and edit', () => {
      if (!cap) return toast({ kind: 'info', text: 'Select a caption first: the copy opens on it in the properties panel.' });
      const copy: Preset = { ...structuredClone(preset), id: newPresetId(), name: `${preset.name} copy` };
      saveUserPremium(copy);
      updateCaption(cap.id, (c) => { const u = unstack(c); return { ...u, style: { ...u.style, premium: structuredClone(copy) } }; });
      set({ propsTab: 'text' });
      toast({ kind: 'success', text: `Editing “${copy.name}” in the properties panel` });
    }],
    ...(isUser ? [['Delete style', () => deleteUserPremium(preset.id)] as [string, () => void]] : []),
  ] : [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h3 className="m-0 text-[13px] font-semibold">{group === 'All' ? 'All styles' : group}</h3>
        <span className="text-faint text-xs">Hover to preview · same in export</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {shown.map((p) => (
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

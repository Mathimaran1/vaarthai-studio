// Left-panel tools: Styles (presets), Animate, Audio (music clips).

import { useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { allPresets, useSettings } from '../store/settingsStore';
import { importFiles } from '../lib/editorActions';
import { ANIMATIONS, DEPRECATED_PRESETS, PRESET_FILTERS, PRESET_TAGS, applyPreset } from '../lib/presets';
import { clipDur } from '../lib/projectOps';
import { isStacked, restyleCaptions, unstack, unstackNote } from '../lib/stackStyle';
import { formatShort } from '../lib/time';
import type { Animation, CaptionStyle } from '../types';
import { captionTextStyle } from './CaptionOverlay';
import PremiumStyles from './PremiumStyles';
import StackLooks from './StackLooks';
import { FitBox, Help, Icons } from './ui';
import SliderField from './SliderField';

function useSelectedCaption() {
  const selection = useEditor((s) => s.selection);
  return useProjectStore((s) => (selection?.kind === 'caption' ? s.project?.captions.find((c) => c.id === selection.id) : undefined));
}

export function StylesPanel() {
  const cap = useSelectedCaption();
  const view = useEditor((s) => s.stylesView);
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const { userPresets, deletePreset, defaults, setDefaults, savePreset } = useSettings();
  const toast = useEditor((s) => s.toast);
  const presets = allPresets(userPresets);
  const [menu, setMenu] = useState<{ name: string; x: number; y: number } | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof PRESET_FILTERS)[number]>('All');
  const shown = Object.entries(presets).filter(([name]) => !DEPRECATED_PRESETS.has(name) || name in userPresets || name === cap?.style.preset).filter(([name]) =>
    filter === 'All' ? true : filter === 'Mine' ? name in userPresets : (PRESET_TAGS[name] || []).includes(filter));

  const applyOne = (name: string, p: CaptionStyle) => {
    if (!cap) {
      toast({ kind: 'info', text: 'Select a caption first, or use ⋯ → Apply to all.' });
      return;
    }
    const was = isStacked(cap);
    updateCaption(cap.id, (c) => { const u = unstack(c); return { ...u, style: { ...applyPreset(u.style, p, name), premium: undefined } }; });
    if (was) toast({ kind: 'success', text: `“${name}” applied${unstackNote(1)}` });
  };
  const applyAll = (name: string, p: CaptionStyle) => {
    let n = 0;
    update((q) => { const r = restyleCaptions(q, 'all', (c) => ({ ...c, style: applyPreset(c.style, p, name) })); n = r.unstacked; return r.project; });
    toast({ kind: 'success', text: `“${name}” applied to all captions${unstackNote(n)}` });
  };
  const openMenu = (name: string, e: React.MouseEvent) => {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ name, x: e.type === 'contextmenu' ? e.clientX : r.right - 150, y: e.type === 'contextmenu' ? e.clientY : r.bottom + 4 });
  };

  return (
    <div className="p-3 flex flex-col gap-2">
      {view === 'Stacked' ? <StackLooks /> : view !== 'Simple' ? <PremiumStyles group={view} /> : <>
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-sm font-semibold">Simple styles</h2>
        <span className="text-faint text-xs">{cap ? 'Click to apply' : 'Select a caption'}</span>
      </div>
      <div role="group" aria-label="Style categories" className="flex gap-1 overflow-x-auto pb-0.5 -mx-0.5 px-0.5 [scrollbar-width:none]">
        {PRESET_FILTERS.filter((f) => f !== 'Mine' || Object.keys(userPresets).length).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={`h-7 px-2.5 rounded-full text-xs whitespace-nowrap shrink-0 ${filter === f ? 'bg-mint text-bg font-semibold' : 'bg-field text-muted hover:text-ink hover:bg-hover'}`}>{f}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {shown.map(([name, p]) => {
          const on = cap?.style.preset === name;
          return (
            <div key={name} className="relative group flex flex-col gap-1 min-w-0">
              <button type="button" onClick={() => applyOne(name, p)} onContextMenu={(e) => openMenu(name, e)}
                title={`${name}${defaults.preset === name ? ' (default)' : ''}: click to apply, right-click for more`}
                className={`w-full h-[72px] rounded-lg bg-[#1a1a1f] border overflow-hidden ${on ? 'border-mint' : 'border-line hover:border-line3'}`}>
                <FitBox pad={10}>
                  <span style={{ ...captionTextStyle({ id: '', text: '', start: 0, end: 1, x: 0, y: 0, maxWidth: 1, script: 'tanglish', style: p }, 0.3), whiteSpace: 'nowrap' }}>
                    Naan <span style={{ background: p.highlightColor, color: '#0e0e11', textShadow: 'none', borderRadius: '0.16em', padding: '0 0.15em' }}>work</span>
                  </span>
                </FitBox>
              </button>
              <span className="text-xs text-muted truncate" title={name}>{name}{defaults.preset === name ? ' ★' : ''}</span>
              <button type="button" aria-label={`More options for ${name}`} title={`More options for ${name}`} onClick={(e) => openMenu(name, e)}
                className="absolute right-1 top-1 w-8 h-8 rounded-md bg-black/60 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 flex items-center justify-center text-sm leading-none">⋯</button>
            </div>
          );
        })}
        {(filter === 'All' || filter === 'Mine') && (naming === null ? (
          <button type="button" disabled={!cap} title={cap ? 'Save the selected caption’s style' : 'Select a caption to save its style'}
            onClick={() => setNaming('My style')}
            className="h-[72px] rounded-lg bg-raised hover:bg-hover text-muted text-xs flex flex-col items-center justify-center gap-1">
            <Icons.Plus size={16} />Save style
          </button>
        ) : (
          <form className="h-[72px] rounded-lg bg-raised p-1.5 flex flex-col gap-1" onSubmit={(e) => {
            e.preventDefault();
            const n = naming.trim();
            if (n && cap) {
              savePreset(n, cap.style);
              updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, preset: n } }));
              toast({ kind: 'success', text: `Saved style “${n}”` });
            }
            setNaming(null);
          }}>
            <label className="sr-only" htmlFor="style-name">Style name</label>
            <input id="style-name" autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onBlur={() => setTimeout(() => setNaming(null), 150)} className="field h-7" />
            <button type="submit" className="btn-primary h-7 text-xs">Save</button>
          </form>
        ))}
      </div>
      </>}
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" className="fixed z-50 w-[150px] bg-raised rounded-lg p-1 shadow-xl" style={{ left: Math.min(menu.x, window.innerWidth - 160), top: menu.y }}>
            {[
              ['Apply to all', () => applyAll(menu.name, presets[menu.name])],
              ...(defaults.preset !== menu.name ? [['Set as default', () => { setDefaults({ preset: menu.name }); toast({ kind: 'success', text: `“${menu.name}” is the default for new captions` }); }] as const] : []),
              ...(menu.name in userPresets ? [['Delete style', () => deletePreset(menu.name)] as const] : []),
            ].map(([label, run]) => (
              <button key={label as string} role="menuitem" type="button" onClick={() => { (run as () => void)(); setMenu(null); }}
                className="w-full h-8 px-2 rounded-md text-left text-[13px] text-ink hover:bg-hover">{label as string}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function AnimatePanel() {
  const cap = useSelectedCaption();
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const toast = useEditor((s) => s.toast);
  const desc: Record<Animation, string> = {
    none: 'Caption appears instantly',
    pop: 'Quick zoom in when it appears',
    bounce: 'Springy zoom with overshoot',
    fade: 'Fades in and out',
    typewriter: 'Words appear one by one',
  };
  return (
    <div className="p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold">Caption entrance</h2>
        <Help text="Use: the selected caption. All: every caption. Per-line and exit animations are in Properties → Animate." />
      </div>
      {!cap && <p className="m-0 text-faint text-xs">Select a caption to use one on it.</p>}
      {ANIMATIONS.map((a) => {
        const on = cap?.style.animation === a.id;
        return (
          <div key={a.id} className={`flex items-center gap-2 p-2.5 rounded-lg ${on ? 'bg-sel ring-1 ring-mint/70' : 'bg-raised'}`}>
            <div className="flex-1 flex flex-col gap-0.5">
              <span className="font-semibold">{a.label}</span>
              <span className="text-faint text-xs">{desc[a.id]}</span>
            </div>
            {cap && (
              <button type="button" aria-pressed={on} className={on ? 'btn-primary h-8 px-3 text-xs' : 'btn-soft h-8 px-3 text-xs font-normal'}
                onClick={() => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, animation: a.id } }))}>{on ? 'Using' : 'Use'}</button>
            )}
            <button type="button" className="btn-soft h-8 px-3 text-xs font-normal"
              onClick={() => { update((p) => ({ ...p, captions: p.captions.map((c) => ({ ...c, style: { ...c.style, animation: a.id } })) })); toast({ kind: 'success', text: `${a.label} applied to all captions` }); }}>All</button>
          </div>
        );
      })}
    </div>
  );
}

export function AudioPanel() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const select = useEditor((s) => s.select);
  const previewQuality = useSettings((s) => s.previewQuality);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="p-3 pb-0 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold">Music in this video</h2>
        <Help text="Music plays under your video. Keep it around 20–30% so speech stays clear. It is not used for captions." />
        <span className="flex-1" />
        <button type="button" className="btn-primary h-8 px-3 text-xs" onClick={() => fileRef.current?.click()}><Icons.Plus size={14} strokeWidth={2.6} />Add music</button>
        <input ref={fileRef} type="file" multiple accept="audio/*" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; void importFiles(f, 'music', previewQuality); }} />
      </div>
      {project.musicTrack.length === 0 && <p className="m-0 text-faint text-xs">No music yet.</p>}
      {project.musicTrack.map((c) => {
        const m = project.media.find((x) => x.id === c.mediaId);
        return (
          <div key={c.id} className="bg-raised rounded-lg p-2.5 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <button type="button" className="flex-1 text-left truncate text-ink" onClick={() => select({ kind: 'music', id: c.id })}>{m?.name}</button>
              <span className="text-faint text-xs tabular-nums">{formatShort(c.trackStart)} · {formatShort(clipDur(c))}</span>
              <button type="button" aria-label={`Remove ${m?.name}`} className="w-8 h-8 rounded-md text-[#ffb4b4] hover:bg-sel flex items-center justify-center"
                onClick={() => update((p) => ({ ...p, musicTrack: p.musicTrack.filter((x) => x.id !== c.id) }))}><Icons.Trash size={15} /></button>
            </div>
            <SliderField label={`${m?.name ?? 'Music'} volume`} text={<Icons.Volume size={15} />} textClass="text-muted shrink-0" min={0} max={1.5} step={0.05} unit="%" scale={100}
              value={c.volume} onChange={(v) => update((p) => ({ ...p, musicTrack: p.musicTrack.map((x) => (x.id === c.id ? { ...x, volume: v } : x)) }))} />
          </div>
        );
      })}
    </div>
  );
}

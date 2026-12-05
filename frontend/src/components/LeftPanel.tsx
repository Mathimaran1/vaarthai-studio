// Left tool panel (CapCut-style): one scrollable row of icon tabs across the top,
// a pill segmented control for Media / Captions views, content below.

import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useEditor, type LeftPanel as Tab, type MediaView } from '../store/editorStore';
import { allPresets, defaultCaptionStyle, useSettings } from '../store/settingsStore';
import { addCaptionAtPlayhead } from '../lib/editorActions';
import { useProjectStore } from '../store/projectStore';
import { DEPRECATED_PRESETS, applyPreset } from '../lib/presets';
import CaptionsPanel, { CAPTION_VIEWS } from './CaptionsPanel';
import { captionTextStyle } from './CaptionOverlay';
import MediaPanel from './MediaPanel';
import { AnimatePanel, AudioPanel, StylesPanel } from './StylePanels';
import { BrollPanel, EffectsPanel, LayoutsPanel, SoundsPanel, TemplatesSection } from './StoryPanels';
import { FitBox, Icons } from './ui';

type IconC = (p: { size?: number; strokeWidth?: number }) => ReactElement;
const TABS: { id: Tab; label: string; Icon: IconC }[] = [
  { id: 'media', label: 'Media', Icon: Icons.Media },
  { id: 'audio', label: 'Audio', Icon: Icons.Audio },
  { id: 'text', label: 'Text', Icon: Icons.Text },
  { id: 'captions', label: 'Captions', Icon: Icons.Captions },
  { id: 'styles', label: 'Styles', Icon: Icons.Styles },
  { id: 'layouts', label: 'Layouts', Icon: Icons.Layout },
  { id: 'effects', label: 'Effects', Icon: Icons.Sparkle },
  { id: 'sounds', label: 'Sounds', Icon: Icons.Volume },
  { id: 'animate', label: 'Animate', Icon: Icons.Animate },
  { id: 'settings', label: 'Settings', Icon: Icons.Settings },
];

/** Short pill labels (full name is the tooltip / accessible name). */
const SHORT: Record<string, string> = { auto: 'Auto', local: 'Local', paste: 'Script', list: 'List' };

const MEDIA_VIEWS: [MediaView, string][] = [['import', 'Import'], ['videos', 'Videos'], ['photos', 'Photos'], ['music', 'Music'], ['broll', 'B-roll']];

export default function LeftPanel() {
  const panel = useEditor((s) => s.panel);
  const captionsTab = useEditor((s) => s.captionsTab);
  const mediaView = useEditor((s) => s.mediaView);
  const set = useEditor((s) => s.set);
  const navRef = useRef<HTMLElement>(null);

  // Keep the active tab in view inside the scrollable tab row.
  useLayoutEffect(() => {
    const btn = navRef.current?.querySelector<HTMLElement>(`[data-tab="${panel}"]`);
    btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [panel]);

  // Mouse wheel scrolls the tab row sideways.
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Edge fades + arrow buttons show when more tabs are hidden to either side.
  const [edges, setEdges] = useState({ l: false, r: false });
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const upd = () => setEdges({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', upd); ro.disconnect(); };
  }, []);
  const scrollTabs = (dir: 1 | -1) => navRef.current?.scrollBy({ left: dir * 192, behavior: 'smooth' });

  const sub: { items: [string, string][]; value: string; pick: (v: string) => void } | null =
    panel === 'captions' ? { items: CAPTION_VIEWS, value: captionsTab, pick: (v) => set({ captionsTab: v as typeof captionsTab }) }
      : panel === 'media' ? { items: MEDIA_VIEWS, value: mediaView, pick: (v) => set({ mediaView: v as MediaView }) }
        : null;

  return (
    <div className="h-full flex flex-col bg-panel min-w-0">
      <div className="relative shrink-0 border-b border-line">
      {edges.l && (
        <button type="button" aria-label="Scroll tabs left" title="More tabs" onClick={() => scrollTabs(-1)}
          className="absolute left-0 top-0 bottom-0 z-10 w-14 pl-3 flex items-center justify-start text-muted hover:text-ink bg-gradient-to-r from-panel via-panel to-transparent rounded-none">‹</button>
      )}
      {edges.r && (
        <button type="button" aria-label="Scroll tabs right" title="More tabs" onClick={() => scrollTabs(1)}
          className="absolute right-0 top-0 bottom-0 z-10 w-14 pr-3 flex items-center justify-end text-muted hover:text-ink bg-gradient-to-l from-panel via-panel to-transparent rounded-none">›</button>
      )}
      <nav ref={navRef} aria-label="Tools" className="no-scrollbar flex h-14 overflow-x-auto overflow-y-hidden">
        {TABS.map(({ id, label, Icon }) => {
          const on = panel === id;
          return (
            <button key={id} data-tab={id} type="button" aria-pressed={on} title={label}
              onClick={() => set({ panel: id })}
              className={`relative shrink-0 w-16 h-full flex flex-col items-center justify-center gap-1 text-[11px] leading-none rounded-none ${on ? 'text-mint' : 'text-muted hover:text-ink'}`}>
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {on && <span aria-hidden="true" className="absolute left-3 right-3 bottom-0 h-0.5 rounded bg-mint" />}
            </button>
          );
        })}
      </nav>
      </div>
      {sub && (
        <div role="tablist" aria-label={`${panel} views`} className="shrink-0 px-3 pt-3">
          <div className="flex p-1 gap-1 rounded-lg bg-[#111114] border border-line">
            {sub.items.map(([id, label]) => (
              <button key={id} role="tab" type="button" aria-selected={sub.value === id} aria-label={label} title={label} onClick={() => sub.pick(id)}
                className={`flex-1 min-w-0 h-7 px-2 rounded-md text-xs truncate ${sub.value === id ? 'bg-hover text-mint font-semibold' : 'text-muted hover:text-ink'}`}>{SHORT[id] ?? label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-1 min-h-0">
        {/* Keyed by view so every view opens scrolled to the top. */}
        <div key={`${panel}:${sub?.value ?? ''}`} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden" role="tabpanel">
          {panel === 'media' && (mediaView === 'broll' ? <BrollPanel /> : <MediaPanel />)}
          {panel === 'audio' && <AudioPanel />}
          {panel === 'text' && <TextPanel />}
          {panel === 'captions' && <CaptionsPanel />}
          {panel === 'styles' && <StylesPanel />}
          {panel === 'layouts' && <LayoutsPanel />}
          {panel === 'effects' && <EffectsPanel />}
          {panel === 'sounds' && <SoundsPanel />}
          {panel === 'animate' && <AnimatePanel />}
          {panel === 'settings' && <QuickSettings />}
        </div>
      </div>
    </div>
  );
}

/** Text: add a single text caption at the playhead, optionally in a preset style. */
function TextPanel() {
  const userPresets = useSettings((s) => s.userPresets);
  const presets = allPresets(userPresets);
  const selection = useEditor((s) => s.selection);
  const selected = useProjectStore((s) => (selection?.kind === 'caption' ? s.project?.captions.find((c) => c.id === selection.id) : undefined));
  const updateCaption = useProjectStore((s) => s.updateCaption);

  const addWith = (name: string) => {
    const p = useProjectStore.getState().project!;
    const base = defaultCaptionStyle(p.ratio);
    const style = { ...applyPreset(base, presets[name], name), size: Math.round((presets[name].size * base.size) / (presets[base.preset || 'Bold']?.size || base.size)) };
    addCaptionAtPlayhead(style, 'Your text here');
  };
  // With a caption selected, a style tile restyles it (like CapCut); otherwise it adds new text.
  const pick = (name: string) => {
    if (selected) updateCaption(selected.id, (c) => ({ ...c, style: applyPreset(c.style, presets[name], name) }));
    else addWith(name);
  };

  return (
    <div className="p-3 flex flex-col gap-4">
      <p className="m-0 text-faint text-xs truncate" title="Click to add at the playhead, or drag onto the timeline">Click to add at the playhead, or drag onto the timeline</p>
      <button type="button" className="btn-primary h-8 text-xs" onClick={() => addCaptionAtPlayhead()}><Icons.Plus size={13} strokeWidth={2.6} />Add new text</button>
      <TemplatesSection />
      <section className="flex flex-col gap-2">
        <h3 className="sec-head">{selected ? 'Caption styles · apply to selected' : 'Caption styles'}</h3>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(presets).filter(([name]) => !DEPRECATED_PRESETS.has(name) || name === selected?.style.preset).map(([name, st]) => {
            const on = selected?.style.preset === name;
            return (
              <button key={name} type="button" aria-pressed={selected ? on : undefined} onClick={() => pick(name)}
                title={selected ? `Apply ${name} to the selected text` : `Add text in ${name} style`}
                className="group flex flex-col gap-1 min-w-0 text-left">
                <span className={`w-full h-16 rounded-lg bg-[#1a1a1f] border ${on ? 'border-mint' : 'border-line group-hover:border-line3'}`}>
                  <FitBox><span style={{ ...captionTextStyle({ id: '', text: '', start: 0, end: 1, x: 0, y: 0, maxWidth: 1, script: 'tanglish', style: st }, 0.3), whiteSpace: 'nowrap' }}>Your text</span></FitBox>
                </span>
                <span className="text-xs text-muted truncate w-full">{name}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function QuickSettings() {
  const s = useSettings();
  const set = useEditor((x) => x.set);
  const safe = useEditor((x) => x.safe);
  const snap = useEditor((x) => x.snap);
  return (
    <div className="p-3 flex flex-col gap-2 text-[13px]">
      <h2 className="m-0 text-sm font-semibold">Settings</h2>
      <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={snap} onChange={(e) => set({ snap: e.target.checked })} />Snap to centre and edges</label>
      <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={safe} onChange={(e) => set({ safe: e.target.checked })} />Always show safe zones</label>
      <label className="flex flex-col gap-1 text-muted text-xs">Preview quality (new uploads)
        <select className="h-8 rounded-md border border-line2 bg-field px-2" value={s.previewQuality} onChange={(e) => s.setPreviewQuality(Number(e.target.value) as 540)}>
          <option value={540}>540p (smooth)</option><option value={720}>720p</option><option value={0}>Original</option>
        </select>
      </label>
      <p className="m-0 text-muted text-xs leading-snug">Tanglish spelling: {s.spelling.zh === 'zh' ? 'Tamizh' : 'Tamil'} · {s.spelling.longVowel === 'double' ? 'Paadal' : 'Padal'} · {s.spelling.cha === 'ch' ? 'Cheyyalam' : 'Seyyalam'} · {s.spelling.verb}</p>
      <Link to="/settings" className="btn-soft h-9 text-xs no-underline font-normal">Open all settings (spelling, word list, defaults)</Link>
    </div>
  );
}

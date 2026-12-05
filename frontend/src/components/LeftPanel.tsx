// Left tool panel (CapCut-style): horizontal icon tabs across the top, a
// narrow sub-menu column on the left for Media / Captions, content on the right.

import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useEditor, type LeftPanel as Tab, type MediaView } from '../store/editorStore';
import { allPresets, defaultCaptionStyle, useSettings } from '../store/settingsStore';
import { addCaptionAtPlayhead } from '../lib/editorActions';
import { useProjectStore } from '../store/projectStore';
import { applyPreset } from '../lib/presets';
import { useViewport } from '../lib/useViewport';
import CaptionsPanel, { CAPTION_VIEWS } from './CaptionsPanel';
import { captionTextStyle } from './CaptionOverlay';
import MediaPanel from './MediaPanel';
import { AnimatePanel, AudioPanel, StylesPanel } from './StylePanels';
import { BrollPanel, EffectsPanel, LayoutsPanel, SoundsPanel, TemplatesSection } from './StoryPanels';
import { Icons } from './ui';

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

const MEDIA_VIEWS: [MediaView, string][] = [['import', 'Import'], ['videos', 'Videos'], ['photos', 'Photos'], ['music', 'Music'], ['broll', 'B-roll']];

export default function LeftPanel() {
  const panel = useEditor((s) => s.panel);
  const captionsTab = useEditor((s) => s.captionsTab);
  const mediaView = useEditor((s) => s.mediaView);
  const set = useEditor((s) => s.set);
  const { narrow } = useViewport();
  const navRef = useRef<HTMLElement>(null);
  const [navW, setNavW] = useState(400);
  const [moreOpen, setMoreOpen] = useState(false);

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setNavW(el.clientWidth));
    ro.observe(el);
    setNavW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Below 1440px: 5 tabs + "More". Labels only when every tab gets >= 56px.
  const visible = narrow ? TABS.slice(0, 5) : TABS;
  const overflow = narrow ? TABS.slice(5) : [];
  const slots = visible.length + (overflow.length ? 1 : 0);
  const iconOnly = navW / slots < 56;
  const hiddenActive = overflow.find((t) => t.id === panel);

  const sub: { items: [string, string][]; value: string; pick: (v: string) => void } | null =
    panel === 'captions' ? { items: CAPTION_VIEWS, value: captionsTab, pick: (v) => set({ captionsTab: v as typeof captionsTab }) }
      : panel === 'media' ? { items: MEDIA_VIEWS, value: mediaView, pick: (v) => set({ mediaView: v as MediaView }) }
        : null;

  const tabCls = (on: boolean) =>
    `relative flex-1 min-w-0 h-10 flex flex-col items-center justify-center gap-0.5 text-[10.5px] leading-none ${on ? 'text-mint' : 'text-muted hover:text-ink'}`;
  const underline = <span aria-hidden="true" className="absolute left-2 right-2 bottom-0 h-0.5 rounded bg-mint" />;

  return (
    <div className="h-full flex flex-col bg-panel min-w-0">
      <nav ref={navRef} aria-label="Tools" className="flex shrink-0 h-10 border-b border-line">
        {visible.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-pressed={panel === id} aria-label={label} title={label}
            onClick={() => set({ panel: id })} className={tabCls(panel === id)}>
            <Icon size={iconOnly ? 18 : 15} strokeWidth={1.8} />
            {!iconOnly && <span>{label}</span>}
            {panel === id && underline}
          </button>
        ))}
        {overflow.length > 0 && (
          <div className="relative flex-1 min-w-0 flex">
            <button type="button" aria-haspopup="menu" aria-expanded={moreOpen} title="More tools" onClick={() => setMoreOpen((v) => !v)}
              className={tabCls(!!hiddenActive)}>
              {hiddenActive ? <hiddenActive.Icon size={iconOnly ? 18 : 15} strokeWidth={1.8} /> : <span aria-hidden="true" className="text-base leading-none">⋯</span>}
              {!iconOnly && <span>{hiddenActive ? hiddenActive.label : 'More'} ▾</span>}
              {hiddenActive && underline}
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} />
                <div role="menu" className="absolute right-0 top-10 z-40 min-w-[150px] bg-raised rounded-lg p-1 shadow-xl">
                  {overflow.map(({ id, label, Icon }) => (
                    <button key={id} role="menuitem" type="button" onClick={() => { set({ panel: id }); setMoreOpen(false); }}
                      className={`w-full h-8 px-2 rounded-md flex items-center gap-2 text-[13px] ${panel === id ? 'text-mint' : 'text-ink'} hover:bg-hover`}>
                      <Icon size={15} strokeWidth={1.8} />{label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </nav>
      <div className="flex flex-1 min-h-0">
        {sub && (
          <div role="tablist" aria-orientation="vertical" aria-label={`${panel} views`} className="w-[96px] shrink-0 bg-[#131317] py-2 flex flex-col gap-1 overflow-y-auto">
            {sub.items.map(([id, label]) => (
              <button key={id} role="tab" type="button" aria-selected={sub.value === id} onClick={() => sub.pick(id)}
                className={`mx-1.5 px-2 py-1.5 rounded-md text-left text-xs leading-tight ${sub.value === id ? 'bg-hover text-mint font-semibold' : 'text-muted hover:text-ink hover:bg-raised'}`}>{label}</button>
            ))}
          </div>
        )}
        {/* Keyed by view so every view opens scrolled to the top. */}
        <div key={`${panel}:${sub?.value ?? ''}`} className="flex-1 min-w-0 overflow-y-auto" role="tabpanel">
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
    <div className="p-3 flex flex-col gap-2">
      <h2 className="m-0 text-sm font-semibold">{selected ? 'Change style' : 'Add text'}</h2>
      <p className="m-0 text-muted text-xs">{selected ? 'Click a style to apply it to the selected text.' : 'Click a style to add text at the playhead.'}</p>
      <button type="button" className="btn-primary h-9 text-xs" onClick={() => addCaptionAtPlayhead()}><Icons.Plus size={13} strokeWidth={2.6} />Add new text</button>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(presets).map(([name, st]) => {
          const on = selected?.style.preset === name;
          return (
            <button key={name} type="button" aria-pressed={selected ? on : undefined} onClick={() => pick(name)}
              title={selected ? `Apply ${name} to the selected text` : `Add text in ${name} style`}
              className={`h-16 rounded-lg checker flex items-center justify-center overflow-hidden ${on ? 'ring-2 ring-mint' : 'hover:ring-1 hover:ring-[#3a3a42]'}`}>
              <span style={{ ...captionTextStyle({ id: '', text: '', start: 0, end: 1, x: 0, y: 0, maxWidth: 1, script: 'tanglish', style: st }, 0.3) }}>{name}</span>
            </button>
          );
        })}
      </div>
      <p className="m-0 text-faint text-xs">Double-click text on the video to type.</p>
      <div className="h-px bg-line my-2" />
      <TemplatesSection />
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

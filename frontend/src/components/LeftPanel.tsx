// Left tool panel: 7 tabs (icon + label) across the top, each with its own pill row of views.
// Media holds Import / Videos / Photos / B-roll / Music (+ music on the timeline) / Sounds;
// Effects holds Effects / Animate / Behind person. Every older panel id still opens its view.

import { type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useEditor, type LeftPanel as Panel, type MediaView } from '../store/editorStore';
import { allPresets, defaultCaptionStyle, useSettings } from '../store/settingsStore';
import { addCaptionAtPlayhead } from '../lib/editorActions';
import { useProjectStore } from '../store/projectStore';
import { DEPRECATED_PRESETS, applyPreset } from '../lib/presets';
import BehindPersonPanel from './BehindPersonPanel';
import BackgroundPanel from './BackgroundPanel';
import CaptionsPanel, { CAPTION_VIEWS } from './CaptionsPanel';
import { captionTextStyle } from './CaptionOverlay';
import MediaPanel from './MediaPanel';
import { STYLE_GROUPS } from '../../../shared/premiumPresets.ts';
import { AnimatePanel, AudioPanel, StylesPanel } from './StylePanels';
import LooksPanel from './LooksPanel';
import { BrollPanel, EffectsPanel, LayoutsPanel, SoundsPanel, TemplatesSection } from './StoryPanels';
import { FitBox, Help, Icons } from './ui';

type IconC = (p: { size?: number; strokeWidth?: number }) => ReactElement;
type Group = 'media' | 'captions' | 'text' | 'styles' | 'layouts' | 'effects' | 'settings';
const TABS: { id: Group; label: string; Icon: IconC }[] = [
  { id: 'media', label: 'Media', Icon: Icons.Media },
  { id: 'captions', label: 'Captions', Icon: Icons.Captions },
  { id: 'text', label: 'Text', Icon: Icons.Text },
  { id: 'styles', label: 'Styles', Icon: Icons.Styles },
  { id: 'layouts', label: 'Layouts', Icon: Icons.Layout },
  { id: 'effects', label: 'Effects', Icon: Icons.Sparkle },
  { id: 'settings', label: 'Settings', Icon: Icons.Settings },
];

/** Which rail tab a panel id belongs to. */
export const GROUP_OF: Record<Panel, Group> = {
  media: 'media', audio: 'media', sounds: 'media', captions: 'captions', text: 'text', styles: 'styles',
  layouts: 'layouts', filters: 'effects', transitions: 'effects', effects: 'effects', animate: 'effects', behind: 'effects', background: 'effects', looks: 'effects', settings: 'settings',
};

/** Pill views: [id, label, what a click sets]. */
type View = [string, string, Partial<{ panel: Panel; mediaView: MediaView; captionsTab: string; stylesView: string }>];
const MEDIA_VIEWS: View[] = [
  ['import', 'Import', { panel: 'media', mediaView: 'import' }], ['videos', 'Videos', { panel: 'media', mediaView: 'videos' }],
  ['photos', 'Photos', { panel: 'media', mediaView: 'photos' }], ['broll', 'B-roll', { panel: 'media', mediaView: 'broll' }],
  ['music', 'Music', { panel: 'media', mediaView: 'music' }], ['sounds', 'Sounds', { panel: 'sounds' }],
];
const EFFECT_VIEWS: View[] = [['filters', 'Filters', { panel: 'filters' }], ['transitions', 'Transitions', { panel: 'transitions' }], ['effects', 'Effects', { panel: 'effects' }], ['animate', 'Animate', { panel: 'animate' }], ['behind', 'Behind person', { panel: 'behind' }], ['background', 'Backdrop', { panel: 'background' }], ['looks', 'Looks', { panel: 'looks' }]];

const STYLE_VIEWS: View[] = [...STYLE_GROUPS, 'All', 'Stacked', 'Simple'].map((g) => [g, g, { stylesView: g }]);

/** Short pill labels (full name is the tooltip / accessible name). */
const SHORT: Record<string, string> = { list: 'List', behind: 'Behind', 'Tags & boxes': 'Tags', 'Script & serif': 'Script', 'Glow & motion': 'Glow' };

export default function LeftPanel() {
  const panel = useEditor((s) => s.panel);
  const captionsTab = useEditor((s) => s.captionsTab);
  const mediaView = useEditor((s) => s.mediaView);
  const set = useEditor((s) => s.set);
  const stylesView = useEditor((s) => s.stylesView);
  const hasMine = useSettings((s) => s.userPremium.length > 0);
  const group = GROUP_OF[panel];

  const sub: { items: View[]; value: string } | null =
    group === 'captions' ? { items: CAPTION_VIEWS.map(([id, label]) => [id, label, { panel: 'captions', captionsTab: id }] as View), value: captionsTab }
      : group === 'media' ? { items: MEDIA_VIEWS, value: panel === 'sounds' ? 'sounds' : panel === 'audio' ? 'music' : mediaView }
        : group === 'effects' ? { items: EFFECT_VIEWS, value: panel }
          : group === 'styles' ? { items: hasMine ? [['Mine', 'Mine', { stylesView: 'Mine' }] as View, ...STYLE_VIEWS] : STYLE_VIEWS, value: stylesView }
          : null;
  const wraps = group === 'effects' || group === 'styles';
  const open = (g: Group) => {
    if (g === group) return;
    set({ panel: g === 'effects' ? 'filters' : g });
  };

  return (
    <div className="h-full flex flex-col bg-panel min-w-0">
      <nav aria-label="Tools" className="shrink-0 flex h-14 border-b border-line">
        {TABS.map(({ id, label, Icon }) => {
          const on = group === id;
          return (
            <button key={id} data-tab={id} type="button" aria-pressed={on} title={label}
              onClick={() => open(id)}
              className={`relative flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-1 text-[11px] leading-none rounded-none ${on ? 'text-mint' : 'text-muted hover:text-ink'}`}>
              <Icon size={18} strokeWidth={1.8} />
              <span className="max-w-full truncate px-0.5">{label}</span>
              {on && <span aria-hidden="true" className="absolute left-2 right-2 bottom-0 h-0.5 rounded bg-mint" />}
            </button>
          );
        })}
      </nav>
      {sub && (
        <div role="tablist" aria-label={`${group} views`} className="shrink-0 px-3 pt-3">
          {/* Effects and Styles have many views: they wrap onto more rows. */}
          <div className={`flex ${wraps ? 'flex-wrap' : ''} p-1 gap-1 rounded-lg bg-[#111114] border border-line`}>
            {sub.items.map(([id, label, patch]) => (
              <button key={id} role="tab" type="button" aria-selected={sub.value === id} aria-label={label} title={label} onClick={() => set(patch as never)}
                className={`${wraps ? 'shrink-0 px-2.5' : 'flex-1 min-w-0 px-1'} h-7 rounded-md text-xs truncate ${sub.value === id ? 'bg-hover text-mint font-semibold' : 'text-muted hover:text-ink'}`}>{SHORT[id] ?? label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-1 min-h-0">
        {/* Keyed by view so every view opens scrolled to the top. */}
        <div key={`${panel}:${sub?.value ?? ''}`} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden" role="tabpanel">
          {panel === 'media' && (mediaView === 'broll' ? <BrollPanel /> : mediaView === 'music' ? <><AudioPanel /><MediaPanel /></> : <MediaPanel />)}
          {panel === 'audio' && <><AudioPanel /><MediaPanel /></>}
          {panel === 'text' && <TextPanel />}
          {panel === 'captions' && <CaptionsPanel />}
          {panel === 'styles' && <StylesPanel />}
          {panel === 'behind' && <BehindPersonPanel />}
          {panel === 'background' && <BackgroundPanel />}
          {panel === 'looks' && <LooksPanel />}
          {panel === 'layouts' && <LayoutsPanel />}
          {(panel === 'filters' || panel === 'transitions' || panel === 'effects') && <EffectsPanel view={panel} />}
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
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary h-8 text-xs flex-1" onClick={() => addCaptionAtPlayhead()}><Icons.Plus size={13} strokeWidth={2.6} />Add new text</button>
        <Help text="Click a tile to add it at the playhead, or drag it onto the timeline" />
      </div>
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
      <Link to="/settings" className="btn-soft h-9 text-xs no-underline font-normal">Open all settings (caption defaults, brand, stock keys)</Link>
    </div>
  );
}

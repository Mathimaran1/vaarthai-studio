// Left tool panel: 7 tabs (icon + label) across the top, each with its own pill row of views.
// Media holds Import / Videos / Photos / B-roll / Music (+ music on the timeline) / Sounds;
// Effects holds Effects / Animate / Behind person. Every older panel id still opens its view.

import { type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useEditor, type LeftPanel as Panel, type MediaView } from '../store/editorStore';
import { useSettings } from '../store/settingsStore';
import { addCaptionAtPlayhead } from '../lib/editorActions';
import BehindPersonPanel from './BehindPersonPanel';
import BackgroundPanel from './BackgroundPanel';
import SpotlightPanel from './SpotlightPanel';
import CaptionsPanel, { CAPTION_VIEWS } from './CaptionsPanel';
import MediaPanel from './MediaPanel';
import { AnimatePanel, AudioPanel } from './StylePanels';
import LooksPanel from './LooksPanel';
import { BrollPanel, SoundsPanel, TemplatesSection } from './StoryPanels';
import { Help, Icons } from './ui';

type IconC = (p: { size?: number; strokeWidth?: number }) => ReactElement;
type Group = 'media' | 'captions' | 'text' | 'styles' | 'layouts' | 'effects' | 'settings';
const TABS: { id: Group; label: string; Icon: IconC }[] = [
  { id: 'media', label: 'Media', Icon: Icons.Media },
  { id: 'captions', label: 'Captions', Icon: Icons.Captions },
  { id: 'text', label: 'Text', Icon: Icons.Text },
  { id: 'effects', label: 'Tools', Icon: Icons.Sparkle },
  { id: 'settings', label: 'Settings', Icon: Icons.Settings },
];

/** Which rail tab a panel id belongs to. */
export const GROUP_OF: Record<Panel, Group> = {
  media: 'media', audio: 'media', sounds: 'media', captions: 'captions', text: 'text', styles: 'styles',
  layouts: 'layouts', filters: 'effects', transitions: 'effects', effects: 'effects', animate: 'effects', behind: 'effects', background: 'effects', spotlight: 'effects', looks: 'effects', settings: 'settings',
};

/** Pill views: [id, label, what a click sets]. */
type View = [string, string, Partial<{ panel: Panel; mediaView: MediaView; captionsTab: string; stylesView: string }>];
const MEDIA_VIEWS: View[] = [
  ['import', 'Import', { panel: 'media', mediaView: 'import' }], ['videos', 'Videos', { panel: 'media', mediaView: 'videos' }],
  ['photos', 'Photos', { panel: 'media', mediaView: 'photos' }], ['broll', 'B-roll', { panel: 'media', mediaView: 'broll' }],
  ['music', 'Music', { panel: 'media', mediaView: 'music' }], ['sounds', 'Sounds', { panel: 'sounds' }],
];
const EFFECT_VIEWS: View[] = [['animate', 'Animate', { panel: 'animate' }], ['behind', 'Behind person', { panel: 'behind' }], ['background', 'Backdrop', { panel: 'background' }], ['spotlight', 'Spotlight', { panel: 'spotlight' }], ['looks', 'Looks', { panel: 'looks' }]];

/** Short pill labels (full name is the tooltip / accessible name). */
const SHORT: Record<string, string> = { list: 'List', behind: 'Behind' };

export default function LeftPanel() {
  const panel = useEditor((s) => s.panel);
  const captionsTab = useEditor((s) => s.captionsTab);
  const mediaView = useEditor((s) => s.mediaView);
  const set = useEditor((s) => s.set);
  const group = GROUP_OF[panel];

  const sub: { items: View[]; value: string } | null =
    group === 'captions' ? { items: CAPTION_VIEWS.map(([id, label]) => [id, label, { panel: 'captions', captionsTab: id }] as View), value: captionsTab }
      : group === 'media' ? { items: MEDIA_VIEWS, value: panel === 'sounds' ? 'sounds' : panel === 'audio' ? 'music' : mediaView }
        : group === 'effects' ? { items: EFFECT_VIEWS, value: panel }
          : null;
  const wraps = group === 'effects';
  const open = (g: Group) => {
    if (g === group) return;
    set({ panel: g === 'effects' ? 'animate' : g });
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
          {/* Tools has long names: they wrap onto more rows. */}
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
          {panel === 'behind' && <BehindPersonPanel />}
          {panel === 'background' && <BackgroundPanel />}
          {panel === 'spotlight' && <SpotlightPanel />}
          {panel === 'looks' && <LooksPanel />}
          {panel === 'sounds' && <SoundsPanel />}
          {panel === 'animate' && <AnimatePanel />}
          {panel === 'settings' && <QuickSettings />}
        </div>
      </div>
    </div>
  );
}

/** Text: add a text caption at the playhead, or a title template. Caption styles live under Templates. */
function TextPanel() {
  return (
    <div className="p-3 flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary h-8 text-xs flex-1" onClick={() => addCaptionAtPlayhead()}><Icons.Plus size={13} strokeWidth={2.6} />Add new text</button>
        <Help text="Click a tile to add it at the playhead, or drag it onto the timeline" />
      </div>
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
      <Link to="/settings" className="btn-soft h-9 text-xs no-underline font-normal">Open all settings (caption defaults, brand, stock keys)</Link>
    </div>
  );
}

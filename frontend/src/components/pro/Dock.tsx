// Middle panel: tabbed like a pro editor — Properties, Colour, Effects, Sound, Templates.

import { useState } from 'react';
import { STYLE_GROUPS } from '../../../../shared/premiumPresets.ts';
import { useEditor, type Dock as DockId, type TemplateFolder } from '../../store/editorStore';
import { useSettings } from '../../store/settingsStore';
import PropertiesPanel from '../PropertiesPanel';
import { EffectsPanel, FX_CATEGORIES, LayoutsPanel } from '../StoryPanels';
import { StylesPanel } from '../StylePanels';
import { Icons } from '../ui';
import ColourPanel from './ColourPanel';
import SoundPanel from './SoundPanel';

const TABS: [DockId, string][] = [['props', 'Properties'], ['colour', 'Colour'], ['effects', 'Effects'], ['sound', 'Sound'], ['templates', 'Templates']];

export default function Dock() {
  const dock = useEditor((s) => s.dock);
  const set = useEditor((s) => s.set);
  return (
    <div className="h-full flex flex-col bg-panel min-w-0">
      <div role="tablist" aria-label="Panels" className="shrink-0 flex h-9 border-b border-line overflow-x-auto no-scrollbar">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={dock === id} onClick={() => set({ dock: id })}
            className={`panel-tab ${dock === id ? 'on' : ''}`}>{label}</button>
        ))}
      </div>
      <div className="flex-1 min-h-0">
        {dock === 'props' && <PropertiesPanel />}
        {dock === 'colour' && <div className="h-full overflow-y-auto"><ColourPanel /></div>}
        {dock === 'sound' && <div className="h-full overflow-y-auto"><SoundPanel /></div>}
        {dock === 'effects' && <Effects />}
        {dock === 'templates' && <Templates />}
      </div>
    </div>
  );
}

const side = 'w-[132px] shrink-0 overflow-y-auto border-r border-line py-1';
const item = (on: boolean, indent = false) => `w-full text-left truncate h-7 text-[12px] ${indent ? 'pl-6' : 'pl-3'} pr-2 ${on ? 'bg-sel text-ink' : 'text-muted hover:text-ink hover:bg-hover'}`;

function Effects() {
  const cat = useEditor((s) => s.fxCat);
  const set = useEditor((s) => s.set);
  const [query, setQuery] = useState('');
  return (
    <div className="h-full flex flex-col">
      <label className="shrink-0 flex items-center gap-2 m-2 h-7 w-[200px] max-w-full rounded-md bg-field px-2 text-muted">
        <Icons.Search size={13} />
        <input aria-label="Search effects" placeholder="Search" value={query} onChange={(e) => { setQuery(e.target.value); if (e.target.value) set({ fxCat: 'all' }); }}
          className="flex-1 min-w-0 bg-transparent text-ink text-[12px] outline-none" />
      </label>
      <div className="flex-1 min-h-0 flex border-t border-line">
        <nav aria-label="Effect categories" className={side}>
          {[{ id: 'all', label: 'All effects' }, ...FX_CATEGORIES].map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} title={c.label} onClick={() => set({ fxCat: c.id })} className={item(cat === c.id, c.id !== 'all')}>{c.label}</button>
          ))}
        </nav>
        <div key={cat} className="flex-1 min-w-0 overflow-y-auto"><EffectsPanel cat={cat} query={query} /></div>
      </div>
    </div>
  );
}

const FOLDERS: [TemplateFolder, string][] = [['styles', 'Caption styles'], ['layouts', 'Layouts']];

function Templates() {
  const folder = useEditor((s) => s.tplFolder);
  const style = useEditor((s) => s.stylesView);
  const set = useEditor((s) => s.set);
  const hasMine = useSettings((s) => s.userPremium.length > 0);
  const styles = [...(hasMine ? ['Mine'] : []), ...STYLE_GROUPS, 'All', 'Stacked', 'Simple'];
  return (
    <div className="h-full flex">
      <nav aria-label="Template folders" className={side}>
        {FOLDERS.map(([id, label]) => (
          <div key={id}>
            <button type="button" aria-expanded={folder === id} onClick={() => set({ tplFolder: id })} className={`${item(folder === id)} flex items-center gap-1`}>
              <Icons.Chevron size={12} className={`shrink-0 ${folder === id ? 'rotate-90' : ''}`} />{label}
            </button>
            {id === 'styles' && folder === id && (
              <div role="tablist" aria-label="styles views">
                {styles.map((g) => (
                  <button key={g} role="tab" type="button" aria-selected={style === g} title={g} onClick={() => set({ stylesView: g })} className={item(style === g, true)}>{g}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div key={`${folder}:${style}`} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">
        {folder === 'styles' && <StylesPanel />}
        {folder === 'layouts' && <LayoutsPanel />}
      </div>
    </div>
  );
}

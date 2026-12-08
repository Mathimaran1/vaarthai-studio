// Edit the premium preset on the selected caption ("Duplicate and edit").
// Changes apply live (canvas preview); "Save as my style" stores it as a user preset.

import type { ReactNode } from 'react';
import { PREMIUM_FONT_CHOICES, ENTRANCE_TYPES, type EntranceType, type Fill, type Preset } from '../../../shared/premiumPresets.ts';
import { newPresetId } from '../lib/premium';
import { restyleCaptions, setCaptionColor, unstackNote } from '../lib/stackStyle';
import { useEditor } from '../store/editorStore';
import { useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';
import type { Caption } from '../types';
import { Icons, Segmented } from './ui';
import SliderField, { type SliderFieldProps } from './SliderField';

/** Label and default timing of each entrance. */
const ENTRANCE: Record<EntranceType, { label: string; type: EntranceType; staggerMs: number; durationMs: number; overshoot: number }> = {
  'spring-pop': { label: 'Spring pop', type: 'spring-pop', staggerMs: 40, durationMs: 180, overshoot: 1.7 },
  'fade-up': { label: 'Fade up', type: 'fade-up', staggerMs: 40, durationMs: 200, overshoot: 0 },
  'blur-in': { label: 'Blur in', type: 'blur-in', staggerMs: 70, durationMs: 220, overshoot: 0 },
  'slide': { label: 'Slide in', type: 'slide', staggerMs: 90, durationMs: 300, overshoot: 0 },
  'bounce': { label: 'Bounce', type: 'bounce', staggerMs: 110, durationMs: 420, overshoot: 0 },
  'letters': { label: 'Letter by letter', type: 'letters', staggerMs: 40, durationMs: 260, overshoot: 0 },
  'rise': { label: 'Letters rise', type: 'rise', staggerMs: 35, durationMs: 260, overshoot: 0 },
  'type': { label: 'Typewriter', type: 'type', staggerMs: 55, durationMs: 1, overshoot: 0 },
  'none': { label: 'None', type: 'none', staggerMs: 0, durationMs: 0, overshoot: 0 },
};
const timing = (t: EntranceType) => {
  const { label: _label, ...rest } = ENTRANCE[t];
  return rest;
};
const field = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"><span className="text-muted w-[84px] shrink-0">{label}</span><div className="min-w-[150px] flex-1">{children}</div></div>
);
const Color = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
  <label className="w-7 h-7 rounded-md overflow-hidden relative cursor-pointer shrink-0" style={{ background: value, boxShadow: 'inset 0 0 0 1px #3a3a42' }} title={label}>
    <span className="sr-only">{label}</span>
    <input type="color" value={/^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : '#ffffff'} onChange={(e) => onChange(e.target.value)} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
  </label>
);
const Slider = (p: SliderFieldProps) => <SliderField {...p} />;
/** Em amounts (stroke, lift, tracking) are shown as % of the font size. */
const EM = { unit: '%', scale: 100, title: '% of the font size: type a value, ↑ / ↓ (Shift = ×10)' };
const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={`h-7 px-2.5 rounded-md text-xs ${on ? 'bg-sel text-mint' : 'bg-field text-muted hover:bg-hover'}`}>{label}</button>
);

const TEXT_COLOURS = ['#ffffff', '#ffd400', '#3ee0b5', '#ff4d4d', '#000000'];
const SOFT_SHADOW = [{ x: 0, y: 0.04, blur: 0, color: 'rgba(0,0,0,0.35)' }, { x: 0, y: 0.08, blur: 0.28, color: 'rgba(0,0,0,0.6)' }];

export default function PremiumEditor({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const { userPremium, saveUserPremium } = useSettings();
  const p = cap.style.premium!;
  const isUser = userPremium.some((x) => x.id === p.id);
  const setP = (patch: Partial<Preset>) => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: { ...c.style.premium!, ...patch } } }));
  const fontKey = `${p.font} ${p.weight}${p.italic ? 'i' : ''}`;
  const fill = p.fill;
  // Text colour: replaces the main fill (a gradient becomes this solid colour); keyword and top-line colours stay.
  const setColour = (hex: string) => updateCaption(cap.id, (c) => setCaptionColor(c, hex));

  const save = () => {
    const copy: Preset = isUser ? p : { ...structuredClone(p), id: newPresetId(), name: p.name.endsWith(' copy') ? p.name : `${p.name} copy` };
    saveUserPremium(copy);
    if (!isUser) updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: copy } }));
    toast({ kind: 'success', text: `Saved “${copy.name}” to your premium styles` });
  };

  return (
    <div className="flex flex-col gap-2.5 [&>*]:shrink-0">
      <div className="flex items-center gap-2">
        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#1d3a32] text-mint">Premium</span>
        {isUser ? (
          <input aria-label="Style name" value={p.name} onChange={(e) => setP({ name: e.target.value })} className={`${field} flex-1`} />
        ) : <span className="text-[13px] font-semibold flex-1">{p.name}</span>}
      </div>
      <Row label="Colour">
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Text colour">
          {TEXT_COLOURS.map((hex) => (
            <button key={hex} type="button" aria-label={`Text colour ${hex}`} aria-pressed={fill.type === 'solid' && fill.color.toLowerCase() === hex}
              onClick={() => setColour(hex)} className="w-6 h-6 rounded-full" style={{ background: hex, boxShadow: fill.type === 'solid' && fill.color.toLowerCase() === hex ? '0 0 0 2px #3ee0b5' : 'inset 0 0 0 1px #3a3a42' }} />
          ))}
          <Color label="Custom text colour" value={fill.type === 'solid' ? fill.color : fill.stops[0][1]} onChange={setColour} />
        </div>
      </Row>
      {p.duo && p.layout !== 'normal' && (
        <Row label="Small text colour"><Color label="Small text colour" value={p.duo.color} onChange={(v) => setP({ duo: { ...p.duo!, color: v } })} /></Row>
      )}
      <Row label="Font">
        <select aria-label="Premium font" value={fontKey} className={field} onChange={(e) => {
          const [font, w] = [e.target.value.slice(0, e.target.value.lastIndexOf(' ')), e.target.value.slice(e.target.value.lastIndexOf(' ') + 1)];
          setP({ font, weight: parseInt(w, 10), italic: w.endsWith('i') || undefined });
        }}>
          {PREMIUM_FONT_CHOICES.filter((k) => !k.startsWith('Tinos') && !k.startsWith('Instrument')).map((k) => <option key={k} value={k}>{k.endsWith('i') ? `${k.slice(0, -1)} Italic` : k}</option>)}
        </select>
      </Row>
      <Row label="Size"><Slider label="Size (% of width)" value={p.sizePctOfWidth} min={3} max={20} step={0.1} onChange={(v) => setP({ sizePctOfWidth: v })} unit="%" title="% of the video width" /></Row>
      <Row label="Case">
        <div className="flex gap-1"><Toggle on={p.case === 'none'} onChange={() => setP({ case: 'none' })} label="Aa" /><Toggle on={p.case === 'upper'} onChange={() => setP({ case: 'upper' })} label="AA" /></div>
      </Row>
      <Row label="Tracking"><Slider label="Letter spacing" value={p.tracking} min={-0.05} max={0.3} step={0.01} onChange={(v) => setP({ tracking: v })} {...EM} /></Row>
      <Row label="Fill">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Toggle on={fill.type === 'solid'} onChange={() => setP({ fill: { type: 'solid', color: fill.type === 'solid' ? fill.color : fill.stops[0][1] } })} label="Solid" />
          <Toggle on={fill.type === 'gradient'} onChange={() => setP({ fill: { type: 'gradient', stops: fill.type === 'gradient' ? fill.stops : [[0, '#fff2a8'], [0.45, '#ffcf3f'], [1, '#ff9a1f']] } })} label="Gradient" />
          {fill.type === 'solid'
            ? <Color label="Fill colour" value={fill.color} onChange={(v) => setP({ fill: { type: 'solid', color: v } })} />
            : fill.stops.map(([o, col], i) => (
              <Color key={i} label={`Gradient stop ${i + 1}`} value={col} onChange={(v) => setP({ fill: { type: 'gradient', stops: fill.stops.map((s, k) => (k === i ? [o, v] : s)) as Fill extends { stops: infer S } ? S : never } })} />
            ))}
        </div>
      </Row>
      <Row label="Stroke">
        <div className="flex items-center gap-2">
          <Color label="Stroke colour" value={p.stroke?.color ?? '#000000'} onChange={(v) => setP({ stroke: { widthEm: p.stroke?.widthEm ?? 0.1, color: v } })} />
          <div className="flex-1"><Slider label="Stroke width" value={p.stroke?.widthEm ?? 0} min={0} max={0.3} step={0.01} onChange={(v) => setP({ stroke: v > 0 ? { widthEm: v, color: p.stroke?.color ?? '#000000' } : undefined })} {...EM} /></div>
        </div>
      </Row>
      <Row label="Effects">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Toggle on={!!p.shadows?.length} onChange={(v) => setP({ shadows: v ? SOFT_SHADOW : undefined })} label="Shadow" />
          <Toggle on={!!p.glow} onChange={(v) => setP({ glow: v ? { color: '#00e5ff', layers: [0.06, 0.18, 0.42] } : undefined })} label="Glow" />
          {p.glow && <Color label="Glow colour" value={p.glow.color} onChange={(v) => setP({ glow: { ...p.glow!, color: v } })} />}
          <Toggle on={!!p.box} onChange={(v) => setP({ box: v ? { color: 'rgba(14,14,18,0.55)', radiusEm: 0.55, padEm: [0.55, 0.38], borderColor: 'rgba(255,255,255,0.14)', frost: true } : undefined })} label="Glass card" />
        </div>
      </Row>
      <div className="text-muted text-xs pt-1">Current word</div>
      <Row label="Colour">
        <div className="flex items-center gap-1.5">
          <Toggle on={!!p.active.color} onChange={(v) => setP({ active: { ...p.active, color: v ? '#3ee0b5' : undefined } })} label="Colour" />
          {p.active.color && <Color label="Active colour" value={p.active.color} onChange={(v) => setP({ active: { ...p.active, color: v } })} />}
          <Toggle on={!!p.active.pill} onChange={(v) => setP({ active: { ...p.active, pill: v ? { color: '#3ee0b5', text: '#062a20', radiusEm: 0.22 } : undefined } })} label="Pill" />
          {p.active.pill && <Color label="Pill colour" value={p.active.pill.color} onChange={(v) => setP({ active: { ...p.active, pill: { ...p.active.pill!, color: v } } })} />}
        </div>
      </Row>
      <Row label="Pop size"><Slider label="Active word scale" value={p.active.scale ?? 1} min={1} max={1.3} step={0.01} onChange={(v) => setP({ active: { ...p.active, scale: v } })} unit="%" scale={100} /></Row>
      <Row label="Lift"><Slider label="Active word lift" value={p.active.liftEm ?? 0} min={0} max={0.2} step={0.01} onChange={(v) => setP({ active: { ...p.active, liftEm: v } })} {...EM} /></Row>
      <Row label="Upcoming"><Slider label="Upcoming words opacity" value={p.upcomingOpacity ?? 1} min={0.15} max={1} step={0.01} onChange={(v) => setP({ upcomingOpacity: v >= 0.99 ? undefined : v })} unit="%" scale={100} /></Row>
      <Row label="Keyword colour">
        <div className="flex items-center gap-1.5">
          <Toggle on={!!p.keyword} onChange={(v) => setP({ keyword: v ? { color: '#ffd60a', sizeMul: 1.2 } : undefined })} label="Highlight" />
          {p.keyword && <Color label="Keyword colour" value={p.keyword.color ?? '#ffffff'} onChange={(v) => setP({ keyword: { ...p.keyword!, color: v } })} />}
        </div>
      </Row>
      <Row label="Keeps moving">
        <select aria-label="Keeps moving" value={p.loop ?? ''} className={field} onChange={(e) => setP({ loop: (e.target.value || undefined) as Preset['loop'] })}>
          <option value="">No</option><option value="wave">Wave</option><option value="jitter">Jitter</option>
        </select>
      </Row>
      <Row label="Entrance">
        <select aria-label="Entrance" value={p.entrance.type} className={field}
          onChange={(e) => setP({ entrance: { ...p.entrance, ...timing(e.target.value as EntranceType) } })}>
          {ENTRANCE_TYPES.map((v) => <option key={v} value={v}>{ENTRANCE[v].label}</option>)}
        </select>
      </Row>
      <Row label="Align">
        <Segmented label="Align" size="sm" value={cap.style.align ?? 'center'} className="!p-[3px] self-start"
          options={[
            { value: 'left', label: <Icons.AlignL size={14} />, aria: 'Left' },
            { value: 'center', label: <Icons.AlignC size={14} />, aria: 'Centre' },
            { value: 'right', label: <Icons.AlignR size={14} />, aria: 'Right' },
          ]} onChange={(align) => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, align } }))} />
      </Row>
      <Row label="Tilt"><Slider label="Rotation" value={p.rotateDeg ?? 0} min={-8} max={8} step={0.5} onChange={(v) => setP({ rotateDeg: v || undefined })} unit="°" /></Row>
      <div className="flex gap-1.5 pt-1">
        <button type="button" className="btn-primary h-8 flex-1 text-xs" onClick={save}>{isUser ? 'Save style' : 'Save as my style'}</button>
        <button type="button" className="btn-secondary h-8 flex-1 text-xs" onClick={() => {
          let n = 0;
          update((q) => { const r = restyleCaptions(q, 'all', (c) => ({ ...c, style: { ...c.style, premium: structuredClone(p) } })); n = r.unstacked; return r.project; });
          toast({ kind: 'success', text: `Applied to all captions${unstackNote(n)}` });
        }}>Apply to all</button>
      </div>
      <button type="button" className="btn-icon h-8 text-xs text-muted" onClick={() => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, premium: undefined } }))}>Use a simple style instead</button>
    </div>
  );
}

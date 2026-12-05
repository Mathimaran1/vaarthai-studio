// Right panel (CapCut-style).
// - nothing selected: project settings (ratio, background colour)
// - caption selected: tabs Text | Animation | Highlight
// - clip selected: clip info, photo duration / music volume

import { useState, type ReactNode } from 'react';
import { useEditor, type PropsTab } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { allPresets, useSettings } from '../store/settingsStore';
import { deleteSelection } from '../lib/editorActions';
import { HIGHLIGHT_SWATCHES, TEXT_SWATCHES, applyPreset } from '../lib/presets';
import FontPicker from './FontPicker';
import { LayerProps, MainClipExtras, TransitionProps } from './LayerProps';
import PremiumEditor from './PremiumEditor';
import { clipDur, setCaptionText } from '../lib/projectOps';
import { formatTenths } from '../lib/time';
import type { AnimLoop, AnimOut, Animation, Caption, CaptionStyle } from '../types';
import { Icons, Segmented, swatchStyle } from './ui';

export const EMOJIS = ['🔥', '😂', '😍', '🙏', '👍', '👏', '💯', '✨', '🎉', '❤️', '😎', '🤔', '😮', '👉', '✅', '⚡', '💪', '🚀', '📌', '💰', '😅', '🥳', '🙌', '👀'];

const fieldCls = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"><span className="text-muted w-[84px] shrink-0">{label}</span><div className="min-w-[150px] flex-1">{children}</div></div>
);

export default function PropertiesPanel() {
  const selection = useEditor((s) => s.selection);
  const project = useProjectStore((s) => s.project)!;
  const cap = selection?.kind === 'caption' ? project.captions.find((c) => c.id === selection.id) : undefined;
  const clip = selection?.kind === 'video' ? project.videoTrack.find((c) => c.id === selection.id) : undefined;
  const music = selection?.kind === 'music' ? project.musicTrack.find((c) => c.id === selection.id) : undefined;

  if (selection?.kind === 'layer') return <LayerProps id={selection.id} />;
  if (selection?.kind === 'transition') return <TransitionProps clipId={selection.id} />;
  return (
    <aside aria-label="Properties" className="h-full bg-panel flex flex-col min-w-0 text-[13px]">
      {cap ? <CaptionProps cap={cap} /> : (
        <>
          <div className="panel-head border-b border-line">{clip ? 'Video clip' : music ? 'Music clip' : 'Project'}</div>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 [&>*]:shrink-0">
            {clip ? <ClipProps kind="video" id={clip.id} /> : music ? <ClipProps kind="music" id={music.id} /> : <ProjectProps />}
          </div>
        </>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

function ProjectProps() {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const bg = project.background || '#000000';
  return (
    <>
      <Row label="Background">
        <div className="flex items-center gap-2">
          {['#000000', '#ffffff', '#16161a', '#3ee0b5', '#ffd23f'].map((hex) => (
            <button key={hex} type="button" aria-label={`Background ${hex}`} aria-pressed={bg === hex} onClick={() => update((p) => ({ ...p, background: hex }))}
              className="w-6 h-6 rounded" style={swatchStyle(hex, bg === hex)} />
          ))}
          <label className="w-6 h-6 rounded overflow-hidden relative cursor-pointer bg-field" title="Custom colour">
            <span className="sr-only">Custom background colour</span>
            <Icons.Plus size={12} className="absolute inset-0 m-auto text-muted" />
            <input type="color" value={bg.slice(0, 7)} onChange={(e) => update((p) => ({ ...p, background: e.target.value }))} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
          </label>
        </div>
      </Row>
      <p className="m-0 text-muted text-xs">Click a caption to edit it.</p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Caption: tabs
// ---------------------------------------------------------------------------

function CaptionProps({ cap }: { cap: Caption }) {
  const tab = useEditor((s) => s.propsTab);
  const set = useEditor((s) => s.set);
  const tabs: [PropsTab, string][] = [['text', 'Text'], ['animation', 'Animation'], ['highlight', 'Highlight']];
  return (
    <>
      <div role="tablist" aria-label="Caption properties" className="flex shrink-0 h-10 border-b border-line">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => set({ propsTab: id })}
            className={`relative flex-1 h-10 text-[13px] ${tab === id ? 'text-mint font-semibold' : 'text-muted hover:text-ink'}`}>
            {label}
            {tab === id && <span aria-hidden="true" className="absolute left-3 right-3 bottom-0 h-0.5 rounded bg-mint" />}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={tab} className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 [&>*]:shrink-0">
        <div className="flex items-baseline justify-between text-xs text-faint tabular-nums"><span>Caption</span><span>{formatTenths(cap.start)} → {formatTenths(cap.end)}</span></div>
        {tab === 'text' && <TextTab cap={cap} />}
        {tab !== 'text' && cap.style.premium ? (
          <p className="m-0 text-muted text-xs leading-snug">This caption uses the premium style “{cap.style.premium.name}”. Its entrance, current-word and keyword settings are in the <button type="button" className="text-mint underline" onClick={() => set({ propsTab: 'text' })}>Text tab</button>.</p>
        ) : (
          <>
            {tab === 'animation' && <AnimationTab cap={cap} />}
            {tab === 'highlight' && <HighlightTab cap={cap} />}
          </>
        )}
      </div>
    </>
  );
}

function useSetStyle(cap: Caption) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  // Any manual change detaches the caption from its preset name.
  return (patch: Partial<CaptionStyle>) => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, ...patch, preset: patch.preset ?? undefined } }));
}

function TextTab({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const { userPresets, savePreset } = useSettings();
  const presets = allPresets(userPresets);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [presetName, setPresetName] = useState<string | null>(null);
  const setStyle = useSetStyle(cap);
  const st = cap.style;

  return (
    <>
      <label className="sr-only" htmlFor="cap-text">Caption text (Enter = new line)</label>
      <textarea id="cap-text" rows={3} value={cap.text} onBlur={endGesture}
        onChange={(e) => { beginGesture(); updateCaption(cap.id, (c) => setCaptionText(c, e.target.value)); }}
        className="rounded-md bg-field text-ink px-2 py-1.5 leading-normal resize-y" />
      <div className="flex gap-1.5 relative">
        <button type="button" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)} className="btn-soft flex-1 h-8 text-xs font-normal"><Icons.Smile size={14} />Emoji</button>
        {emojiOpen && (
          <div role="dialog" aria-label="Pick an emoji" className="absolute top-9 left-0 z-20 bg-raised rounded-lg p-1.5 grid grid-cols-6 gap-0.5 shadow-xl">
            {EMOJIS.map((em) => (
              <button key={em} type="button" aria-label={`Add ${em}`} className="w-8 h-8 rounded hover:bg-sel text-base"
                onClick={() => { updateCaption(cap.id, (c) => ({ ...c, text: `${c.text} ${em}` })); setEmojiOpen(false); }}>{em}</button>
            ))}
          </div>
        )}
      </div>

      {cap.style.premium ? <PremiumEditor cap={cap} /> : (
        <>
      <Row label="Font">
        <FontPicker value={st.font} onChange={(font) => setStyle({ font })} />
      </Row>
      <Row label="Size">
        <div className="flex items-center gap-2">
          <input type="range" min={16} max={200} value={st.size} onChange={(e) => setStyle({ size: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Font size" />
          <input type="number" min={8} max={300} value={st.size} onChange={(e) => setStyle({ size: Math.max(8, Number(e.target.value) || 0) })} className={`${fieldCls} !w-14`} aria-label="Font size value" />
        </div>
      </Row>
      <Row label="Pattern">
        <div className="flex gap-1 items-center">
          <button type="button" aria-label="Italic" aria-pressed={!!st.italic} onClick={() => setStyle({ italic: !st.italic })}
            className={`w-8 h-8 rounded-md flex items-center justify-center ${st.italic ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}><Icons.Italic size={14} /></button>
          <span className="text-faint text-[11px] ml-1">Weight comes with the font</span>
        </div>
      </Row>
      <Row label="Colour"><Swatches list={TEXT_SWATCHES} value={st.color} onPick={(hex) => setStyle({ color: hex })} label="text colour" /></Row>
      <Row label="Stroke">
        <div className="flex items-center gap-2">
          <ColorDot value={st.stroke} onPick={(hex) => setStyle({ stroke: hex })} label="Stroke colour" />
          <input type="range" min={0} max={12} step={1} value={st.strokeWidth} onChange={(e) => setStyle({ strokeWidth: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Stroke width" />
          <span className="w-5 text-right tabular-nums text-muted">{st.strokeWidth}</span>
        </div>
      </Row>
      <Row label="Background">
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={!st.bg} onClick={() => setStyle({ bg: undefined })} className={`h-7 px-2 rounded-md text-xs ${!st.bg ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}>None</button>
          <ColorDot value={st.bg ? st.bg.slice(0, 7) : '#000000'} onPick={(hex) => setStyle({ bg: hex + 'b3' })} label="Background colour" />
          {st.bg && <span className="text-faint">70% opacity</span>}
        </div>
      </Row>
      <Row label="Align">
        <Segmented label="Align" size="sm" value={st.align} className="!p-[3px]"
          options={[
            { value: 'left', label: <Icons.AlignL size={14} />, aria: 'Left' },
            { value: 'center', label: <Icons.AlignC size={14} />, aria: 'Centre' },
            { value: 'right', label: <Icons.AlignR size={14} />, aria: 'Right' },
          ]} onChange={(align) => setStyle({ align })} />
      </Row>
      <Row label="Spacing">
        <div className="flex items-center gap-2">
          <input type="range" min={0.8} max={2} step={0.1} value={st.lineSpacing} onChange={(e) => setStyle({ lineSpacing: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Line spacing" />
          <span className="w-6 text-right tabular-nums text-muted">{st.lineSpacing.toFixed(1)}</span>
        </div>
      </Row>

      <div className="flex flex-col gap-1.5 border-t border-line pt-3">
        <span className="text-muted text-xs">Style presets</span>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(presets).map(([name, p]) => (
            <button key={name} type="button" aria-pressed={st.preset === name} onClick={() => updateCaption(cap.id, (c) => ({ ...c, style: applyPreset(c.style, p, name) }))}
              className={`h-9 rounded-md bg-field text-ink font-bold truncate px-2 ${st.preset === name ? 'ring-1 ring-mint' : ''}`}
              style={{ fontFamily: p.font }}>{name}</button>
          ))}
        </div>
        {presetName === null ? (
          <button type="button" onClick={() => setPresetName('My style')} className="h-8 rounded-md border border-dashed border-line3 text-xs text-ink hover:bg-raised">+ Save current as preset</button>
        ) : (
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = presetName.trim(); if (n) { savePreset(n, st); setStyle({ preset: n }); toast({ kind: 'success', text: `Saved preset “${n}”` }); } setPresetName(null); }}>
            <label className="sr-only" htmlFor="preset-name">Preset name</label>
            <input id="preset-name" autoFocus value={presetName} onChange={(e) => setPresetName(e.target.value)} className={`${fieldCls} flex-1`} />
            <button type="submit" className="btn-primary h-8 px-3 text-xs">Save</button>
          </form>
        )}
      </div>
      <button type="button" className="btn-soft h-8 text-xs font-normal"
        onClick={() => { update((p) => ({ ...p, captions: p.captions.map((c) => ({ ...c, style: { ...st }, maxWidth: cap.maxWidth })) })); toast({ kind: 'success', text: 'Style applied to all captions' }); }}>
        Apply to all captions
      </button>
        </>
      )}
      <button type="button" className="btn-icon h-8 text-xs font-normal text-[#ffb4b4] hover:bg-[#2a1a1d]" onClick={deleteSelection}>
        <Icons.Trash size={14} />Delete caption
      </button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------

const IN_ANIMS: [Animation, string][] = [['none', 'None'], ['pop', 'Pop in'], ['bounce', 'Bounce'], ['fade', 'Fade in'], ['typewriter', 'Typewriter']];
const OUT_ANIMS: [AnimOut, string][] = [['none', 'None'], ['fade', 'Fade out'], ['pop', 'Shrink'], ['slide', 'Squash']];
const LOOP_ANIMS: [AnimLoop, string][] = [['none', 'None'], ['pulse', 'Pulse'], ['wiggle', 'Wiggle']];
const outline = '0 1px 0 #000, 1px 0 0 #000, -1px 0 0 #000, 0 -1px 0 #000';

function AnimGrid<T extends string>({ title, kind, items, value, onPick }: { title: string; kind: 'in' | 'out' | 'loop'; items: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted text-xs">{title}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {items.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)} title={`${label} (hover to preview)`}
            className={`flex flex-col items-center gap-1 p-1 rounded-md ${value === id ? 'bg-sel ring-1 ring-mint' : 'bg-raised hover:bg-hover'}`}>
            <span className={`w-full h-10 rounded checker flex items-center justify-center overflow-hidden preview-${kind}-${id}`}>
              <span className="font-extrabold text-sm text-white inline-block" style={{ textShadow: outline }}>Aa</span>
            </span>
            <span className={`text-[11px] ${value === id ? 'text-mint' : 'text-muted'}`}>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function AnimationTab({ cap }: { cap: Caption }) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const setStyle = useSetStyle(cap);
  const st = cap.style;
  return (
    <>
      <AnimGrid title="In" kind="in" items={IN_ANIMS} value={st.animation} onPick={(v) => setStyle({ animation: v })} />
      <AnimGrid title="Out" kind="out" items={OUT_ANIMS} value={st.animOut || 'none'} onPick={(v) => setStyle({ animOut: v })} />
      <AnimGrid title="Loop" kind="loop" items={LOOP_ANIMS} value={st.animLoop || 'none'} onPick={(v) => setStyle({ animLoop: v })} />
      <button type="button" className="btn-soft h-8 text-xs font-normal" onClick={() => {
        update((p) => ({ ...p, captions: p.captions.map((c) => ({ ...c, style: { ...c.style, animation: st.animation, animOut: st.animOut, animLoop: st.animLoop } })) }));
        toast({ kind: 'success', text: 'Animation applied to all captions' });
      }}>Apply animation to all captions</button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Highlight
// ---------------------------------------------------------------------------

function HighlightTab({ cap }: { cap: Caption }) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const setStyle = useSetStyle(cap);
  const st = cap.style;
  return (
    <>
      <label className="flex items-center gap-2 min-h-[28px]">
        <input type="checkbox" className="w-4 h-4" checked={st.wordHighlight} onChange={(e) => setStyle({ wordHighlight: e.target.checked })} />
        Word-by-word highlight
      </label>
      <Row label="Highlight"><Swatches list={HIGHLIGHT_SWATCHES} value={st.highlightColor} onPick={(hex) => setStyle({ highlightColor: hex })} label="highlight colour" /></Row>
      <Row label="Keywords"><Swatches list={HIGHLIGHT_SWATCHES} value={st.keywordColor || st.highlightColor} onPick={(hex) => setStyle({ keywordColor: hex })} label="keyword colour" /></Row>
      <p className="m-0 text-faint text-xs leading-snug">The current word gets a pill in the highlight colour. Keywords (from “Auto-highlight keywords”) use the keyword colour.</p>
      <button type="button" className="btn-soft h-8 text-xs font-normal" onClick={() => {
        update((p) => ({ ...p, captions: p.captions.map((c) => ({ ...c, style: { ...c.style, wordHighlight: st.wordHighlight, highlightColor: st.highlightColor, keywordColor: st.keywordColor } })) }));
        toast({ kind: 'success', text: 'Highlight applied to all captions' });
      }}>Apply highlight to all captions</button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function ColorDot({ value, onPick, label }: { value: string; onPick: (hex: string) => void; label: string }) {
  return (
    <label className="w-6 h-6 rounded-full overflow-hidden relative cursor-pointer shrink-0" style={{ background: value, border: '1px solid #3a3a42' }} title={label}>
      <span className="sr-only">{label}</span>
      <input type="color" value={value.slice(0, 7)} onChange={(e) => onPick(e.target.value)} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
    </label>
  );
}

function Swatches({ list, value, onPick, label }: { list: [string, string][]; value: string; onPick: (hex: string) => void; label: string }) {
  const custom = !list.some(([, hex]) => hex.toLowerCase() === value.toLowerCase());
  return (
    <div className="flex gap-1.5 items-center flex-wrap">
      {list.map(([name, hex]) => (
        <button key={name} type="button" aria-label={`${name} ${label}`} aria-pressed={value.toLowerCase() === hex} title={name}
          onClick={() => onPick(hex)} className="w-6 h-6 rounded-full" style={swatchStyle(hex, value.toLowerCase() === hex)} />
      ))}
      <label className="w-6 h-6 rounded-full overflow-hidden relative cursor-pointer" title="Custom colour"
        style={{ border: custom ? '2px solid #3ee0b5' : '1px dashed #3a3a42', background: custom ? value : 'transparent' }}>
        <span className="sr-only">Custom {label}</span>
        {!custom && <Icons.Plus size={12} className="absolute inset-0 m-auto text-muted" />}
        <input type="color" value={value.slice(0, 7)} onChange={(e) => onPick(e.target.value)} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
      </label>
    </div>
  );
}

function ClipProps({ kind, id }: { kind: 'video' | 'music'; id: string }) {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const clip = kind === 'video' ? project.videoTrack.find((c) => c.id === id) : project.musicTrack.find((c) => c.id === id);
  if (!clip) return null;
  const media = project.media.find((m) => m.id === clip.mediaId);
  const vol = kind === 'music' ? ((clip as { volume?: number }).volume ?? 1) : 1;
  return (
    <>
      <p className="m-0 text-muted break-all text-xs">{media?.name}</p>
      <Row label="Starts at"><span className="tabular-nums">{formatTenths(clip.trackStart)}</span></Row>
      <Row label="Length"><span className="tabular-nums">{formatTenths(clipDur(clip))}</span></Row>
      <Row label="From source"><span className="tabular-nums">{formatTenths(clip.in)} → {formatTenths(clip.out)}</span></Row>
      {kind === 'video' && media?.kind === 'image' && (
        <Row label="Show for (s)">
          <input type="number" min={0.5} max={60} step={0.5} value={clipDur(clip)} className={fieldCls}
            onChange={(e) => {
              const d = Math.max(0.5, Number(e.target.value) || 0.5);
              update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === id ? { ...c, out: c.in + d } : c)) }));
            }} />
        </Row>
      )}
      {kind === 'video' && <MainClipExtras id={id} />}
      {kind === 'music' && (
        <Row label="Volume">
          <input type="range" min={0} max={1.5} step={0.05} value={vol} className="w-full" aria-label="Volume"
            onChange={(e) => update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === id ? { ...c, volume: Number(e.target.value) } : c)) }))} />
        </Row>
      )}
      <p className="m-0 text-faint text-xs leading-snug">Drag the clip edges on the timeline to trim. {kind === 'video' ? 'Drag a clip to reorder; its captions move with it.' : 'Drag the clip to move it.'}</p>
      <button type="button" className="btn-icon h-8 text-xs font-normal text-[#ffb4b4] hover:bg-[#2a1a1d]" onClick={deleteSelection}>
        <Icons.Trash size={14} />Delete clip
      </button>
    </>
  );
}

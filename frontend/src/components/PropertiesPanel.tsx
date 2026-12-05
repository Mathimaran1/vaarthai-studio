// Right panel (CapCut-style).
// - nothing selected: project info (ratio, resolution, duration) + background colour
// - caption selected: tabs Text | Animation | Highlight
// - clip selected: clip info, photo duration / music volume

import { useEffect, useState, type ReactNode } from 'react';
import { useEditor, type PropsTab } from '../store/editorStore';
import { beginGesture, endGesture, undo, useProjectStore } from '../store/projectStore';
import { DEFAULT_ANIM_DUR, captionAnimFrame, revealCount, type AnimStyle } from '../../../shared/captionAnim.ts';
import { allPresets, useSettings } from '../store/settingsStore';
import { deleteSelection } from '../lib/editorActions';
import { DEPRECATED_PRESETS, HIGHLIGHT_SWATCHES, TEXT_SWATCHES, applyPreset } from '../lib/presets';
import FontPicker from './FontPicker';
import { LayerProps, MainClipExtras, TransitionProps } from './LayerProps';
import PremiumEditor from './PremiumEditor';
import { STYLE_SECTIONS, applyPositionToAll, applyStyleToAll, clipDur, setCaptionText, timelineDuration } from '../lib/projectOps';
import { formatClock, formatTenths } from '../lib/time';
import { DIMS } from './ExportDialog';
import type { AnimLoop, AnimOut, Animation, Caption, CaptionStyle } from '../types';
import { Icons, Segmented, swatchStyle } from './ui';

export const EMOJIS = ['🔥', '😂', '😍', '🙏', '👍', '👏', '💯', '✨', '🎉', '❤️', '😎', '🤔', '😮', '👉', '✅', '⚡', '💪', '🚀', '📌', '💰', '😅', '🥳', '🙌', '👀'];

const fieldCls = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
/** Property row: label in a fixed 88 px column, control fills the rest. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="prop-row text-xs"><span className="prop-label" title={label}>{label}</span><div className="min-w-0">{children}</div></div>
);
/** Caption style row: label (+ small "Apply to all" under it) in the fixed label column, controls on the right. */
const Section = ({ label, onApplyAll, children }: { label: string; onApplyAll?: () => void; children: ReactNode }) => (
  <div className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-2 text-xs">
    <div className="flex flex-col items-start min-w-0 pt-2 gap-1">
      <span className="prop-label max-w-full" title={label}>{label}</span>
      {onApplyAll && (
        <button type="button" onClick={onApplyAll} aria-label={`Apply ${label.toLowerCase()} to all captions`} title={`Apply ${label.toLowerCase()} to all captions`}
          className="text-[11px] text-faint hover:text-mint rounded">Apply to all</button>
      )}
    </div>
    <div className="min-w-0 flex flex-col gap-2">{children}</div>
  </div>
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
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 flex flex-col gap-3 [&>*]:shrink-0">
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
  const [w, h] = DIMS[project.ratio]['1080p'];
  const info: [string, string][] = [
    ['Ratio', project.ratio],
    ['Resolution', `${w} × ${h} (1080p export)`],
    ['Duration', formatClock(timelineDuration(project))],
    ['Captions', String(project.captions.length)],
  ];
  return (
    <>
      <h3 className="sec-head">Project info</h3>
      {info.map(([k, v]) => (
        <Row key={k} label={k}><span className="block truncate text-ink tabular-nums" title={v}>{v}</span></Row>
      ))}
      <Row label="Background">
        <div className="flex flex-wrap items-center gap-2 py-1">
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
      {/* min-h-0: lets the panel scroll inside the flex column (nothing cut off at the bottom). */}
      <div role="tabpanel" key={tab} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 flex flex-col gap-3 [&>*]:shrink-0">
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
      {(tab === 'text' || (tab === 'animation' && !cap.style.premium)) && <ApplyAllFooter cap={cap} section={tab === 'text' ? 'text' : 'animation'} />}
    </>
  );
}

/** Copy a style section from this caption to all captions: one undo step + toast with Undo. */
function useApplyAll(cap: Caption) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  return (section: keyof typeof STYLE_SECTIONS) => {
    const n = useProjectStore.getState().project?.captions.length ?? 0;
    // The Text tab's footer button also copies where the caption sits (position + width).
    update((p) => (section === 'text' ? applyPositionToAll(applyStyleToAll(p, cap.id, STYLE_SECTIONS[section]), cap.id) : applyStyleToAll(p, cap.id, STYLE_SECTIONS[section])));
    toast({ kind: 'success', text: `Applied to ${n} caption${n === 1 ? '' : 's'}`, action: { label: 'Undo', run: () => undo() } });
  };
}

function ApplyAllFooter({ cap, section }: { cap: Caption; section: 'text' | 'animation' }) {
  const applyAll = useApplyAll(cap);
  return (
    <div className="shrink-0 border-t border-line p-3 bg-panel">
      <button type="button" className="btn-soft h-8 w-full text-xs" onClick={() => applyAll(section)}
        title={section === 'text' ? 'Copy font, size, colour, stroke, shadow, background, alignment and spacing and position (not text or timing)' : 'Copy In / Out / Loop animations and durations'}>
        Apply to all captions
      </button>
    </div>
  );
}

function useSetStyle(cap: Caption) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  // Any manual change detaches the caption from its preset name.
  return (patch: Partial<CaptionStyle>) => updateCaption(cap.id, (c) => ({ ...c, style: { ...c.style, ...patch, preset: patch.preset ?? undefined } }));
}

function TextTab({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const toast = useEditor((s) => s.toast);
  const applyAll = useApplyAll(cap);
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
      <Section label="Font" onApplyAll={() => applyAll('font')}>
        <FontPicker value={st.font} onChange={(font) => setStyle({ font })} />
        <div className="flex gap-1 items-center">
          <button type="button" aria-label="Italic" aria-pressed={!!st.italic} onClick={() => setStyle({ italic: !st.italic })}
            className={`w-8 h-8 rounded-md flex items-center justify-center ${st.italic ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}><Icons.Italic size={14} /></button>
          <span className="text-faint text-[11px] ml-1">Weight comes with the font</span>
        </div>
      </Section>
      <Section label="Size" onApplyAll={() => applyAll('size')}>
        <div className="flex items-center gap-2">
          <input type="range" min={16} max={300} value={st.size} onChange={(e) => setStyle({ size: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Font size" />
          <input type="number" min={16} max={300} value={st.size} onChange={(e) => setStyle({ size: Math.min(300, Math.max(16, Number(e.target.value) || 0)) })} className={`${fieldCls} !w-14`} aria-label="Font size value" />
        </div>
      </Section>
      <Section label="Colour" onApplyAll={() => applyAll('colour')}><Swatches list={TEXT_SWATCHES} value={st.color} onPick={(hex) => setStyle({ color: hex })} label="text colour" /></Section>
      <Section label="Alignment" onApplyAll={() => applyAll('alignment')}>
        <Segmented label="Align" size="sm" value={st.align} className="!p-[3px] self-start"
          options={[
            { value: 'left', label: <Icons.AlignL size={14} />, aria: 'Left' },
            { value: 'center', label: <Icons.AlignC size={14} />, aria: 'Centre' },
            { value: 'right', label: <Icons.AlignR size={14} />, aria: 'Right' },
          ]} onChange={(align) => setStyle({ align })} />
      </Section>
      <Section label="Stroke" onApplyAll={() => applyAll('stroke')}>
        <div className="flex items-center gap-2">
          <ColorDot value={st.stroke} onPick={(hex) => setStyle({ stroke: hex })} label="Stroke colour" />
          <input type="range" min={0} max={12} step={1} value={st.strokeWidth} onChange={(e) => setStyle({ strokeWidth: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Stroke width" />
          <span className="w-5 text-right tabular-nums text-muted">{st.strokeWidth}</span>
        </div>
      </Section>
      <Section label="Shadow" onApplyAll={() => applyAll('shadow')}>
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={12} step={1} value={st.shadow ?? 0} onChange={(e) => setStyle({ shadow: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Shadow depth" />
          <span className="w-5 text-right tabular-nums text-muted">{st.shadow ?? 0}</span>
        </div>
      </Section>
      <Section label="Background" onApplyAll={() => applyAll('background')}>
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={!st.bg} onClick={() => setStyle({ bg: undefined })} className={`h-7 px-2 rounded-md text-xs ${!st.bg ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}>None</button>
          <ColorDot value={st.bg ? st.bg.slice(0, 7) : '#000000'} onPick={(hex) => setStyle({ bg: hex + 'b3' })} label="Background colour" />
          {st.bg && <span className="text-faint">70% opacity</span>}
        </div>
      </Section>
      <Section label="Line spacing" onApplyAll={() => applyAll('spacing')}>
        <div className="flex items-center gap-2">
          <input type="range" min={0.8} max={2} step={0.1} value={st.lineSpacing} onChange={(e) => setStyle({ lineSpacing: Number(e.target.value) })} className="flex-1 min-w-0" aria-label="Line spacing" />
          <span className="w-6 text-right tabular-nums text-muted">{st.lineSpacing.toFixed(1)}</span>
        </div>
      </Section>

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="sec-head">Style presets</h3>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(presets).filter(([name]) => !DEPRECATED_PRESETS.has(name) || name === cap.style.preset).map(([name, p]) => (
            <button key={name} type="button" aria-pressed={st.preset === name} onClick={() => updateCaption(cap.id, (c) => ({ ...c, style: applyPreset(c.style, p, name) }))}
              title={name}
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

/** Animation thumbnail: plays a looping live preview of itself (shared/captionAnim.ts) while hovered. */
function AnimTile({ kind, id, dur }: { kind: 'in' | 'out' | 'loop'; id: string; dur: number }) {
  const [t, setT] = useState<number | null>(null);
  const live = t !== null;
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = () => { setT((performance.now() - t0) / 1000); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live]);
  const st: AnimStyle = kind === 'in' ? { animation: id, animInDur: dur } : kind === 'out' ? { animOut: id, animOutDur: dur } : { animLoop: id };
  // One cycle: In plays then holds; Out holds then plays; then a short gap.
  const len = kind === 'loop' ? 1.4 : dur + 0.7;
  const cycle = len + (kind === 'loop' ? 0 : 0.35);
  const local = live ? t! % cycle : 0;
  const f = !live ? { opacity: 1, scaleX: 1, scaleY: 1, rotate: 0, pin: 1, pout: 0 } : local <= len ? captionAnimFrame(st, local, 0, len) : null;
  const letters = ['A', 'a'];
  const shown = id === 'typewriter' && f ? revealCount(letters.length, f.pin) : letters.length;
  return (
    <span className="w-full h-10 rounded checker flex items-center justify-center overflow-hidden"
      onMouseEnter={() => setT(0)} onMouseLeave={() => setT(null)}>
      <span className="font-extrabold text-sm text-white inline-block" style={{
        textShadow: outline,
        opacity: f ? f.opacity : 0,
        transform: f ? `scale(${f.scaleX}, ${f.scaleY}) rotate(${f.rotate}deg)` : undefined,
      }}>
        {letters.map((l, i) => <span key={i} style={{ visibility: i < shown ? 'visible' : 'hidden' }}>{l}</span>)}
      </span>
    </span>
  );
}

function AnimGrid<T extends string>({ title, kind, items, value, onPick, dur, onDur }: {
  title: string; kind: 'in' | 'out' | 'loop'; items: [T, string][]; value: T; onPick: (v: T) => void; dur?: number; onDur?: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="sec-head">{title}</h3>
      <div className="grid grid-cols-3 gap-2">
        {items.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)} title={`${label} (hover to preview)`}
            className={`flex flex-col items-center gap-1 p-1 rounded-md ${value === id ? 'bg-sel ring-1 ring-mint' : 'bg-raised hover:bg-hover'}`}>
            <AnimTile kind={kind} id={id} dur={dur ?? DEFAULT_ANIM_DUR} />
            <span className={`text-[11px] max-w-full truncate ${value === id ? 'text-mint' : 'text-muted'}`}>{label}</span>
          </button>
        ))}
      </div>
      {onDur && (
        <div className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-2 text-xs">
          <span className="prop-label">Duration</span>
          <input type="range" min={0.1} max={1} step={0.05} value={dur ?? DEFAULT_ANIM_DUR} disabled={value === 'none'}
            onChange={(e) => onDur(Number(e.target.value))} className="flex-1 min-w-0 disabled:opacity-40" aria-label={`${title} duration`} />
          <span className="w-9 text-right tabular-nums text-muted">{(dur ?? DEFAULT_ANIM_DUR).toFixed(2)}s</span>
        </div>
      )}
    </div>
  );
}

function AnimationTab({ cap }: { cap: Caption }) {
  const setStyle = useSetStyle(cap);
  const st = cap.style;
  return (
    <>
      <AnimGrid title="In" kind="in" items={IN_ANIMS} value={st.animation} onPick={(v) => setStyle({ animation: v })}
        dur={st.animInDur ?? DEFAULT_ANIM_DUR} onDur={(v) => setStyle({ animInDur: v })} />
      <AnimGrid title="Out" kind="out" items={OUT_ANIMS} value={st.animOut || 'none'} onPick={(v) => setStyle({ animOut: v })}
        dur={st.animOutDur ?? DEFAULT_ANIM_DUR} onDur={(v) => setStyle({ animOutDur: v })} />
      <AnimGrid title="Loop" kind="loop" items={LOOP_ANIMS} value={st.animLoop || 'none'} onPick={(v) => setStyle({ animLoop: v })} />
      <p className="m-0 text-faint text-xs leading-snug">On short captions In + Out are shortened so they never run longer than the caption.</p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Highlight
// ---------------------------------------------------------------------------

function HighlightTab({ cap }: { cap: Caption }) {
  const applyAll = useApplyAll(cap);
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
      <button type="button" className="btn-soft h-8 text-xs font-normal" onClick={() => applyAll('highlight')}>Apply highlight to all captions</button>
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

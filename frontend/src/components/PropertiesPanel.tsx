// Right panel (CapCut-style). One header per item, Basics first, everything else in collapsible sections.
// - nothing selected: hint + quick actions (Add caption / text / media), Project section (closed)
// - caption selected: tabs Style | Lines (stacked only) | Animate | Word highlight (plain captions only)
// - clip selected: clip info, photo duration / music volume, frame / speed / effects sections

import { useEffect, useState } from 'react';
import { useEditor, type PropsTab } from '../store/editorStore';
import { beginGesture, endGesture, undo, useProjectStore } from '../store/projectStore';
import { DEFAULT_ANIM_DUR, captionAnimFrame, revealCount, type AnimStyle } from '../../../shared/captionAnim.ts';
import { allPresets, useSettings } from '../store/settingsStore';
import { deleteSelection } from '../lib/editorActions';
import { DEPRECATED_PRESETS, HIGHLIGHT_SWATCHES, TEXT_SWATCHES, applyPreset } from '../lib/presets';
import FontPicker from './FontPicker';
import { LayerProps, MainClipExtras, TransitionProps } from './LayerProps';
import AppliedFx from './AppliedFx';
import BeatSync from './BeatSync';
import ClipTransform from './pro/ClipTransform';
import PremiumEditor from './PremiumEditor';
import SliderField from './SliderField';
import CaptionTransform from './CaptionTransform';
import LinesTab from './LinesTab';
import LineAnimTab, { SplitToLinesCard } from './LineAnimTab';
import { applyStackedToAll, isStacked, patchStackedLines, stackedSize, unstack, unstackNote, type StackPatch, type StackSection } from '../lib/stackStyle';
import { STYLE_SECTIONS, applyPositionToAll, setFollowVideo, applyStyleToAll, clipDur, fitMusicToVideo, setCaptionText, timelineDuration, videoDuration } from '../lib/projectOps';
import { formatClock, formatTenths } from '../lib/time';
import { DIMS } from './ExportDialog';
import type { AnimLoop, AnimOut, Animation, AudioClip, Caption, CaptionStyle } from '../types';
import { DangerButton, FieldRow, Help, Icons, MoreMenu, PanelHeader, Section, Segmented, swatchStyle } from './ui';

export const EMOJIS = ['🔥', '😂', '😍', '🙏', '👍', '👏', '💯', '✨', '🎉', '❤️', '😎', '🤔', '😮', '👉', '✅', '⚡', '💪', '🚀', '📌', '💰', '😅', '🥳', '🙌', '👀'];

const fieldCls = 'h-8 rounded-md bg-field px-2 text-[13px] w-full';
const Row = FieldRow;
const body = 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 flex flex-col gap-3 [&>*]:shrink-0';

export default function PropertiesPanel() {
  const selection = useEditor((s) => s.selection);
  const project = useProjectStore((s) => s.project)!;
  const cap = selection?.kind === 'caption' ? project.captions.find((c) => c.id === selection.id) : undefined;
  const clip = selection?.kind === 'video' ? project.videoTrack.find((c) => c.id === selection.id) : undefined;
  const music = selection?.kind === 'music' ? project.musicTrack.find((c) => c.id === selection.id) : undefined;
  const item = clip ?? music;
  const name = item ? project.media.find((m) => m.id === item.mediaId)?.name : undefined;

  if (selection?.kind === 'layer') return <LayerProps id={selection.id} />;
  if (selection?.kind === 'transition') return <TransitionProps clipId={selection.id} />;
  return (
    <aside aria-label="Properties" className="h-full bg-panel flex flex-col min-w-0 text-[13px]">
      {cap ? <CaptionProps cap={cap} /> : item ? (
        <>
          <PanelHeader title={clip ? 'Video clip' : 'Music clip'} detail={name ? <span title={name}>· {name}</span> : undefined} />
          <div className={body}>
            {clip ? <ClipProps kind="video" id={clip.id} /> : <ClipProps kind="music" id={music!.id} />}
          </div>
        </>
      ) : <NothingSelected />}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Nothing selected + Project
// ---------------------------------------------------------------------------

function NothingSelected() {
  return (
    <>
      <PanelHeader title="Properties" />
      <div className={body}>
        <p className="m-0 text-[13px] text-muted leading-snug">Select something on the timeline or video to edit it</p>
        <Section id="props.project" title="Project" help="Frame size and settings for the whole video."><ProjectProps /></Section>
      </div>
    </>
  );
}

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

/** Tabs that apply to this caption (Lines only when stacked, Word highlight only for plain captions). */
export function captionTabs(cap: Caption): [PropsTab, string][] {
  const stacked = isStacked(cap);
  return [
    ['text', 'Style'],
    ...(stacked ? [['lines', 'Lines'] as [PropsTab, string]] : []),
    ['animation', 'Animate'],
    ...(!stacked && !cap.style.premium ? [['highlight', 'Word highlight'] as [PropsTab, string]] : []),
  ];
}

function CaptionProps({ cap }: { cap: Caption }) {
  const want = useEditor((s) => s.propsTab);
  const set = useEditor((s) => s.set);
  const tabs = captionTabs(cap);
  const tab: PropsTab = tabs.some(([id]) => id === want) ? want : 'text';
  const stacked = isStacked(cap);
  const group = useEditor((s) => s.group);
  const selectGroup = useEditor((s) => s.selectGroup);
  const total = useProjectStore((s) => s.project?.captions.length ?? 0);
  const many = group.length > 1;
  return (
    <>
      <PanelHeader title={many ? `${group.length} captions` : stacked ? 'Stacked caption' : 'Caption'} detail={many ? '· edits apply to all' : `· ${formatTenths(cap.start)}–${formatTenths(cap.end)}`} />
      <div className="shrink-0 flex items-center gap-2 px-3 py-1.5 border-b border-line text-xs text-muted">
        {many ? (
          <>
            <span className="flex-1 min-w-0 truncate">Style, position and size changes go to all {group.length}. Esc to finish.</span>
            <button type="button" className="text-mint underline" onClick={() => selectGroup([cap.id])}>Only this one</button>
          </>
        ) : (
          <>
            <span className="flex-1 min-w-0 truncate">Ctrl+A selects all captions and lines to edit together.</span>
            {total > 1 && <button type="button" className="text-mint underline shrink-0" onClick={() => selectGroup(useProjectStore.getState().project!.captions.map((c) => c.id))}>Select all {total}</button>}
          </>
        )}
      </div>
      <div role="tablist" aria-label="Caption properties" className="flex shrink-0 h-10 border-b border-line">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => set({ propsTab: id })}
            className={`relative flex-1 min-w-0 h-10 px-1 text-[13px] whitespace-nowrap ${tab === id ? 'text-mint font-semibold' : 'text-muted hover:text-ink'}`}>
            {label}
            {tab === id && <span aria-hidden="true" className="absolute left-3 right-3 bottom-0 h-0.5 rounded bg-mint" />}
          </button>
        ))}
      </div>
      {/* min-h-0: lets the panel scroll inside the flex column (nothing cut off at the bottom). */}
      <div role="tabpanel" key={tab} className={body}>
        {tab === 'text' && <TextTab cap={cap} />}
        {tab === 'lines' && <LinesTab cap={cap} />}
        {tab === 'animation' && (stacked ? <LineAnimTab cap={cap} /> : cap.style.premium ? (
          <>
            <p className="m-0 text-muted text-xs leading-snug">Entrance and word effects of “{cap.style.premium.name}” are in the <button type="button" className="text-mint underline" onClick={() => set({ propsTab: 'text' })}>Style tab</button>.</p>
            <SplitToLinesCard cap={cap} />
          </>
        ) : <AnimationTab cap={cap} />)}
        {tab === 'highlight' && <HighlightTab cap={cap} />}
      </div>
      {tab === 'text' && <ApplyAllFooter cap={cap} section="text" />}
      {tab === 'animation' && !cap.style.premium && !stacked && <ApplyAllFooter cap={cap} section="animation" />}
    </>
  );
}

/** "Move with video": the caption rides the main clip's zoom and pan (canvas captions only: stacked / premium). */
function FollowVideoRow({ cap }: { cap: Caption }) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  const canvas = !!cap.style.premium || isStacked(cap);
  const on = !!cap.followVideo;
  const tip = canvas
    ? 'The caption zooms and pans with the shot (the clip\'s framing and its timed zoom / pan ranges), like text stuck to the picture. Its own line loops still play on top. Positions are set as seen at 100 % framing.'
    : 'Only stacked or premium-style captions can move with the video (simple captions are burned by the subtitle renderer). Use a look or split it into lines first.';
  return (
    <div className="flex items-center gap-2 mb-2">
      <label className={`flex items-center gap-2 text-xs flex-1 min-w-0 ${canvas ? '' : 'opacity-50'}`} title={tip}>
        <input type="checkbox" checked={on && canvas} disabled={!canvas} aria-label="Move with video"
          onChange={(e) => update((p) => setFollowVideo(p, cap.id, e.target.checked))} />
        <span className="truncate">Move with video (zoom and pan with the shot)</span>
      </label>
      {canvas && (
        <button type="button" className="text-xs text-mint underline shrink-0" title={`Turn Move with video ${on ? 'on' : 'off'} for every caption (one undo step)`}
          onClick={() => { update((p) => setFollowVideo(p, null, on)); toast({ kind: 'success', text: `Move with video ${on ? 'on' : 'off'} for all captions`, action: { label: 'Undo', run: () => undo() } }); }}>
          Apply to all captions
        </button>
      )}
    </div>
  );
}
/** Copy a style section from this caption to all captions: one undo step + toast with Undo. */
function useApplyAll(cap: Caption) {
  const update = useProjectStore((s) => s.update);
  const toast = useEditor((s) => s.toast);
  return (section: keyof typeof STYLE_SECTIONS) => {
    const n = useProjectStore.getState().project?.captions.length ?? 0;
    // The Style tab's footer button also copies where the caption sits (position + width).
    const stackSecs: StackSection[] = section === 'text' ? ['font', 'size', 'colour'] : (['font', 'size', 'colour'] as const).filter((s) => s === section);
    update((p) => {
      const q = section === 'text' ? applyPositionToAll(applyStyleToAll(p, cap.id, STYLE_SECTIONS[section]), cap.id) : applyStyleToAll(p, cap.id, STYLE_SECTIONS[section]);
      return stackSecs.length ? applyStackedToAll(q, cap.id, stackSecs) : q;
    });
    toast({ kind: 'success', text: `Applied to ${n} caption${n === 1 ? '' : 's'}`, action: { label: 'Undo', run: () => undo() } });
  };
}

/** Footer: "Apply to all captions" + a menu to copy just one part of the style. */
function ApplyAllFooter({ cap, section }: { cap: Caption; section: 'text' | 'animation' }) {
  const applyAll = useApplyAll(cap);
  const stacked = isStacked(cap);
  const parts: [keyof typeof STYLE_SECTIONS, string][] = [['font', 'Font'], ['size', 'Size'], ['colour', 'Colour'],
    ...(!stacked && !cap.style.premium ? ([['alignment', 'Alignment'], ['stroke', 'Stroke'], ['shadow', 'Shadow'], ['background', 'Background'], ['spacing', 'Line spacing']] as [keyof typeof STYLE_SECTIONS, string][]) : [])];
  return (
    <div className="shrink-0 border-t border-line p-3 bg-panel flex gap-2">
      <button type="button" className="btn-soft h-8 flex-1 text-xs" onClick={() => applyAll(section)}
        title={section === 'text' ? 'Copy font, size, colour, stroke, shadow, background, alignment and spacing and position (not text or timing)' : 'Copy In / Out / Loop animations and durations'}>
        Apply to all captions
      </button>
      {section === 'text' && (
        <MoreMenu iconOnly label="Apply one part to all captions"
          items={parts.map(([id, label]) => ({ label: `Apply ${label.toLowerCase()} only`, aria: `Apply ${label.toLowerCase()} to all captions`, run: () => applyAll(id) }))} />
      )}
    </div>
  );
}

function useSetStyle(cap: Caption) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  // Any manual change detaches the caption from its preset name.
  return (patch: Partial<CaptionStyle>) => updateCaption(cap.id, (c) => {
    const sp: StackPatch = { font: patch.font, italic: patch.italic, size: patch.size, color: patch.color };
    const next = isStacked(c) ? patchStackedLines(c, sp) : c;
    return { ...next, style: { ...c.style, ...patch, preset: patch.preset ?? undefined } };
  }, true);
}

function TextTab({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const toast = useEditor((s) => s.toast);
  const { userPresets, savePreset } = useSettings();
  const presets = allPresets(userPresets);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [presetName, setPresetName] = useState<string | null>(null);
  const setStyle = useSetStyle(cap);
  const st = cap.style;
  const stacked = isStacked(cap);
  const premium = !!cap.style.premium && !stacked;
  const size = stacked ? stackedSize(cap) : st.size;
  const set = useEditor((s) => s.set);
  const pickPreset = (name: string, p: CaptionStyle) => {
    updateCaption(cap.id, (c) => { const u = unstack(c); return { ...u, style: applyPreset(u.style, p, name) }; }, true);
    if (stacked) toast({ kind: 'success', text: `“${name}” applied${unstackNote(1)}` });
  };

  return (
    <>
      <Section id="cap.basics" title="Basics" open help="The caption text and its timing. Change the words here or on the timeline.">
        <div className="relative">
          <label className="sr-only" htmlFor="cap-text">Caption text (Enter = new line)</label>
          <textarea id="cap-text" rows={2} value={cap.text} onBlur={endGesture}
            onChange={(e) => { beginGesture(); updateCaption(cap.id, (c) => setCaptionText(c, e.target.value)); }}
            className="w-full rounded-md bg-field text-ink pl-2 pr-9 py-1.5 leading-normal resize-y block" />
          <button type="button" aria-label="Emoji" title="Add an emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)}
            className="absolute right-1 top-1 w-7 h-7 rounded-md text-muted hover:text-ink hover:bg-hover flex items-center justify-center"><Icons.Smile size={15} /></button>
          {emojiOpen && (
            <div role="dialog" aria-label="Pick an emoji" className="absolute top-9 right-0 z-20 bg-raised rounded-lg p-1.5 grid grid-cols-6 gap-0.5 shadow-xl">
              {EMOJIS.map((em) => (
                <button key={em} type="button" aria-label={`Add ${em}`} className="w-8 h-8 rounded hover:bg-sel text-base"
                  onClick={() => { updateCaption(cap.id, (c) => ({ ...c, text: `${c.text} ${em}` })); setEmojiOpen(false); }}>{em}</button>
              ))}
            </div>
          )}
        </div>
        {stacked && (
          <p className="m-0 text-xs text-muted truncate" title="Changes here go to every line of this stacked caption">
            Changes go to every line. <button type="button" className="text-mint underline" onClick={() => set({ propsTab: 'lines' })}>Edit one line</button>
          </p>
        )}
        {!premium && (
          <>
            <Row label="Font">
              <div className="flex-1 min-w-0"><FontPicker value={st.font} onChange={(font) => setStyle({ font })} /></div>
              <button type="button" aria-label="Italic" title="Italic (weight comes with the font)" aria-pressed={!!st.italic} onClick={() => setStyle({ italic: !st.italic })}
                className={`w-8 h-8 shrink-0 rounded-md flex items-center justify-center ${st.italic ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}><Icons.Italic size={14} /></button>
            </Row>
            <Row label="Size"><SliderField className="flex-1" label="Font size" min={16} max={300} step={1} unit="px" value={size} onChange={(v) => setStyle({ size: v })} /></Row>
            <Row label="Colour"><Swatches list={TEXT_SWATCHES} value={st.color} onPick={(hex) => setStyle({ color: hex })} label="text colour" /></Row>
          </>
        )}
      </Section>
      {premium && <PremiumEditor cap={cap} />}
      <Section id="cap.position" title="Position & size" help="Move and resize the caption. You can also drag it on the video."><FollowVideoRow cap={cap} /><CaptionTransform cap={cap} /></Section>
      {!stacked && !premium && (
        <Section id="cap.details" title="Style details" help="Font, size, colour, outline and shadow for this caption.">
          <Row label="Alignment">
            <Segmented label="Align" size="sm" value={st.align} className="!p-[3px]"
              options={[
                { value: 'left', label: <Icons.AlignL size={14} />, aria: 'Left' },
                { value: 'center', label: <Icons.AlignC size={14} />, aria: 'Centre' },
                { value: 'right', label: <Icons.AlignR size={14} />, aria: 'Right' },
              ]} onChange={(align) => setStyle({ align })} />
          </Row>
          <Row label="Stroke">
            <ColorDot value={st.stroke} onPick={(hex) => setStyle({ stroke: hex })} label="Stroke colour" />
            <SliderField className="flex-1" label="Stroke width" min={0} max={12} step={1} unit="px" value={st.strokeWidth} onChange={(v) => setStyle({ strokeWidth: v })} />
          </Row>
          <Row label="Shadow">
            <SliderField className="flex-1" label="Shadow depth" min={0} max={12} step={1} unit="px" value={st.shadow ?? 0} onChange={(v) => setStyle({ shadow: v })} />
          </Row>
          <Row label="Background">
            <button type="button" aria-pressed={!st.bg} onClick={() => setStyle({ bg: undefined })} className={`h-7 px-2 rounded-md text-xs ${!st.bg ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}>None</button>
            <ColorDot value={st.bg ? st.bg.slice(0, 7) : '#000000'} onPick={(hex) => setStyle({ bg: hex + 'b3' })} label="Background colour" />
            {st.bg && <span className="text-faint">70% opacity</span>}
          </Row>
          <Row label="Line spacing">
            <SliderField className="flex-1" label="Line spacing" min={0.8} max={2} step={0.1} unit="×" value={st.lineSpacing} onChange={(v) => setStyle({ lineSpacing: v })} />
          </Row>
        </Section>
      )}
      {!premium && (
        <Section id="cap.presets" title="Presets" help="Quick looks for this caption. More looks are in the Styles tab on the left.">
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(presets).filter(([name]) => !DEPRECATED_PRESETS.has(name) || name === cap.style.preset).map(([name, p]) => (
              <button key={name} type="button" aria-pressed={st.preset === name} onClick={() => pickPreset(name, p)}
                title={name}
                className={`h-9 rounded-md bg-field text-ink font-bold truncate px-2 ${st.preset === name ? 'ring-1 ring-mint' : ''}`}
                style={{ fontFamily: p.font }}>{name}</button>
            ))}
          </div>
          {presetName === null ? (
            <button type="button" onClick={() => setPresetName('My style')} className="btn-soft h-8 text-xs"><Icons.Plus size={13} />Save current as preset</button>
          ) : (
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = presetName.trim(); if (n) { savePreset(n, st); setStyle({ preset: n }); toast({ kind: 'success', text: `Saved preset “${n}”` }); } setPresetName(null); }}>
              <label className="sr-only" htmlFor="preset-name">Preset name</label>
              <input id="preset-name" autoFocus value={presetName} onChange={(e) => setPresetName(e.target.value)} className={`${fieldCls} flex-1`} />
              <button type="submit" className="btn-primary h-8 px-3 text-xs">Save</button>
            </form>
          )}
        </Section>
      )}
      {!stacked && (
        <Section id="cap.linebyline" title="Line by line" help="Show this caption line by line, or give it the Story look. Then every line is its own layer: drag it on the video and change its font, size and colour.">
          <LinesTab cap={cap} />
        </Section>
      )}
      <DangerButton onClick={deleteSelection} className="mt-1"><Icons.Trash size={14} />Delete caption</DangerButton>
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
        <SliderField className="text-xs" text="Duration" textClass="prop-label w-[88px] shrink-0" label={`${title} duration`} min={0.1} max={1} step={0.05} unit="s"
          value={dur ?? DEFAULT_ANIM_DUR} disabled={value === 'none'} onChange={onDur} />
      )}
    </div>
  );
}

function AnimationTab({ cap }: { cap: Caption }) {
  const setStyle = useSetStyle(cap);
  const st = cap.style;
  return (
    <>
      <Section id="cap.anim.in" title="In" open help="Hover a tile to preview it. On short captions In + Out are shortened so they never run longer than the caption.">
        <AnimGrid title="In" kind="in" items={IN_ANIMS} value={st.animation} onPick={(v) => setStyle({ animation: v })}
          dur={st.animInDur ?? DEFAULT_ANIM_DUR} onDur={(v) => setStyle({ animInDur: v })} />
      </Section>
      <Section id="cap.anim.out" title="Out">
        <AnimGrid title="Out" kind="out" items={OUT_ANIMS} value={st.animOut || 'none'} onPick={(v) => setStyle({ animOut: v })}
          dur={st.animOutDur ?? DEFAULT_ANIM_DUR} onDur={(v) => setStyle({ animOutDur: v })} />
      </Section>
      <Section id="cap.anim.loop" title="Loop">
        <AnimGrid title="Loop" kind="loop" items={LOOP_ANIMS} value={st.animLoop || 'none'} onPick={(v) => setStyle({ animLoop: v })} />
      </Section>
      <Section id="cap.anim.lines" title="Animate each line separately" help="Splits this caption into lines (same look) so every line gets its own entrance, exit and loop.">
        <SplitToLinesCard cap={cap} />
      </Section>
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
      <Section id="cap.highlight" title="Word highlight" open help="The current word gets a pill in the highlight colour. Keywords (from “Auto-highlight keywords”) use the keyword colour.">
        <label className="flex items-center gap-2 min-h-[28px]">
          <input type="checkbox" className="w-4 h-4" checked={st.wordHighlight} onChange={(e) => setStyle({ wordHighlight: e.target.checked })} />
          Word-by-word highlight
        </label>
        <Row label="Highlight"><Swatches list={HIGHLIGHT_SWATCHES} value={st.highlightColor} onPick={(hex) => setStyle({ highlightColor: hex })} label="highlight colour" /></Row>
        <Row label="Keywords"><Swatches list={HIGHLIGHT_SWATCHES} value={st.keywordColor || st.highlightColor} onPick={(hex) => setStyle({ keywordColor: hex })} label="keyword colour" /></Row>
      </Section>
      <button type="button" className="btn-soft h-8 text-xs" onClick={() => applyAll('highlight')}>Apply highlight to all captions</button>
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
        style={{ border: custom ? '2px solid #4b9cf5' : '1px dashed #3a3a42', background: custom ? value : 'transparent' }}>
        <span className="sr-only">Custom {label}</span>
        {!custom && <Icons.Plus size={12} className="absolute inset-0 m-auto text-muted" />}
        <input type="color" value={value.slice(0, 7)} onChange={(e) => onPick(e.target.value)} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
      </label>
    </div>
  );
}

/** Music fade in / out sliders (one undo step per drag) + Fit to video when the clip runs past the video end. */
function MusicFades({ id, clip }: { id: string; clip: AudioClip }) {
  const project = useProjectStore((s) => s.project)!;
  const update = useProjectStore((s) => s.update);
  const v = videoDuration(project);
  const len = clipDur(clip);
  const set = (key: 'fadeIn' | 'fadeOut', val: number) => {
    const f = Math.round(Math.min(5, len, Math.max(0, val)) * 10) / 10;
    update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === id ? { ...c, [key]: f } : c)) }));
  };
  const slider = (key: 'fadeIn' | 'fadeOut', label: string) => (
    <Row label={label}>
      <SliderField className="flex-1" label={label} min={0} max={5} step={0.1} unit="s" value={clip[key] ?? 0} onChange={(v) => set(key, v)} />
    </Row>
  );
  return (
    <>
      {slider('fadeIn', 'Fade in')}
      {slider('fadeOut', 'Fade out')}
      <div className="flex gap-1.5">
        <button type="button" className="btn-soft h-7 flex-1 text-xs" onClick={() => set('fadeIn', 1)}>Fade in 1 s</button>
        <button type="button" className="btn-soft h-7 flex-1 text-xs" onClick={() => set('fadeOut', 2)}>Fade out 2 s</button>
      </div>
      {v > 0 && clip.trackStart < v - 0.1 && clip.trackStart + len > v + 0.001 && (
        <button type="button" className="btn-soft h-8 text-xs" title="Trim the music to end with the video, with a 2 s fade out"
          onClick={() => update((p) => fitMusicToVideo(p, id))}>Fit to video</button>
      )}
    </>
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
      {kind === 'video' && <ClipTransform clip={clip} />}
      <Section id="clip.basics" title="Basics"
        help={`Drag the clip edges on the timeline to trim. ${kind === 'video' ? 'Drag a clip to reorder; its captions move with it.' : 'Drag the clip to move it.'}`}>
        <Row label="Starts at"><span className="tabular-nums">{formatTenths(clip.trackStart)}</span></Row>
        <Row label="Length"><span className="tabular-nums">{formatTenths(clipDur(clip))}</span></Row>
        <Row label="From source"><span className="tabular-nums">{formatTenths(clip.in)} → {formatTenths(clip.out)}</span></Row>
        {kind === 'video' && media?.kind === 'image' && (
          <Row label="Show for (s)">
            <input type="number" min={0.5} max={60} step={0.5} value={clipDur(clip)} className={`${fieldCls} text-right tabular-nums`}
              onChange={(e) => {
                const d = Math.max(0.5, Number(e.target.value) || 0.5);
                update((p) => ({ ...p, videoTrack: p.videoTrack.map((c) => (c.id === id ? { ...c, out: c.in + d } : c)) }));
              }} />
          </Row>
        )}
        {kind === 'music' && (
          <Row label="Volume">
            <SliderField className="flex-1" label="Volume" min={0} max={1.5} step={0.05} unit="%" scale={100} value={vol}
              onChange={(v) => update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === id ? { ...c, volume: v } : c)) }))} />
          </Row>
        )}
        {kind === 'music' && (
          <label className="flex items-center gap-2 min-h-[28px]" title="The music gets 12 dB quieter while you speak">
            <input type="checkbox" className="w-4 h-4" checked={!!(clip as { duck?: boolean }).duck}
              onChange={(e) => { const duck = e.target.checked; update((p) => ({ ...p, musicTrack: p.musicTrack.map((c) => (c.id === id ? { ...c, duck } : c)) })); }} />
            Duck under voice
            <Help text="The music gets 12 dB quieter while you speak" />
          </label>
        )}
      </Section>
      {kind === 'video' && <AppliedFx target={{ kind: 'clip', id }} />}
      {kind === 'video' && <MainClipExtras id={id} />}
      {kind === 'music' && <Section id="clip.fades" title="Fades"><MusicFades id={id} clip={clip as AudioClip} /></Section>}
      {kind === 'music' && <Section id="clip.beats" title="Beat sync" help="Finds the beat of this music and marks it on the ruler. Then make the picture zoom on the beat. Everything stays on your computer."><BeatSync id={id} /></Section>}
      <DangerButton onClick={deleteSelection} className="mt-1"><Icons.Trash size={14} />Delete clip</DangerButton>
    </>
  );
}

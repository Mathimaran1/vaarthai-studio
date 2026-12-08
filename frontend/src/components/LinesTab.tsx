// "Lines" tab of a caption: up to 3 line cards (drag to reorder), each with its own text,
// font, size, weight / italic, ALL CAPS, letter-spacing, colour and soft shadow.
// Every change is one undo step (sliders and text boxes group their whole drag / typing).

import { useEffect, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { MAX_LINES, stackFamilies, familyStyles, type CaptionLine } from '../../../shared/stack.ts';
import { addLine, applyLineStyleToAll, setLinesTogether, setLineAcross, applyStoryStack, deleteLine, frameOf, lineByLine, lineByLineAll, makeStacked, reorderLines, restyleLines, setLine } from '../lib/stackOps';
import NumberField from './NumberField';
import SliderField from './SliderField';
import { defaultNumberPop, lookRoleStyle, storyLookId } from '../lib/storyLooks';
import type { Caption } from '../types';
import { Icons, MoreMenu, Section } from './ui';
import { useSettings } from '../store/settingsStore';

const field = 'h-8 rounded-md bg-field border border-line px-2 text-[13px] text-ink min-w-0';

export default function LinesTab({ cap }: { cap: Caption }) {
  const update = useProjectStore((s) => s.update);
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const lineIndex = useEditor((s) => s.lineIndex);
  const linesTogether = useEditor((s) => s.linesTogether);
  const edSet = useEditor((s) => s.set);
  const toast = useEditor((s) => s.toast);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  if (!cap.stacked || !cap.lines?.length) {
    // Shown inside the Style tab's "Line by line" section (the help text sits on the section title).
    return (
      <div className="flex gap-2">
        <button type="button" className="btn-primary h-8 flex-1 min-w-0 text-xs" title="Each line keeps this caption's font, size, colour, outline and highlight, and appears one at a time"
          onClick={() => updateCaption(cap.id, (c) => lineByLine(c, ratio))}>Show line by line</button>
        <MoreMenu items={[
          { label: 'Story stack look', run: () => updateCaption(cap.id, (c) => applyStoryStack(makeStacked(c, ratio), ratio)) },
          { label: 'Line by line for all captions', title: 'Every caption keeps its own style and shows line by line (one undo step)',
            run: () => { update((p) => lineByLineAll(p)); toast({ kind: 'success', text: 'Every caption now shows line by line' }); } },
        ]} />
      </div>
    );
  }

  const lines = cap.lines;
  const sel = Math.min(lineIndex, lines.length - 1);
  const together = linesTogether && lines.length > 1;
  const group = useEditor((s) => s.group);
  const ids = group.length > 1 && group.includes(cap.id) ? group : [cap.id];
  const set = (i: number, patch: Partial<CaptionLine>) => {
    if (ids.length > 1 && patch.text === undefined) update((p) => setLineAcross(p, ids, cap.id, i, patch, together)); // all selected captions
    else updateCaption(cap.id, (c) => (together ? setLinesTogether(c, i, patch) : setLine(c, i, patch)));
  };
  const { W, H } = frameOf(ratio);

  return (
    <div className="flex flex-col gap-3">
      <LineHint />
      {lines.length > 1 && (
        <label className="flex items-center gap-2 text-[13px] min-h-7" title="Font, size, colour, shadow and position changes go to every line (each line keeps its own text)">
          <input type="checkbox" className="w-4 h-4" checked={together} onChange={(e) => edSet({ linesTogether: e.target.checked })} />
          Edit all {lines.length} lines together
        </label>
      )}
      <label className="flex items-center gap-2 text-[13px] min-h-7">
        <input type="checkbox" className="w-4 h-4" checked={cap.lineTiming === 'onebyone'} onChange={(e) => updateCaption(cap.id, { lineTiming: e.target.checked ? 'onebyone' : 'together' })} />
        Show lines one at a time
      </label>
      <div className="flex gap-2">
        <button type="button" className="btn-primary h-8 flex-1 text-xs" title="Story look: up to 3 lines, the key line in the big style"
          onClick={() => updateCaption(cap.id, (c) => applyStoryStack(c, ratio))}>Story look</button>
        <MoreMenu items={[
          { label: 'Reset to caption style', title: "Rebuild the lines from the caption's style (premium look included): font, size, colours, gradient, glow, shadow, keyword",
            run: () => updateCaption(cap.id, (c) => restyleLines(c, ratio)) },
          { label: 'Unstack', danger: true, title: 'Back to one text block (the caption style draws it again)', run: () => updateCaption(cap.id, { stacked: false }) },
        ]} />
      </div>
      {lines.map((l, i) => (
        <div key={i} draggable onDragStart={(e) => { if ((e.target as HTMLElement).dataset.grip == null) { e.preventDefault(); return; } setDragFrom(i); }}
          onDragOver={(e) => { if (dragFrom != null) e.preventDefault(); }}
          onDrop={() => { if (dragFrom != null && dragFrom !== i) { updateCaption(cap.id, (c) => reorderLines(c, dragFrom, i)); edSet({ lineIndex: i }); } setDragFrom(null); }}
          onDragEnd={() => setDragFrom(null)}
          onFocusCapture={() => sel !== i && edSet({ lineIndex: i })} onPointerDownCapture={() => sel !== i && edSet({ lineIndex: i })}
          aria-label={`Line ${i + 1}`} role="group"
          className={`rounded-lg border p-2 flex flex-col gap-2 ${i === sel || together ? 'border-mint' : 'border-line'}`}>
          <div className="flex items-center gap-2">
            <span data-grip="" draggable title="Drag to reorder" className="cursor-grab text-faint select-none">⠿</span>
            <span className="text-xs font-semibold flex-1">Line {i + 1}</span>
            <button type="button" className="text-xs text-mint hover:underline" title={`Animation of line ${i + 1}`}
              onClick={() => edSet({ lineIndex: i, propsTab: 'animation' })}>Animate</button>
            <button type="button" aria-label={`Delete line ${i + 1}`} title="Delete line" disabled={lines.length <= 1}
              onClick={() => { updateCaption(cap.id, (c) => deleteLine(c, i)); edSet({ lineIndex: Math.max(0, i - 1) }); }}
              className="w-7 h-7 rounded-md text-muted hover:text-ink hover:bg-hover disabled:opacity-30 flex items-center justify-center"><Icons.Trash size={13} /></button>
          </div>
          <input aria-label={`Line ${i + 1} text`} value={l.text} className={field}
            onChange={(e) => { beginGesture(); set(i, { text: e.target.value }); }} onBlur={endGesture} />
          <select aria-label="Font" value={l.fontFamily} className={field}
            onChange={(e) => {
              const fam = e.target.value;
              const st = familyStyles(fam);
              const keep = st.find((s) => s.weight === l.weight && s.italic === !!l.italic) ?? st.find((s) => s.italic === !!l.italic) ?? st[0];
              set(i, { fontFamily: fam, weight: keep.weight, italic: keep.italic || undefined });
            }}>
            {stackFamilies().map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Colour" title="Colour" value={l.color.slice(0, 7)} onChange={(e) => { beginGesture(); set(i, { color: e.target.value, fill: undefined }); }} onBlur={endGesture}
              className="w-8 h-8 shrink-0 rounded-md bg-field border border-line cursor-pointer" />
            <div className="flex-1 min-w-0"><Range label="Size" min={12} max={300} step={1} value={l.size} onChange={(v) => set(i, { size: v })} /></div>
          </div>
          <Section id="line.position" title="Position & size">
            <LinePosition l={l} onChange={(patch) => set(i, patch)} W={W} H={H} />
          </Section>
          <Section id="line.details" title="Style details">
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex gap-1 items-center">
                <select aria-label="Weight" value={l.weight} className={`${field} w-20`} onChange={(e) => set(i, { weight: Number(e.target.value) })}>
                  {[...new Set(familyStyles(l.fontFamily).filter((s) => s.italic === !!l.italic).map((s) => s.weight))].map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
                <button type="button" aria-label="Italic" aria-pressed={!!l.italic}
                  disabled={!familyStyles(l.fontFamily).some((s) => s.italic !== !!l.italic)}
                  onClick={() => {
                    const it = !l.italic;
                    const st = familyStyles(l.fontFamily).filter((s) => s.italic === it);
                    set(i, { italic: it || undefined, weight: (st.find((s) => s.weight === l.weight) ?? st[0]).weight });
                  }}
                  className={`w-8 h-8 rounded-md flex items-center justify-center disabled:opacity-30 ${l.italic ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}><Icons.Italic size={14} /></button>
                <button type="button" aria-label="All caps" aria-pressed={!!l.uppercase} onClick={() => set(i, { uppercase: !l.uppercase || undefined })}
                  className={`h-8 px-2 rounded-md text-[11px] font-bold ${l.uppercase ? 'text-mint bg-sel' : 'text-muted bg-field hover:bg-hover'}`}>ALL CAPS</button>
              </div>
              <Range label="Letter spacing" min={-10} max={30} step={0.5} value={l.letterSpacing} onChange={(v) => set(i, { letterSpacing: v })} />
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={(!!l.shadow && l.shadow.opacity > 0) || !!l.shadows?.length}
                  onChange={(e) => set(i, { shadow: e.target.checked ? { blur: 14, x: 0, y: 4, opacity: 0.7, color: '#000000' } : undefined, shadows: undefined })} />
                Soft shadow
              </label>
              {l.shadow && l.shadow.opacity > 0 && (
                <>
                  <Range label="Shadow blur" min={0} max={60} step={1} value={l.shadow.blur} onChange={(v) => set(i, { shadow: { ...l.shadow!, blur: v } })} />
                  <Range label="Shadow offset" min={-30} max={30} step={1} value={l.shadow.y} onChange={(v) => set(i, { shadow: { ...l.shadow!, y: v } })} />
                  <Range label="Shadow opacity" min={0.05} max={1} step={0.05} value={l.shadow.opacity} unit="%" scale={100} onChange={(v) => set(i, { shadow: { ...l.shadow!, opacity: v } })} />
                </>
              )}
              <button type="button" className="btn-soft h-8 text-xs"
                onClick={() => {
                  update((p) => applyLineStyleToAll(p, cap.id, i));
                  toast({ kind: 'success', text: `Line ${i + 1} style applied to line ${i + 1} of every stacked caption.` });
                }}>Apply to line {i + 1} of all captions</button>
            </div>
          </Section>
        </div>
      ))}
      <button type="button" disabled={lines.length >= MAX_LINES} className="btn-soft h-8 text-xs disabled:opacity-40"
        onClick={() => { updateCaption(cap.id, (c) => addLine(c, ratio, lookRoleStyle(c, storyLookId(useSettings.getState().storyWhite, useSettings.getState().storyThree)))); edSet({ lineIndex: lines.length }); }}>+ Add line</button>
      <NumberPopCard cap={cap} />
    </div>
  );
}

/** The big number shown with a caption that has digits (made by a Stacked look). Each change is one undo step. */
export function NumberPopCard({ cap }: { cap: Caption }) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const zone = useProjectStore((s) => s.project?.faceZone);
  const lineIndex = useEditor((s) => s.lineIndex);
  const edSet = useEditor((s) => s.set);
  const np = cap.numberPop;
  const set = (patch: Partial<CaptionLine>) => updateCaption(cap.id, (c) => setLine(c, -1, patch));
  return (
    <div role="group" aria-label="Number pop" className={`rounded-lg border p-2 flex flex-col gap-2 ${np && lineIndex < 0 ? 'border-mint' : 'border-line'}`}
      onPointerDownCapture={() => np && lineIndex >= 0 && edSet({ lineIndex: -1 })}>
      <label className="flex items-center gap-2 text-xs font-semibold">
        <input type="checkbox" checked={!!np}
          onChange={(e) => {
            updateCaption(cap.id, (c) => ({ ...c, numberPop: e.target.checked ? defaultNumberPop(c, ratio, zone) : undefined }));
            edSet({ lineIndex: e.target.checked ? -1 : 0, lineFocus: false });
          }} />
        Number pop
      </label>
      {np && (
        <>
          <input aria-label="Number pop text" value={np.text} className={field}
            onChange={(e) => { beginGesture(); set({ text: e.target.value }); }} onBlur={endGesture} />
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Number pop colour" title="Colour" value={np.color.slice(0, 7)} onChange={(e) => { beginGesture(); set({ color: e.target.value }); }} onBlur={endGesture}
              className="w-8 h-8 shrink-0 rounded-md bg-field border border-line cursor-pointer" />
            <div className="flex-1 min-w-0"><Range label="Size" min={12} max={300} step={1} value={np.size} onChange={(v) => set({ size: v })} /></div>
          </div>
          <button type="button" className="h-7 rounded-md bg-field hover:bg-hover text-[11px] text-[#ffb4b4]"
            onClick={() => { updateCaption(cap.id, (c) => ({ ...c, numberPop: undefined })); edSet({ lineIndex: 0, lineFocus: false }); }}>Remove number pop</button>
        </>
      )}
    </div>
  );
}

function Range({ label, unit = 'px', ...p }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; unit?: string; scale?: number }) {
  return <SliderField label={label} text={label} unit={unit} {...p} />;
}

/** Compact Position & size grid of a line: X / Y (export px, centre), Width, Rotation, Opacity (Size is in the line basics). */
function LinePosition({ l, onChange, W, H }: { l: CaptionLine; onChange: (p: Partial<CaptionLine>) => void; W: number; H: number }) {
  return (
    <div className="grid grid-cols-3 gap-x-1.5 gap-y-1" role="group" aria-label="Line position and size">
      <NumberField label="X" unit="px" value={l.x} scale={W} min={0} max={W} onChange={(x) => onChange({ x: +x.toFixed(4) })} />
      <NumberField label="Y" unit="px" value={l.y} scale={H} min={0} max={H} onChange={(y) => onChange({ y: +y.toFixed(4) })} />
      <NumberField label="W" unit="%" title="Width of the line area (% of the frame width)" value={l.width} scale={100} min={5} max={100} onChange={(width) => onChange({ width: +width.toFixed(4) })} />
      <NumberField label="Rot" unit="°" title="Rotation" value={l.rotation ?? 0} min={-180} max={180} onChange={(r) => onChange({ rotation: r || undefined })} />
      <NumberField label="Op" unit="%" title="Opacity" value={l.opacity ?? 1} scale={100} min={0} max={100} onChange={(o) => onChange({ opacity: o >= 1 ? undefined : o })} />
    </div>
  );
}

/** One-time hint for stacked captions. */
export function LineHint() {
  const shown = useSettings((s) => !!s.hints.lineDrag);
  // Shown once: leaving the tab counts as seen, even without "Got it".
  useEffect(() => {
    const t0 = Date.now();
    return () => { if (Date.now() - t0 > 1000) useSettings.setState((s) => ({ hints: { ...s.hints, lineDrag: true } })); };
  }, []);
  if (shown) return null;
  return (
    <div className="flex items-center gap-2 rounded-md bg-sel px-2 py-1.5 text-xs" role="status">
      <span className="flex-1">Drag a line to move it. Ctrl+Z to undo.</span>
      <button type="button" className="text-mint" onClick={() => useSettings.setState((s) => ({ hints: { ...s.hints, lineDrag: true } }))}>Got it</button>
    </div>
  );
}

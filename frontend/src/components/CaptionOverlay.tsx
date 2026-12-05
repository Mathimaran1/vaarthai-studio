// Caption overlay, positioned relative to the rendered video frame.
// - captions where start <= t < end at (x, y) in % of the frame
// - CapCut-style bounding box: drag = move (clamped inside the frame, snaps to
//   centre lines within 2%), corner handles = font size, side handles = width
// - double-click = edit in place (Enter = new line, Esc = cancel)
// - word-by-word highlight, keyword colour, in / out / loop animation preview

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useEditor } from '../store/editorStore';
import { beginGesture, endGesture, useProjectStore } from '../store/projectStore';
import { activeCaptions, setCaptionText } from '../lib/projectOps';
import type { Caption } from '../types';
import { cssFontFamily, fontWeight } from '../lib/fonts';
import { premiumBounds } from '../lib/premium';

const SNAP = 0.02;

/** Outline via layered text-shadows (works everywhere, matches ASS outline). */
export function outlineShadow(width: number, color: string): string {
  if (width <= 0) return 'none';
  const steps = width > 3 ? 16 : 8;
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push(`${(Math.cos(a) * width).toFixed(2)}px ${(Math.sin(a) * width).toFixed(2)}px 0 ${color}`);
  }
  return out.join(',');
}

export function captionTextStyle(c: Caption, scale: number): CSSProperties {
  const st = c.style;
  const fs = st.size * scale;
  const bord = (st.strokeWidth * fs) / 64;
  return {
    // The file's own weight: no synthetic bold, so preview == export.
    fontFamily: cssFontFamily(st.font),
    fontWeight: fontWeight(st.font),
    fontSynthesis: 'style',
    fontStyle: st.italic ? 'italic' : 'normal',
    fontSize: fs,
    lineHeight: st.lineSpacing,
    color: st.color,
    textAlign: st.align,
    textShadow: st.bg ? 'none' : outlineShadow(bord, st.stroke),
    background: st.bg || undefined,
    padding: st.bg ? `${fs * 0.12}px ${fs * 0.3}px` : undefined,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  };
}

/** Out-animation preview: opacity / transform near the end of the caption. */
function outStyle(c: Caption, t: number): CSSProperties {
  const left = c.end - t;
  const kind = c.style.animOut;
  if (!kind || kind === 'none' || left > 0.2) return {};
  const k = Math.max(0, Math.min(1, left / 0.2));
  if (kind === 'fade') return { opacity: k };
  if (kind === 'pop') return { opacity: k, transform: `scale(${0.7 + 0.3 * k})` };
  return { opacity: k, transform: `scaleY(${0.1 + 0.9 * k})` };
}

export default function CaptionOverlay({ frameW, frameH, scale }: { frameW: number; frameH: number; scale: number }) {
  const captions = useProjectStore((s) => s.project?.captions ?? []);
  const time = useEditor((s) => s.time);
  const selection = useEditor((s) => s.selection);
  const editingId = useEditor((s) => s.editingId);
  const active = activeCaptions(captions, time);
  const editing = editingId ? captions.find((c) => c.id === editingId) : undefined;
  const list = editing && !active.some((c) => c.id === editing.id) ? [...active, editing] : active;
  return (
    <div className="absolute inset-0 pointer-events-none">
      {list.map((c) => (
        <CaptionBox key={c.id} c={c} t={time} frameW={frameW} frameH={frameH} scale={scale}
          selected={selection?.kind === 'caption' && selection.id === c.id} editing={editingId === c.id} />
      ))}
    </div>
  );
}

type DragMode = 'move' | 'left' | 'right' | 'corner';

function CaptionBox({ c, t, frameW, frameH, scale, selected, editing }: {
  c: Caption; t: number; frameW: number; frameH: number; scale: number; selected: boolean; editing: boolean;
}) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const edSet = useEditor((s) => s.set);
  const select = useEditor((s) => s.select);
  const snapOn = useEditor((s) => s.snap);
  const playing = useEditor((s) => s.playing);
  const locked = useProjectStore((s) => !!s.project?.tracks?.captions?.locked);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    mode: DragMode; px: number; py: number; x: number; y: number; size: number; moved: boolean;
    rect: { l: number; t: number; r: number; b: number }; cx: number; cy: number; d0: number;
  } | null>(null);

  const onPointerDown = (mode: DragMode) => (e: React.PointerEvent) => {
    if (editing || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    select({ kind: 'caption', id: c.id });
    if (locked) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const frame = boxRef.current!.parentElement!.getBoundingClientRect();
    const r = boxRef.current!.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    drag.current = {
      mode, px: e.clientX, py: e.clientY, x: c.x, y: c.y, size: c.style.premium ? c.style.premium.sizePctOfWidth : c.style.size, moved: false,
      rect: { l: r.left - frame.left, t: r.top - frame.top, r: r.right - frame.left, b: r.bottom - frame.top },
      cx, cy, d0: Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy)),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    let dx = e.clientX - d.px;
    let dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    if (!d.moved) {
      d.moved = true;
      beginGesture(); // one undo step for the whole drag
      edSet({ dragging: true });
    }
    if (d.mode === 'move') {
      // Keep the whole caption box inside the video frame.
      dx = Math.min(Math.max(dx, -d.rect.l), frameW - d.rect.r);
      dy = Math.min(Math.max(dy, -d.rect.t), frameH - d.rect.b);
      let x = d.x + dx / frameW;
      let y = d.y + dy / frameH;
      const gv = snapOn && Math.abs(x - 0.5) < SNAP;
      const gh = snapOn && Math.abs(y - 0.5) < SNAP;
      if (gv) x = 0.5;
      if (gh) y = 0.5;
      edSet({ guides: { v: gv, h: gh } });
      updateCaption(c.id, { x: +x.toFixed(4), y: +y.toFixed(4) });
    } else if (d.mode === 'corner') {
      const k = Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.d0;
      if (c.style.premium) {
        // Premium presets size as % of frame width.
        const pct = +Math.min(30, Math.max(2, d.size * k)).toFixed(2);
        updateCaption(c.id, (x) => ({ ...x, style: { ...x.style, premium: { ...x.style.premium!, sizePctOfWidth: pct } } }));
      } else {
        const size = Math.round(Math.min(300, Math.max(12, d.size * k)));
        updateCaption(c.id, (x) => ({ ...x, style: { ...x.style, size } }));
      }
    } else {
      const half = Math.abs(e.clientX - d.cx);
      const mw = Math.min(1, Math.max(0.12, (2 * half) / frameW));
      updateCaption(c.id, { maxWidth: +mw.toFixed(4) });
    }
  };

  const onPointerUp = () => {
    if (drag.current?.moved) endGesture();
    drag.current = null;
    edSet({ guides: { v: false, h: false }, dragging: false });
  };

  // Word-by-word highlight / typewriter: map words to tokens by index.
  const lines = c.text.split('\n');
  const tokenCount = lines.reduce((a, l) => a + l.split(/\s+/).filter(Boolean).length, 0);
  const words = c.words && c.words.length <= tokenCount ? c.words : undefined;
  let activeIdx = -1;
  if (words) {
    for (let i = 0; i < words.length; i++) if (words[i].start <= t) activeIdx = i;
  } else if (c.style.wordHighlight || c.style.animation === 'typewriter') {
    const span = (c.end - c.start) * (c.style.animation === 'typewriter' ? 0.6 : 1);
    activeIdx = Math.min(tokenCount - 1, Math.floor(((t - c.start) / Math.max(0.01, span)) * tokenCount));
  }
  const st = c.style;
  const showHighlight = st.wordHighlight && !editing;
  const typewriter = st.animation === 'typewriter' && !editing && !selected;
  const kwColor = st.keywordColor || st.highlightColor;

  const textStyle = captionTextStyle(c, scale);
  let k = 0;
  const content = lines.map((line, li) => {
    const toks = line.split(/(\s+)/);
    return (
      <span key={li}>
        {toks.map((tok, ti) => {
          if (!tok.trim()) return <span key={ti}>{tok}</span>;
          const idx = k++;
          const isActive = showHighlight && idx === activeIdx;
          const emph = words?.[idx]?.emphasis;
          const s: CSSProperties = isActive
            ? { background: st.highlightColor, color: '#0e0e11', textShadow: 'none', borderRadius: '0.16em', padding: '0 0.15em', margin: '0 -0.15em', boxDecorationBreak: 'clone' }
            : emph ? { color: kwColor } : {};
          if (typewriter && idx > activeIdx) s.visibility = 'hidden';
          return <span key={ti} style={s}>{tok}</span>;
        })}
        {li < lines.length - 1 ? '\n' : null}
      </span>
    );
  });

  const inCls = !editing && st.animation !== 'none' && st.animation !== 'typewriter' ? `anim-${st.animation}` : '';
  // Loop animations (pulse / wiggle) only move during playback; paused captions stay still.
  const loopCls = playing && !editing && st.animLoop && st.animLoop !== 'none' ? `anim-loop-${st.animLoop}` : '';
  const style: CSSProperties = {
    position: 'absolute',
    left: `${c.x * 100}%`,
    top: `${c.y * 100}%`,
    transform: 'translate(-50%, -50%)',
    width: 'max-content',
    maxWidth: `${c.maxWidth * 100}%`,
    pointerEvents: 'auto',
    cursor: editing ? 'text' : locked ? 'default' : 'move',
    touchAction: 'none',
  };
  // Premium captions are drawn on the canvas layer; this box is only the hit
  // area + selection handles, sized from the renderer's own layout.
  const pb = c.style.premium ? premiumBounds(c, frameW, frameH) : null;
  if (pb) {
    Object.assign(style, { left: pb.x, top: pb.y, width: pb.w, height: pb.h, maxWidth: 'none', transform: 'none', borderRadius: pb.r });
  } else if (st.align === 'left') {
    style.left = `${(c.x - c.maxWidth / 2) * 100}%`;
    style.transform = 'translate(0, -50%)';
  } else if (st.align === 'right') {
    style.left = `${(c.x + c.maxWidth / 2) * 100}%`;
    style.transform = 'translate(-100%, -50%)';
  }

  const handle = (mode: DragMode, cls: string, cursor: string) => (
    <span aria-hidden="true" onPointerDown={onPointerDown(mode)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      className={`absolute bg-white border border-mint ${cls}`} style={{ cursor, touchAction: 'none' }} />
  );

  return (
    <div ref={boxRef} style={style} role="button" tabIndex={0} aria-label={`Caption: ${c.text.replace(/\n/g, ' ')}`}
      onPointerDown={onPointerDown('move')} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onDoubleClick={(e) => { e.stopPropagation(); if (!locked) edSet({ editingId: c.id, playing: false }); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !editing && !locked) { e.preventDefault(); edSet({ editingId: c.id }); } }}>
      {editing ? (
        <InlineEditor c={c} textStyle={textStyle} onDone={(text) => {
          if (text !== null && text !== c.text) updateCaption(c.id, (x) => setCaptionText(x, text));
          edSet({ editingId: null });
        }} />
      ) : pb ? null : (
        <div className={loopCls} style={outStyle(c, t)}>
          <div key={`${c.id}-${c.start}`} className={inCls} style={textStyle}>{content}</div>
        </div>
      )}
      {selected && !editing && (
        <>
          <span aria-hidden="true" className="absolute -inset-[5px] border border-mint pointer-events-none" />
          {!locked && (
            <>
              {handle('corner', '-left-[9px] -top-[9px] w-2 h-2 rounded-full', 'nwse-resize')}
              {handle('corner', '-right-[9px] -top-[9px] w-2 h-2 rounded-full', 'nesw-resize')}
              {handle('corner', '-left-[9px] -bottom-[9px] w-2 h-2 rounded-full', 'nesw-resize')}
              {handle('corner', '-right-[9px] -bottom-[9px] w-2 h-2 rounded-full', 'nwse-resize')}
              {handle('left', '-left-[8px] top-1/2 -mt-2 w-1.5 h-4 rounded-sm', 'ew-resize')}
              {handle('right', '-right-[8px] top-1/2 -mt-2 w-1.5 h-4 rounded-sm', 'ew-resize')}
            </>
          )}
        </>
      )}
    </div>
  );
}

function InlineEditor({ c, textStyle, onDone }: { c: Caption; textStyle: CSSProperties; onDone: (text: string | null) => void }) {
  const [value, setValue] = useState(c.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const longest = Math.max(4, ...value.split('\n').map((l) => l.length));
  return (
    <textarea ref={ref} value={value} aria-label="Edit caption text (Enter = new line)" rows={1}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') finish(null);
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) finish(value);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ ...textStyle, background: 'rgba(0,0,0,.35)', border: 0, outline: 'none', resize: 'none', overflow: 'hidden', display: 'block', width: `${longest * 0.62}em`, maxWidth: '100%' }} />
  );
}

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
import { isCanvasCaption, premiumBounds } from '../lib/premium';
import StackBox from './StackOverlay';
import { axisLock, posTip } from '../lib/stackOps';
import { captionAnimFrame, revealCount } from '../../../shared/captionAnim.ts';
import { followMatrix } from '../../../shared/compositor.ts';

const SNAP = 0.02;
const NONE_CLIPS: never[] = [];
const NONE_MEDIA: never[] = [];
const MIN_SIZE = 16;
const MAX_SIZE = 300;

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
  // Drop shadow: same units as the stroke; matches the ASS Shadow depth (50% black).
  const shad = ((st.shadow ?? 0) * fs) / 64;
  const glowR = ((st.glow ?? 0) * fs) / 64;
  const gc = st.glowColor || st.highlightColor;
  const glow = glowR > 0 ? [`0 0 ${glowR * 0.35}px ${gc}`, `0 0 ${glowR * 0.7}px ${gc}`, `0 0 ${glowR}px ${gc}`, `0 0 ${glowR * 1.6}px ${gc}`] : [];
  const shadows = [...glow, outlineShadow(bord, st.stroke), shad > 0 ? `${shad.toFixed(2)}px ${shad.toFixed(2)}px 0 rgba(0,0,0,0.5)` : 'none'].filter((s) => s !== 'none');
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
    textShadow: st.bg || !shadows.length ? 'none' : shadows.join(','),
    background: st.bg || undefined,
    padding: st.bg ? `${fs * 0.12}px ${fs * 0.3}px` : undefined,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  };
}


export default function CaptionOverlay({ frameW, frameH, scale }: { frameW: number; frameH: number; scale: number }) {
  const captions = useProjectStore((s) => s.project?.captions ?? []);
  const videoTrack = useProjectStore((s) => s.project?.videoTrack ?? NONE_CLIPS);
  const media = useProjectStore((s) => s.project?.media ?? NONE_MEDIA);
  const time = useEditor((s) => s.time);
  const selection = useEditor((s) => s.selection);
  const group = useEditor((s) => s.group);
  const editingId = useEditor((s) => s.editingId);
  const active = activeCaptions(captions, time);
  const editing = editingId ? captions.find((c) => c.id === editingId) : undefined;
  const list = editing && !active.some((c) => c.id === editing.id) ? [...active, editing] : active;
  // "Move with video": hit boxes of following canvas captions get the same transform as the drawn caption.
  const follow = list.some((c) => c.followVideo && isCanvasCaption(c)) ? followMatrix(videoTrack, media, time, frameW, frameH) : null;
  return (
    <div className="absolute inset-0 pointer-events-none">
      {list.map((c) => {
        const box = c.stacked && c.lines?.length && editingId !== c.id ? (
          <StackBox key={c.id} c={c} frameW={frameW} frameH={frameH} selected={(selection?.kind === 'caption' && selection.id === c.id) || group.includes(c.id)} />
        ) : (
          <CaptionBox key={c.id} c={c} t={time} frameW={frameW} frameH={frameH} scale={scale}
            selected={(selection?.kind === 'caption' && selection.id === c.id) || group.includes(c.id)} editing={editingId === c.id} />
        );
        if (!follow || !c.followVideo || !isCanvasCaption(c)) return box;
        return (
          <div key={c.id} data-follow-video className="absolute inset-0 pointer-events-none" style={{ transform: `matrix(${follow.join(',')})`, transformOrigin: '0 0' }}>
            {box}
          </div>
        );
      })}
    </div>
  );
}

type Corner = 'nw' | 'ne' | 'sw' | 'se';
type DragMode = 'move' | 'left' | 'right' | Corner;
const isCorner = (m: DragMode): m is Corner => m.length === 2;

function CaptionBox({ c, t, frameW, frameH, scale, selected, editing }: {
  c: Caption; t: number; frameW: number; frameH: number; scale: number; selected: boolean; editing: boolean;
}) {
  const updateCaption = useProjectStore((s) => s.updateCaption);
  const edSet = useEditor((s) => s.set);
  const select = useEditor((s) => s.select);
  const snapOn = useEditor((s) => s.snap);
  const locked = useProjectStore((s) => !!s.project?.tracks?.captions?.locked);
  const ratio = useProjectStore((s) => s.project?.ratio ?? '9:16');
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    mode: DragMode; px: number; py: number; x: number; y: number; size: number; mw: number; moved: boolean;
    rect: { l: number; t: number; r: number; b: number }; frameLeft: number; frameTop: number;
    // Corner drags: dragged-corner direction, anchor (opposite corner, client px), start box size.
    dirx: number; diry: number; ax: number; ay: number; w0: number; h0: number;
  } | null>(null);

  const onPointerDown = (mode: DragMode) => (e: React.PointerEvent) => {
    if (editing || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.shiftKey || e.ctrlKey || e.metaKey) { useEditor.getState().toggleGroup(c.id); return; } // add to / remove from the group
    select({ kind: 'caption', id: c.id });
    if (locked) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const frame = boxRef.current!.parentElement!.getBoundingClientRect();
    const r = boxRef.current!.getBoundingClientRect();
    const dirx = mode === 'ne' || mode === 'se' ? 1 : -1;
    const diry = mode === 'sw' || mode === 'se' ? 1 : -1;
    drag.current = {
      mode, px: e.clientX, py: e.clientY, x: c.x, y: c.y, size: c.style.premium ? c.style.premium.sizePctOfWidth : c.style.size, mw: c.maxWidth, moved: false,
      rect: { l: r.left - frame.left, t: r.top - frame.top, r: r.right - frame.left, b: r.bottom - frame.top }, frameLeft: frame.left, frameTop: frame.top,
      dirx, diry, ax: dirx > 0 ? r.left : r.right, ay: diry > 0 ? r.top : r.bottom, w0: Math.max(1, r.width), h0: Math.max(1, r.height),
    };
  };

  // Corner resize: after each size change, shift the caption so the opposite corner stays put
  // (measured from the real layout, so it also holds when the text re-wraps).
  useLayoutEffect(() => {
    const d = drag.current;
    if (!d || !d.moved || !isCorner(d.mode) || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const dx = d.ax - (d.dirx > 0 ? r.left : r.right);
    const dy = d.ay - (d.diry > 0 ? r.top : r.bottom);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    updateCaption(c.id, (x) => ({ ...x, x: +(x.x + dx / frameW).toFixed(4), y: +(x.y + dy / frameH).toFixed(4) }), true);
  });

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
      if (e.shiftKey) ({ dx, dy } = axisLock(dx, dy)); // Shift = horizontal or vertical only
      // Keep the whole caption box inside the video frame.
      dx = Math.min(Math.max(dx, -d.rect.l), frameW - d.rect.r);
      dy = Math.min(Math.max(dy, -d.rect.t), frameH - d.rect.b);
      let x = d.x + dx / frameW;
      let y = d.y + dy / frameH;
      const gv = snapOn && Math.abs(x - 0.5) < SNAP;
      const gh = snapOn && Math.abs(y - 0.5) < SNAP;
      if (gv) x = 0.5;
      if (gh) y = 0.5;
      if (e.shiftKey && dy === 0) y = d.y;
      if (e.shiftKey && dx === 0) x = d.x;
      edSet({ guides: { v: gv, h: gh }, dragTip: { x: (e.clientX - d.frameLeft) / frameW, y: (e.clientY - d.frameTop) / frameH, text: posTip(x, y, ratio) } });
      updateCaption(c.id, { x: +x.toFixed(4), y: +y.toFixed(4) }, true);
    } else if (isCorner(d.mode)) {
      // Scale = pointer offset from the anchor projected on the box diagonal (proportional, anchored).
      const vx = (e.clientX - d.ax) * d.dirx;
      const vy = (e.clientY - d.ay) * d.diry;
      const k = Math.max(0.05, (vx * d.w0 + vy * d.h0) / (d.w0 * d.w0 + d.h0 * d.h0));
      if (c.style.premium) {
        // Premium presets size as % of frame width.
        const pct = +Math.min(30, Math.max(2, d.size * k)).toFixed(2);
        updateCaption(c.id, (x) => ({ ...x, style: { ...x.style, premium: { ...x.style.premium!, sizePctOfWidth: pct } } }), true);
      } else {
        const size = Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, d.size * k)));
        updateCaption(c.id, (x) => ({ ...x, style: { ...x.style, size } }), true);
      }
    } else {
      // Side handles: change the wrap width only (font size unchanged).
      const fx = e.clientX - d.frameLeft;
      const align = c.style.premium ? 'center' : c.style.align;
      if (align === 'center') {
        const mw = Math.min(1, Math.max(0.12, (2 * Math.abs(fx - d.x * frameW)) / frameW));
        updateCaption(c.id, { maxWidth: +mw.toFixed(4) }, true);
      } else {
        // Left / right aligned: the opposite edge of the wrap box stays put.
        let l = (d.x - d.mw / 2) * frameW;
        let r = (d.x + d.mw / 2) * frameW;
        const min = 0.12 * frameW;
        if (d.mode === 'left') l = Math.max(Math.min(fx, r - min), r - frameW);
        else r = Math.min(Math.max(fx, l + min), l + frameW);
        updateCaption(c.id, { maxWidth: +((r - l) / frameW).toFixed(4), x: +((l + r) / 2 / frameW).toFixed(4) }, true);
      }
    }
  };

  const onPointerUp = () => {
    if (drag.current?.moved) endGesture();
    drag.current = null;
    edSet({ guides: { v: false, h: false }, dragging: false, dragTip: null });
  };

  // Word-by-word highlight / typewriter: map words to tokens by index.
  const lines = c.text.split('\n');
  const tokenCount = lines.reduce((a, l) => a + l.split(/\s+/).filter(Boolean).length, 0);
  const words = c.words && c.words.length <= tokenCount ? c.words : undefined;
  let activeIdx = -1;
  if (words) {
    for (let i = 0; i < words.length; i++) if (words[i].start <= t) activeIdx = i;
  } else if (c.style.wordHighlight) {
    activeIdx = Math.min(tokenCount - 1, Math.floor(((t - c.start) / Math.max(0.01, c.end - c.start)) * tokenCount));
  }
  const st = c.style;
  const showHighlight = st.wordHighlight && !editing;
  // In / Out / Loop from the playhead (shared/captionAnim.ts; the export mirrors it), so it
  // plays while playing and while scrubbing.
  const anim = editing ? null : captionAnimFrame(st, t, c.start, c.end);
  const shown = anim && st.animation === 'typewriter' ? revealCount(tokenCount, anim.pin) : tokenCount;
  const kwColor = st.keywordColor || st.highlightColor;

  const textStyle = captionTextStyle(c, scale);
  let k = 0;
  const content = lines.map((line, li) => {
    const toks = line.split(/(\s+)/);
    return (
      <span key={li}>
        {toks.map((tok, ti) => {
          // With word highlight each gap is one space + 0.15em, so the pill (0.15em padding) leaves one normal space on both sides.
          if (!tok.trim()) return <span key={ti} style={st.wordHighlight ? { letterSpacing: '0.15em' } : undefined}>{tok}</span>;
          const idx = k++;
          const isActive = showHighlight && idx === activeIdx;
          const emph = words?.[idx]?.emphasis;
          const s: CSSProperties = isActive
            ? { background: st.highlightColor, color: '#0e0e11', textShadow: 'none', borderRadius: '0.16em', padding: '0 0.15em', margin: '0 -0.15em', boxDecorationBreak: 'clone' }
            : emph ? { color: kwColor } : {};
          if (idx >= shown) s.visibility = 'hidden';
          return <span key={ti} style={s}>{tok}</span>;
        })}
        {li < lines.length - 1 ? '\n' : null}
      </span>
    );
  });

  const animStyle: CSSProperties = anim ? {
    opacity: anim.opacity,
    transform: anim.scaleX !== 1 || anim.scaleY !== 1 || anim.rotate ? `scale(${anim.scaleX}, ${anim.scaleY}) rotate(${anim.rotate}deg)` : undefined,
  } : {};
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
  const pb = isCanvasCaption(c) ? premiumBounds(c, frameW, frameH) : null;
  if (pb) {
    Object.assign(style, { left: pb.x, top: pb.y, width: pb.w, height: pb.h, maxWidth: 'none', transform: 'none', borderRadius: pb.r });
  } else if (st.align === 'left') {
    style.left = `${(c.x - c.maxWidth / 2) * 100}%`;
    style.transform = 'translate(0, -50%)';
  } else if (st.align === 'right') {
    style.left = `${(c.x + c.maxWidth / 2) * 100}%`;
    style.transform = 'translate(-100%, -50%)';
  }

  // Handles: a 16 px (sides 14×24) invisible hit area centred on the selection outline
  // (5 px outside the box), with a small visible knob inside. Same px at every zoom level.
  const handle = (mode: DragMode, pos: CSSProperties, cursor: string) => {
    const side = mode === 'left' || mode === 'right';
    return (
      <span aria-hidden="true" data-handle={mode} onPointerDown={onPointerDown(mode)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        className="absolute flex items-center justify-center" style={{ ...pos, width: side ? 14 : 16, height: side ? 24 : 16, cursor, touchAction: 'none' }}>
        <span className={`pointer-events-none bg-white border border-mint ${side ? 'w-1.5 h-4 rounded-sm' : 'w-2.5 h-2.5 rounded-full'}`} />
      </span>
    );
  };

  return (
    <div ref={boxRef} data-cap-id={c.id} style={style} role="button" tabIndex={0} aria-label={`Caption: ${c.text.replace(/\n/g, ' ')}`}
      onPointerDown={onPointerDown('move')} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onDoubleClick={(e) => { e.stopPropagation(); if (!locked) edSet({ editingId: c.id, playing: false }); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !editing && !locked) { e.preventDefault(); edSet({ editingId: c.id }); } }}>
      {editing ? (
        <InlineEditor c={c} textStyle={textStyle} onDone={(text) => {
          if (text !== null && text !== c.text) updateCaption(c.id, (x) => setCaptionText(x, text));
          edSet({ editingId: null });
        }} />
      ) : pb ? null : (
        <div style={animStyle}>
          <div style={textStyle}>{content}</div>
        </div>
      )}
      {selected && !editing && (
        <>
          <span aria-hidden="true" className="absolute -inset-[5px] border border-mint pointer-events-none" />
          {!locked && (
            <>
              {handle('nw', { left: -13, top: -13 }, 'nwse-resize')}
              {handle('ne', { right: -13, top: -13 }, 'nesw-resize')}
              {handle('sw', { left: -13, bottom: -13 }, 'nesw-resize')}
              {handle('se', { right: -13, bottom: -13 }, 'nwse-resize')}
              {handle('left', { left: -12, top: '50%', marginTop: -12 }, 'ew-resize')}
              {handle('right', { right: -12, top: '50%', marginTop: -12 }, 'ew-resize')}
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

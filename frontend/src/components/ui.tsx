// Small shared UI building blocks + icon set (inline stroke SVGs, no emoji).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../store/settingsStore';

type IconProps = { size?: number; className?: string; strokeWidth?: number };
const svg = (path: ReactNode, fill = false) =>
  function Icon({ size = 16, className, strokeWidth = 2 }: IconProps) {
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className}
        fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth={strokeWidth}
        strokeLinecap="round" strokeLinejoin="round">
        {path}
      </svg>
    );
  };

export const Icons = {
  Plus: svg(<path d="M12 5v14M5 12h14" />),
  Search: svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>),
  Keyboard: svg(<><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></>),
  Undo: svg(<><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>),
  Redo: svg(<><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>),
  Download: svg(<><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></>),
  Upload: svg(<><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M5 21h14" /></>),
  Check: svg(<path d="m5 12 5 5 9-10" />),
  Media: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3z" /></>),
  Captions: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 13h4M13 13h4M7 16h10" /></>),
  Styles: svg(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>),
  Animate: svg(<><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>),
  Audio: svg(<><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>),
  Settings: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>),
  Play: svg(<path d="M7 4v16l13-8z" />, true),
  Pause: svg(<path d="M6 4h4v16H6zM14 4h4v16h-4z" />, true),
  Split: svg(<path d="M12 3v18M7 7H4v10h3M17 7h3v10h-3" />),
  Trim: svg(<><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></>),
  Trash: svg(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />),
  Close: svg(<path d="M6 6l12 12M18 6 6 18" />),
  Alert: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>),
  Smile: svg(<><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" /></>),
  AlignL: svg(<path d="M4 6h16M4 10h10M4 14h16M4 18h10" />),
  AlignC: svg(<path d="M4 6h16M7 10h10M4 14h16M7 18h10" />),
  AlignR: svg(<path d="M4 6h16M10 10h10M4 14h16M10 18h10" />),
  Volume: svg(<><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /></>),
  Back: svg(<path d="M15 18l-6-6 6-6" />),
  Film: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3z" /></>),
  Text: svg(<path d="M5 6V4h14v2M12 4v16M9 20h6" />),
  Expand: svg(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />),
  Shrink: svg(<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />),
  Lock: svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  Unlock: svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>),
  Eye: svg(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  EyeOff: svg(<><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></>),
  Mute: svg(<><path d="M11 5 6 9H3v6h3l5 4z" /><path d="m16 9 5 6M21 9l-5 6" /></>),
  Pointer: svg(<path d="M5 3l14 8-6 2-2 6z" />),
  Bold: svg(<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />),
  Italic: svg(<path d="M10 5h8M6 19h8M14 5l-4 14" />),
  Fit: svg(<><path d="M3 12h18" /><path d="m7 8-4 4 4 4M17 8l4 4-4 4" /></>),
  Layers: svg(<><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></>),
  Image: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></>),
  Behind: svg(<><circle cx="12" cy="8" r="3.5" /><path d="M5 21c.8-4 3.6-6 7-6s6.2 2 7 6" /><path d="M2 12h5M17 12h5" /></>),
  Layout: svg(<><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 10h18" /></>),
  Sparkle: svg(<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4" />),
  Diamond: svg(<path d="m12 3 9 9-9 9-9-9z" />),
  Chevron: svg(<path d="m9 6 6 6-6 6" />),
  More: svg(<><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>),
  Wand: svg(<path d="m4 20 12-12M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.7 1.3 1.3.7-1.3.7L19 15l-.7-1.3L17 13l1.3-.7z" />),
};

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 font-bold text-[15px] text-ink no-underline">
      <span className="w-[26px] h-[26px] rounded-[7px] bg-mint text-bg flex items-center justify-center font-extrabold">V</span>
      Vaarthai Studio
    </Link>
  );
}

/** Pill-style segmented control (mint text on selected). */
export function Segmented<T extends string | number>({
  value, options, onChange, label, size = 'md', className = '', variant = 'soft',
}: {
  value: T; options: { value: T; label: ReactNode; aria?: string }[]; onChange: (v: T) => void; label: string;
  size?: 'sm' | 'md'; className?: string; variant?: 'soft' | 'solid';
}) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 p-1 rounded-[9px] ${variant === 'solid' ? 'bg-[#26262c]' : 'bg-bg'} ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        const onCls = variant === 'solid' ? 'bg-mint text-bg' : 'bg-sel text-mint';
        return (
          <button key={String(o.value)} type="button" aria-pressed={on} aria-label={o.aria}
            onClick={() => onChange(o.value)}
            className={`flex-1 ${size === 'sm' ? 'h-[30px] px-2.5 text-xs' : 'h-[34px] px-3 text-[13px]'} rounded-[7px] font-semibold ${on ? onCls : 'text-muted hover:text-ink'}`}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 min-h-[28px] cursor-pointer">
      <input type="checkbox" className="w-4 h-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export function ProgressBar({ value, className = '', height = 6 }: { value: number; className?: string; height?: number }) {
  return (
    <div className={`bg-line2 rounded overflow-hidden ${className}`} style={{ height }} role="progressbar"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="h-full bg-mint transition-[width] duration-300" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** Modal dialog with backdrop, Escape to close and initial focus. */
export function Dialog({ title, onClose, children, width = 440, top = true, floating = false }: {
  title: string; onClose: () => void; children: ReactNode; width?: number; top?: boolean;
  /** Small panel in the corner: the page behind stays usable (a running job). */
  floating?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (floating) return; // no focus steal, Escape stays with the editor
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not([aria-label="Close"])');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [onClose, floating]);
  return (
    <div className={floating ? 'fixed inset-0 z-50 flex items-end justify-end p-4 pointer-events-none'
      : `fixed inset-0 z-50 bg-black/60 flex justify-center ${top ? 'items-start pt-[10vh]' : 'items-center'} p-4`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal={!floating} aria-label={title}
        className="bg-raised border border-line2 rounded-[14px] p-[22px] flex flex-col gap-3.5 max-h-[85vh] overflow-auto w-full pointer-events-auto"
        style={{ maxWidth: width }}>
        <div className="flex items-center">
          <h2 className="m-0 text-[17px] font-semibold flex-1">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose}
            className="w-8 h-8 rounded-md text-ink hover:bg-sel flex items-center justify-center">
            <Icons.Close size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toasts({ toasts, dismiss }: { toasts: { id: number; kind: string; text: string; action?: { label: string; run: () => void } }[]; dismiss: (id: number) => void }) {
  // At most 2 on screen (the store already replaces older toasts of the same kind).
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 items-end" aria-live="polite">
      {toasts.slice(-2).map((t) => (
        <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-3 px-4 py-2 rounded-lg border shadow-xl max-w-[560px] ${t.kind === 'error' ? 'bg-[#1c1517] border-[#5a2a30]' : 'bg-raised border-line2'}`}>
          <span className="leading-snug">{t.text}</span>
          {t.action && (
            <button type="button" className="btn-soft h-8 px-3 text-xs" onClick={() => { t.action!.run(); dismiss(t.id); }}>
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" title="Dismiss" className="text-muted hover:text-ink w-8 h-8 rounded-md flex items-center justify-center" onClick={() => dismiss(t.id)}>
            <Icons.Close size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel building blocks: one look for every panel (12 px padding, 8 px gaps,
// 11 px muted section titles, 88 px label column).
// ---------------------------------------------------------------------------

/** Small "?" with the explanation as a tooltip (replaces permanent help paragraphs). */
export function Help({ text }: { text: string }) {
  return (
    <span role="img" aria-label={`Help: ${text}`} title={text} tabIndex={0}
      className="inline-flex items-center justify-center w-4 h-4 shrink-0 rounded-full border border-line3 text-[11px] leading-none text-muted cursor-help normal-case font-normal tracking-normal">?</span>
  );
}

/** Panel header: item type + name on one line, optional muted detail and at most one action. */
export function PanelHeader({ title, detail, action }: { title: ReactNode; detail?: ReactNode; action?: ReactNode }) {
  return (
    <div className="h-10 shrink-0 flex items-center gap-2 px-3 border-b border-line min-w-0">
      <h2 className="m-0 text-[13px] font-semibold truncate">{title}</h2>
      {detail != null && <span className="text-xs text-muted tabular-nums truncate">{detail}</span>}
      <span className="flex-1" />
      {action}
    </div>
  );
}

/**
 * Collapsible section with a chevron. Open / closed is remembered per `id` (settings), closed by default.
 * `open` forces it open (no chevron) for always-visible groups like "Basics".
 */
export function Section({ id, title, help, children, defaultOpen = false, open: forced, actions, className = '' }: {
  id: string; title: ReactNode; help?: string; children: ReactNode; defaultOpen?: boolean; open?: boolean; actions?: ReactNode; className?: string;
}) {
  const stored = useSettings((s) => s.sections[id]);
  const setSection = useSettings((s) => s.setSection);
  const open = forced ?? stored ?? defaultOpen;
  const head = (
    <>
      <span className="sec-head truncate">{title}</span>
      {help && <Help text={help} />}
    </>
  );
  return (
    <section aria-label={typeof title === 'string' ? title : undefined} className={`flex flex-col border-t border-line pt-2 first:border-t-0 first:pt-0 ${className}`}>
      <div className="flex items-center gap-2 min-h-7">
        {forced ? <div className="flex items-center gap-2 flex-1 min-w-0">{head}</div> : (
          <button type="button" aria-expanded={open} onClick={() => setSection(id, !open)}
            className="flex items-center gap-1.5 flex-1 min-w-0 h-7 text-left rounded-none">
            <Icons.Chevron size={13} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
            {head}
          </button>
        )}
        {actions}
      </div>
      {open && <div className="flex flex-col gap-2 pt-2 pb-1 min-w-0">{children}</div>}
    </section>
  );
}

/** Always-open group in a left panel: 13 px title with the explanation in a "?" tooltip. */
export function PanelGroup({ title, hint, children, action }: { title: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-center gap-2 min-h-7">
        <h3 className="m-0 text-[13px] font-semibold truncate">{title}</h3>
        {hint && <Help text={hint} />}
        <span className="flex-1" />
        {action}
      </div>
      {children}
    </section>
  );
}

/** Label (fixed 88 px, muted) + control. */
export function FieldRow({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`prop-row text-xs ${className}`}>
      <span className="prop-label" title={label}>{label}</span>
      <div className="min-w-0 flex items-center gap-2">{children}</div>
    </div>
  );
}

export type MoreItem = { label: string; run: () => void; title?: string; aria?: string; danger?: boolean; disabled?: boolean };

/** "⋯ More" button with a small menu for secondary actions. */
export function MoreMenu({ items, label = 'More', className = '', iconOnly = false }: { items: MoreItem[]; label?: string; className?: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={iconOnly ? label : undefined} title={label}
        onClick={() => setOpen((v) => !v)} className={`btn-soft h-8 text-xs ${iconOnly ? 'w-8 px-0' : 'px-2.5'}`}>
        <Icons.More size={16} />{!iconOnly && label}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-30 min-w-[200px] bg-raised border border-line2 rounded-lg p-1 shadow-xl flex flex-col">
          {items.map((it) => (
            <button key={it.label} role="menuitem" type="button" disabled={it.disabled} title={it.title} aria-label={it.aria}
              onClick={() => { setOpen(false); it.run(); }}
              className={`w-full min-h-8 px-2 py-1 rounded-md text-left text-[13px] hover:bg-hover disabled:opacity-40 ${it.danger ? 'text-[#ffb4b4]' : 'text-ink'}`}>{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Destructive action: red text, soft background, full width at the bottom of a panel. */
export function DangerButton({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={`btn-soft h-8 text-xs font-normal !text-[#ffb4b4] hover:!bg-[#2a1a1d] ${className}`}>{children}</button>
  );
}

export const swatchStyle = (hex: string, on: boolean) => ({
  background: hex,
  border: on ? '3px solid #4b9cf5' : '1px solid #3a3a42',
});

/** Scales its content down to FIT (contain) inside the parent box, with `pad` px padding. Never crops, never upscales. */
export function FitBox({ children, pad = 8 }: { children: ReactNode; pad?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fit = () => {
      const w = i.scrollWidth || 1;
      const h = i.scrollHeight || 1;
      const s = Math.min(1, (o.clientWidth - pad * 2) / w, (o.clientHeight - pad * 2) / h);
      i.style.transform = `scale(${Math.max(0.05, s)})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(o);
    ro.observe(i);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [pad]);
  return (
    <div ref={outer} className="w-full h-full flex items-center justify-center overflow-hidden">
      <div ref={inner} className="shrink-0 whitespace-nowrap origin-center">{children}</div>
    </div>
  );
}

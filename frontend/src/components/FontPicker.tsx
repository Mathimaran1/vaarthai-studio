// Visual font picker: every font shown in its own face, grouped, searchable.
// (Captions are Tanglish; a silent Mukta Malar fallback still covers any
// letters via the Mukta Malar fallback (same in preview and export).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CAPTION_FONTS, FONT_GROUPS, cssFontFamily, fontWeight, useSystemFonts, useUserFonts } from '../lib/fonts';
import { useEditor } from '../store/editorStore';
import { Icons } from './ui';

export default function FontPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);

  // Position against the window (portal), opening upwards when there's no room below.
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const place = () => {
      const r = btnRef.current!.getBoundingClientRect();
      const width = Math.max(r.width, 280);
      const left = Math.max(8, Math.min(r.left + r.width - width, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      if (below >= 300 || below >= above) setPos({ left, width, top: r.bottom + 4, maxH: Math.min(460, below) });
      else setPos({ left, width, bottom: window.innerHeight - r.top + 4, maxH: Math.min(460, above) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !popRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc, true);
    // Bring the current font into view.
    requestAnimationFrame(() => listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const userFonts = useUserFonts((s) => s.fonts);
  const upload = useUserFonts((s) => s.upload);
  const systemFonts = useSystemFonts((s) => s.fonts);
  const remove = useUserFonts((s) => s.remove);
  const toast = useEditor((s) => s.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = [...userFonts, ...CAPTION_FONTS, ...systemFonts];
    return FONT_GROUPS.map((g) => ({ g, fonts: all.filter((f) => f.group === g && (!s || f.family.toLowerCase().includes(s))) }))
      .filter((x) => x.fonts.length);
  }, [q, userFonts, systemFonts]);

  async function importFont(file: File) {
    setBusy(true);
    try {
      const f = await upload(file);
      onChange(f.family); // use it right away on the selected caption
      toast({ kind: 'success', text: `Added “${f.family}” to My fonts` });
      setOpen(false);
    } catch (e) {
      toast({ kind: 'error', text: e instanceof Error ? e.message : 'Could not import this font.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button ref={btnRef} type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="w-full h-8 rounded-md bg-field hover:bg-hover px-2 flex items-center gap-2 text-left">
        <span className="flex-1 truncate text-[14px]" style={{ fontFamily: cssFontFamily(value), fontWeight: fontWeight(value) }}>{value}</span>
        <span aria-hidden="true" className="text-muted text-xs">▾</span>
      </button>
      {open && pos && createPortal(
        <div ref={popRef} className="fixed z-[70] bg-raised rounded-lg shadow-2xl p-1.5 flex flex-col gap-1"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}>
          <div className="relative">
            <Icons.Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-faint" />
            <input autoFocus aria-label="Search fonts" placeholder="Search fonts…" value={q} onChange={(e) => setQ(e.target.value)} className="field h-8 pl-7 bg-panel" />
          </div>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="btn-secondary h-8 text-xs w-full">
            <Icons.Upload size={13} />{busy ? 'Importing…' : 'Import font (.ttf / .otf)'}
          </button>
          <input ref={fileRef} type="file" accept=".ttf,.otf,font/ttf,font/otf" className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFont(f); }} />
          <div ref={listRef} role="listbox" aria-label="Fonts" className="flex-1 min-h-0 overflow-y-auto flex flex-col">
            {groups.map(({ g, fonts }) => (
              <div key={g} className="flex flex-col">
                <span className="px-2 pt-2 pb-1 text-[11px] text-faint uppercase tracking-wide">{g}</span>
                {fonts.map((f) => {
                  const on = f.family === value;
                  return (
                    <button key={f.family} role="option" aria-selected={on} type="button" onClick={() => { onChange(f.family); setOpen(false); }}
                      className={`h-10 px-2 rounded-md flex items-center gap-2 text-left ${on ? 'bg-sel' : 'hover:bg-hover'}`}>
                      <span className="flex-1 min-w-0 whitespace-nowrap text-[17px] leading-none text-ink" style={{ fontFamily: cssFontFamily(f.family), fontWeight: f.weight }}>
                        {f.family}
                      </span>
                      {on && <Icons.Check size={13} className="text-mint shrink-0" />}
                      {g === 'My fonts' && (
                        <span role="button" tabIndex={0} aria-label={`Remove ${f.family}`} title="Remove this font"
                          onClick={(e) => { e.stopPropagation(); void remove(f.family); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); void remove(f.family); } }}
                          className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-faint hover:text-[#ffb4b4] hover:bg-hover">
                          <Icons.Close size={12} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            {!groups.length && <p className="m-0 p-3 text-muted text-xs">No fonts match.</p>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

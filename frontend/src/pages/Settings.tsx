// Settings: Tanglish spelling style, word list, caption defaults,
// performance/limits, privacy + models.

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icons, Segmented } from '../components/ui';
import { ApiError, saveStockKeys, stockStatus, systemCheck, uploadMedia, type SystemCheck } from '../lib/api';
import { allPresets, useSettings } from '../store/settingsStore';
import type { SpellingStyle } from '../types';

const RULES: { key: keyof SpellingStyle; label: string; a: [string, string]; b: [string, string] }[] = [
  { key: 'zh', label: 'ழ sound', a: ['zh', 'Tamizh'], b: ['l', 'Tamil'] },
  { key: 'longVowel', label: 'Long vowels', a: ['double', 'Paadal'], b: ['single', 'Padal'] },
  { key: 'cha', label: 'ச sound', a: ['ch', 'Cheyyalam'], b: ['s', 'Seyyalam'] },
  { key: 'verb', label: 'Verb ending', a: ['panren', 'Panren'], b: ['pannuren', 'Pannuren'] },
];

export function sampleSentence(s: SpellingStyle): string {
  return `Naan ${s.zh === 'zh' ? 'Tamizh' : 'Tamil'}-la ${s.longVowel === 'double' ? 'paadal' : 'padal'} ${s.verb}, neengalum ${s.cha === 'ch' ? 'cheyyalam' : 'seyyalam'}!`;
}

export default function Settings() {
  const nav = useNavigate();
  const st = useSettings();
  const [hears, setHears] = useState('');
  const [write, setWrite] = useState('');
  const [sys, setSys] = useState<SystemCheck | null>(null);
  useEffect(() => {
    systemCheck().then(setSys).catch(() => setSys(null));
  }, []);
  const presets = Object.keys(allPresets(st.userPresets));
  const sel = 'h-[38px] rounded-lg border border-line2 px-2';

  return (
    <div className="min-h-full bg-bg">
      <div className="max-w-[1040px] mx-auto px-8 py-7 flex flex-col gap-5">
        <div className="flex items-center gap-3.5">
          <button type="button" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}
            className="h-9 px-3.5 rounded-lg border border-line2 text-ink flex items-center gap-1 hover:bg-raised"><Icons.Back size={15} />Back</button>
          <h1 className="m-0 text-[22px] font-semibold">Settings</h1>
        </div>

        <div className="grid gap-5 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
          <div className="flex flex-col gap-5">
            <section className="card p-5 flex flex-col gap-3.5">
              <h2 className="m-0 text-base font-semibold">Tanglish spelling style</h2>
              <p className="m-0 text-muted leading-relaxed">Choose how Tamil sounds are written. Generated captions follow these rules.</p>
              {RULES.map((r) => (
                <div key={r.key} className="flex items-center justify-between gap-2.5">
                  <span className="text-muted">{r.label}</span>
                  <Segmented label={r.label} size="sm" value={st.spelling[r.key] as string}
                    options={[{ value: r.a[0], label: r.a[1] }, { value: r.b[0], label: r.b[1] }]}
                    onChange={(v) => st.setSpelling({ [r.key]: v } as Partial<SpellingStyle>)} />
                </div>
              ))}
              <div className="bg-bg rounded-[10px] p-3.5 flex flex-col gap-1.5">
                <span className="text-faint text-xs">Preview</span>
                <span className="text-[17px] font-bold" aria-live="polite">{sampleSentence(st.spelling)}</span>
              </div>
            </section>

            <section className="card p-5 flex flex-col gap-3">
              <h2 className="m-0 text-base font-semibold">My word list</h2>
              <p className="m-0 text-muted leading-relaxed">Names, brands and slang the AI should always spell your way.</p>
              <div className="grid grid-cols-[1fr_1fr_36px] gap-2 text-faint text-xs"><span>When it hears</span><span>Always write</span><span /></div>
              {st.wordList.map((w, i) => (
                <div key={`${w.hears}-${i}`} className="grid grid-cols-[1fr_1fr_36px] gap-2 items-center py-1 border-t border-line">
                  <span className="text-muted break-all">{w.hears}</span>
                  <span className="font-semibold break-all">{w.write}</span>
                  <button type="button" aria-label={`Remove ${w.hears}`} onClick={() => st.removeWord(i)} className="w-9 h-9 rounded-md text-muted hover:text-[#ffb4b4] hover:bg-sel flex items-center justify-center"><Icons.Trash size={14} /></button>
                </div>
              ))}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (hears.trim() && write.trim()) { st.addWord({ hears: hears.trim(), write: write.trim() }); setHears(''); setWrite(''); } }}>
                <input aria-label="When it hears" placeholder="When it hears" value={hears} onChange={(e) => setHears(e.target.value)} className="field h-[38px] flex-1 min-w-0" />
                <input aria-label="Always write" placeholder="Always write" value={write} onChange={(e) => setWrite(e.target.value)} className="field h-[38px] flex-1 min-w-0" />
                <button type="submit" className="btn-primary h-[38px] px-3.5">Add</button>
              </form>
            </section>
          </div>

          <div className="flex flex-col gap-5">
            <section className="card p-5 flex flex-col gap-3">
              <h2 className="m-0 text-base font-semibold">Caption defaults</h2>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="label">Max lines
                  <select className={sel} value={st.defaults.maxLines} onChange={(e) => st.setDefaults({ maxLines: Number(e.target.value) as 1 | 2 })}>
                    <option value={2}>2 lines</option><option value={1}>1 line</option>
                  </select>
                </label>
                <label className="label">Chars per line
                  <input type="number" min={6} max={60} value={st.defaults.charsPerLine} onChange={(e) => st.setDefaults({ charsPerLine: Number(e.target.value) || 20 })} className="field h-[38px]" />
                </label>
                <label className="label">Style preset
                  <select className={sel} value={st.defaults.preset} onChange={(e) => st.setDefaults({ preset: e.target.value })}>
                    {presets.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </label>
                <label className="label">Export quality
                  <select className={sel} value={`${st.defaults.exportQuality}|${st.defaults.exportFps}`}
                    onChange={(e) => { const [q, f] = e.target.value.split('|'); st.setDefaults({ exportQuality: q as '1080p', exportFps: Number(f) as 30 }); }}>
                    {['720p', '1080p', '4K'].flatMap((q) => [30, 60].map((f) => <option key={`${q}|${f}`} value={`${q}|${f}`}>{q} · {f} fps</option>))}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={st.defaults.wordHighlight} onChange={(e) => st.setDefaults({ wordHighlight: e.target.checked })} />Word-by-word highlight on new captions</label>
              <label className="flex items-start gap-2"><input type="checkbox" className="w-4 h-4 mt-0.5 shrink-0" checked={st.defaults.safeZones} onChange={(e) => st.setDefaults({ safeZones: e.target.checked })} />Always show safe zones (they always show while dragging a caption)</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={st.defaults.snap} onChange={(e) => st.setDefaults({ snap: e.target.checked })} />Snap captions to centre</label>
            </section>

            <section className="card p-5 flex flex-col gap-3">
              <h2 className="m-0 text-base font-semibold">Performance and limits</h2>
              <label className="label">Editing preview quality
                <select className={sel} value={st.previewQuality} onChange={(e) => st.setPreviewQuality(Number(e.target.value) as 540)}>
                  <option value={540}>540p (smooth, recommended)</option>
                  <option value={720}>720p</option>
                  <option value={0}>Original</option>
                </select>
              </label>
              <span className="text-faint text-xs -mt-1">Applies to videos you upload from now on. Export always uses the original file.</span>
              <div className="flex justify-between text-muted"><span>Max video length</span><span className="text-ink">{sys ? Math.round(sys.limits.maxSeconds / 60) : 10} minutes</span></div>
              <div className="flex justify-between text-muted"><span>Max file size</span><span className="text-ink">{sys ? Math.round(sys.limits.maxBytes / 1048576) : 500} MB</span></div>
              <div className="flex justify-between text-muted"><span>Autosave</span><span className="text-ink">Every change, in this browser</span></div>
            </section>

            <BrandSection />
            <StockSection />

            <section className="card p-5 flex flex-col gap-3">
              <h2 className="m-0 text-base font-semibold">Privacy and AI models</h2>
              <p className="m-0 text-muted leading-relaxed">Everything runs on this computer. Your videos are never uploaded anywhere.</p>
              {[
                ['Speech to text', `Whisper ${sys?.models.whisper ?? 'medium'}`, sys?.whisper],
                ['Tanglish writer', `${sys?.models.llm ?? 'qwen2.5:7b'} (Ollama)`, sys ? sys.ollama && sys.ollamaModelReady : undefined],
                ['Video export', 'FFmpeg', sys?.ffmpeg],
              ].map(([a, b, ok]) => (
                <div key={a as string} className="flex items-center gap-2.5 py-2 border-t border-line">
                  <span className="w-2 h-2 rounded-full" style={{ background: ok === undefined ? '#6b6b75' : ok ? '#3ee0b5' : '#ff6b6b' }} />
                  <span className="flex-1">{a}</span>
                  <span className="text-muted">{b}{ok === false ? ' · not available' : ''}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}


/** "My brand": used by the Lower-third badge and End card templates. */
function BrandSection() {
  const brand = useSettings((s) => s.brand);
  const setBrand = useSettings((s) => s.setBrand);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const field = 'h-[38px] rounded-lg border border-line2 px-2.5 bg-field';
  return (
    <section id="brand" className="card p-5 flex flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">My brand</h2>
      <p className="m-0 text-muted text-xs -mt-1">Filled in automatically when you add a Lower-third badge or End card.</p>
      <label className="label">Handle<input className={field} value={brand.handle} onChange={(e) => setBrand({ handle: e.target.value })} placeholder="@yourhandle" /></label>
      <label className="label">Subtitle<input className={field} value={brand.subtitle} onChange={(e) => setBrand({ subtitle: e.target.value })} placeholder="Tamil creator · Chennai" /></label>
      <label className="label">End card button<input className={field} value={brand.cta} onChange={(e) => setBrand({ cta: e.target.value })} placeholder="Follow" /></label>
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-full bg-raised overflow-hidden flex items-center justify-center text-muted text-lg font-semibold shrink-0">
          {brand.logoUrl ? <img src={brand.logoUrl} alt="Brand logo" className="w-full h-full object-cover" /> : (brand.handle.replace('@', '')[0] ?? 'Y').toUpperCase()}
        </span>
        <label className="btn-soft h-9 px-3 text-xs cursor-pointer">
          {busy ? 'Uploading…' : brand.logo ? 'Change logo' : 'Upload logo'}
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            setErr('');
            try {
              const r = await uploadMedia(f, () => undefined).promise;
              setBrand({ logo: r.mediaId, logoUrl: r.media.url });
            } catch (x) {
              setErr(x instanceof ApiError ? x.message : 'Upload failed');
            } finally {
              setBusy(false);
            }
          }} />
        </label>
        {brand.logo && <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => setBrand({ logo: '', logoUrl: '' })}>Remove</button>}
      </div>
      {err && <p className="m-0 text-xs text-[#ff8a8a]">{err}</p>}
    </section>
  );
}

/** Optional free stock search keys (stored only on this computer, in the backend data folder). */
function StockSection() {
  const [status, setStatus] = useState<{ pexels: boolean; pixabay: boolean } | null>(null);
  const [pexels, setPexels] = useState('');
  const [pixabay, setPixabay] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { stockStatus().then(setStatus).catch(() => setStatus(null)); }, []);
  const field = 'h-[38px] rounded-lg border border-line2 px-2.5 bg-field';
  const save = async (keys: { pexels?: string; pixabay?: string }) => {
    try {
      setStatus(await saveStockKeys(keys));
      setPexels('');
      setPixabay('');
      setMsg('Saved.');
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'Could not save');
    }
  };
  return (
    <section id="stock" className="card p-5 flex flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">Stock media (optional)</h2>
      <p className="m-0 text-muted text-xs -mt-1 leading-relaxed">
        Search free photos and videos in Media → B-roll. Get a free key at pexels.com/api or pixabay.com/api/docs.
        Keys are saved only on this computer. Without a key, stock search stays off and nothing is sent.
      </p>
      {(['pexels', 'pixabay'] as const).map((p) => (
        <label key={p} className="label">{p === 'pexels' ? 'Pexels API key' : 'Pixabay API key'} {status?.[p] && <span className="text-mint text-xs">· saved</span>}
          <div className="flex gap-2">
            <input type="password" autoComplete="off" className={`${field} flex-1`} value={p === 'pexels' ? pexels : pixabay}
              onChange={(e) => (p === 'pexels' ? setPexels : setPixabay)(e.target.value)} placeholder={status?.[p] ? '•••••••• (saved)' : 'Paste your key'} />
            {status?.[p] && <button type="button" className="btn-soft h-[38px] px-3 text-xs" onClick={() => void save({ [p]: '' })}>Remove</button>}
          </div>
        </label>
      ))}
      <button type="button" className="btn-primary h-9 text-xs self-start px-4" disabled={!pexels && !pixabay}
        onClick={() => void save({ ...(pexels ? { pexels } : {}), ...(pixabay ? { pixabay } : {}) })}>Save keys</button>
      {msg && <p className="m-0 text-xs text-muted">{msg}</p>}
    </section>
  );
}

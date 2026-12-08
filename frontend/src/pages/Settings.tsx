// Settings: caption defaults, performance/limits, brand, stock keys, privacy.

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icons } from '../components/ui';
import {
  addGoogleKey, ApiError, googleStatus, orderGoogleKeys, removeGoogleKey, saveStockKeys, stockStatus, systemCheck, uploadMedia,
  type GoogleKeyInfo, type GoogleStatus, type StockStatus, type SystemCheck,
} from '../lib/api';
import { allPresets, useSettings } from '../store/settingsStore';
export default function Settings() {
  const nav = useNavigate();
  const st = useSettings();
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
              <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" checked={st.advancedHandles} onChange={(e) => useSettings.setState({ advancedHandles: e.target.checked })} />Advanced: always show width and group handles on stacked lines (otherwise hold Shift)</label>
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
            <GoogleSection />

            <section className="card p-5 flex flex-col gap-3">
              <h2 className="m-0 text-base font-semibold">Privacy</h2>
              <p className="m-0 text-muted leading-relaxed">Everything runs on this computer. Your videos are never uploaded anywhere.</p>
              {[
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
  const [status, setStatus] = useState<StockStatus | null>(null);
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
          {!status?.[p] && status?.env?.[p] && <span className="text-mint text-xs">· From Space secret {status.env[p]}</span>}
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

/** Status badge text for one Google key ("At limit until 14:05"). */
export function googleKeyBadge(k: GoogleKeyInfo): string {
  if (k.status === 'invalid') return 'Invalid';
  if (k.status === 'limited') {
    if (!k.until) return 'At limit';
    const d = new Date(k.until * 1000);
    return `At limit until ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return 'Ready';
}

/** The saved Google keys in the order they are tried: label, …last4, status, move up/down, remove. Keys are never shown. */
export function GoogleKeyList({ keys, onMove, onRemove }: {
  keys: GoogleKeyInfo[]; onMove: (index: number, dir: -1 | 1) => void; onRemove: (id: string) => void;
}) {
  if (!keys.length) return <p className="m-0 text-xs text-muted">No keys yet.</p>;
  return (
    <ol className="m-0 p-0 list-none flex flex-col gap-1.5">
      {keys.map((k, i) => (
        <li key={k.id} className="flex items-center gap-2 rounded-lg border border-line2 px-2.5 py-1.5 text-xs">
          <span className="text-muted w-4">{i + 1}.</span>
          <span className="font-medium truncate">{k.label}</span>
          <span className="text-muted font-mono">{k.readonly ? `From Space secret ${k.hint}` : k.hint}</span>
          <span className={`ml-auto ${k.status === 'ready' ? 'text-mint' : k.status === 'invalid' ? 'text-red-400' : 'text-amber-400'}`}>{googleKeyBadge(k)}</span>
          {!k.readonly && <>
            <button type="button" className="btn-soft h-7 px-2" aria-label={`Move ${k.label} up`} disabled={i === 0} onClick={() => onMove(i, -1)}>↑</button>
            <button type="button" className="btn-soft h-7 px-2" aria-label={`Move ${k.label} down`} disabled={i === keys.length - 1 || !!keys[i + 1]?.readonly} onClick={() => onMove(i, 1)}>↓</button>
            <button type="button" className="btn-soft h-7 px-2" onClick={() => onRemove(k.id)}>Remove</button>
          </>}
        </li>
      ))}
    </ol>
  );
}

/** Optional Google AI keys for "Time with Google" (stored only in the backend data folder, never shown again). */
function GoogleSection() {
  const [keys, setKeys] = useState<GoogleKeyInfo[]>([]);
  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { googleStatus().then((s) => setKeys(s.keys ?? [])).catch(() => setKeys([])); }, []);
  const run = async (f: () => Promise<GoogleStatus>, done: string) => {
    try {
      const s = await f();
      setKeys(s.keys ?? []);
      setMsg(done);
      return true;
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'Could not save');
      return false;
    }
  };
  const add = () => void run(() => addGoogleKey(key.trim(), label.trim() || undefined), 'Key added').then((ok) => {
    if (ok) { setKey(''); setLabel(''); }
  });
  const move = (i: number, dir: -1 | 1) => {
    const ids = keys.map((k) => k.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => orderGoogleKeys(ids), 'Order saved');
  };
  return (
    <section id="google" className="card p-5 flex flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">Google AI keys (optional)</h2>
      <p className="m-0 text-muted text-xs -mt-1 leading-relaxed">
        Turns on "Time with Google" in Captions: exact word timing. Get a free key at aistudio.google.com.
        Keys are tried in order. If one is at its limit, the next one is used. Only the audio is sent to Google.
        On the free tier Google may use it to improve its models.
      </p>
      <GoogleKeyList keys={keys} onMove={move} onRemove={(id) => void run(() => removeGoogleKey(id), 'Key removed')} />
      <label className="label">Add key
        <div className="flex gap-2">
          <input type="password" autoComplete="off" className="h-[38px] rounded-lg border border-line2 px-2.5 bg-field flex-1" value={key}
            onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" />
          <input type="text" className="h-[38px] rounded-lg border border-line2 px-2.5 bg-field w-32" value={label} maxLength={40}
            onChange={(e) => setLabel(e.target.value)} placeholder="Label (optional)" />
          <button type="button" className="btn-primary h-[38px] px-3 text-xs" disabled={!key.trim()} onClick={add}>Add</button>
        </div>
      </label>
      {msg && <p className="m-0 text-xs text-muted">{msg}</p>}
    </section>
  );
}

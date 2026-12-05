// Home: setup check, "New project" drop area, recent projects grid.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dialog, Icons, Logo } from '../components/ui';
import { systemCheck, type SystemCheck } from '../lib/api';
import { deleteProject, listProjects } from '../lib/db';
import { setPendingFile } from '../lib/pending';
import { formatShort, timeAgo } from '../lib/time';
import type { ProjectMeta } from '../types';

const TINTS = ['#2a3b4a', '#3a2a40', '#2a4036', '#40382a', '#2a2f45', '#402a2f'];

export function SetupCheck() {
  const [check, setCheck] = useState<SystemCheck | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    try {
      setCheck(await systemCheck());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run]);

  const dot = (ok: boolean | undefined) => (
    <span className="w-2 h-2 rounded-full inline-block" style={{ background: ok ? '#3ee0b5' : ok === undefined ? '#6b6b75' : '#ff6b6b' }} />
  );
  const tools = [
    { name: 'FFmpeg', ok: check?.ffmpeg, note: check ? (check.ffmpeg ? 'ready' : 'not found') : '…' },
    { name: 'Whisper', ok: check?.whisper, note: check ? (check.whisper ? `${check.models.whisper} model` : 'not installed') : '…' },
    {
      name: 'Ollama', ok: check ? check.ollama && check.ollamaModelReady : undefined,
      note: check ? (!check.ollama ? 'not running' : check.ollamaModelReady ? 'running' : `${check.models.llm} not downloaded`) : '…',
    },
  ];
  return (
    <section aria-label="Setup check" className="card px-5 py-4 flex items-center gap-5 flex-wrap">
      <span className="font-semibold">Setup check</span>
      {failed ? (
        <span className="text-[#ffb4b4] flex items-center gap-2">{dot(false)} Backend not reachable — start it with <code className="bg-line px-1.5 py-0.5 rounded text-ink">npm run dev</code></span>
      ) : (
        tools.map((t) => (
          <span key={t.name} className="flex items-center gap-1.5">{dot(t.ok)}{t.name} <span className="text-muted">{t.note}</span></span>
        ))
      )}
      <div className="flex-1" />
      {check && !check.ollama && (
        <span className="text-[#ffb4b4]">Start Ollama: run <code className="bg-line px-1.5 py-0.5 rounded text-ink">ollama serve</code></span>
      )}
      {check && check.ollama && !check.ollamaModelReady && (
        <span className="text-[#ffb4b4]">Run <code className="bg-line px-1.5 py-0.5 rounded text-ink">ollama pull {check.models.llm}</code></span>
      )}
      {(failed || (check && (!check.ollama || !check.ollamaModelReady || !check.ffmpeg || !check.whisper))) && (
        <button type="button" onClick={run} disabled={busy} className="btn-outline h-[34px] px-3.5 font-normal">
          {busy ? 'Checking…' : 'Check again'}
        </button>
      )}
    </section>
  );
}

export default function Home() {
  const nav = useNavigate();
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'edited' | 'name' | 'oldest'>('edited');
  const [dragOver, setDragOver] = useState(false);
  const [toDelete, setToDelete] = useState<ProjectMeta | null>(null);

  useEffect(() => {
    listProjects().then(setProjects);
  }, []);

  const shown = useMemo(() => {
    const f = projects.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
    if (sort === 'name') f.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'oldest') f.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    else f.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return f;
  }, [projects, q, sort]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setPendingFile(f);
      nav('/new');
    }
  };

  return (
    <div className="min-h-full bg-bg">
      <header className="min-h-14 flex items-center gap-3 px-6 py-2 border-b border-line bg-bar flex-wrap">
        <Logo />
        <div className="flex-1" />
        <Link to="/settings" className="h-9 px-3.5 rounded-lg border border-line2 text-ink no-underline flex items-center hover:bg-raised">Settings</Link>
      </header>

      <main className="max-w-[1200px] mx-auto px-6 pt-7 pb-12 flex flex-col gap-6">
        <SetupCheck />

        <Link to="/new" onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
          className={`border-2 border-dashed rounded-[18px] px-6 py-11 flex flex-col items-center gap-2.5 text-center no-underline text-ink transition-colors ${dragOver ? 'border-mint bg-[#14201c]' : 'border-line3 bg-[#131317] hover:border-[#4a4a54]'}`}>
          <span className="w-14 h-14 rounded-2xl bg-mint text-bg flex items-center justify-center"><Icons.Plus size={26} strokeWidth={2.6} /></span>
          <span className="text-xl font-bold">New project</span>
          <span className="text-muted">Drop a video here or click to upload · MP4, MOV, MKV · up to 10 min / 500 MB</span>
        </Link>

        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="m-0 text-lg font-semibold flex-1">Recent projects</h2>
          <input aria-label="Search projects" placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)}
            className="field h-[38px] !w-60 bg-[#1f1f25]" />
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-[38px] rounded-lg border border-line2 px-2">
            <option value="edited">Last edited</option>
            <option value="name">Name</option>
            <option value="oldest">Oldest</option>
          </select>
        </div>

        {shown.length === 0 ? (
          <p className="text-muted m-0">{projects.length ? 'No projects match your search.' : 'No projects yet. Start one above — your projects are saved in this browser.'}</p>
        ) : (
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {shown.map((p, i) => (
              <div key={p.id} className="group relative bg-panel border border-line rounded-xl overflow-hidden hover:border-line3">
                <Link to={`/editor/${p.id}`} className="no-underline text-ink flex flex-col">
                  <div className="relative aspect-[16/10] bg-cover bg-center" style={{ background: p.thumbUrl ? `center / cover no-repeat url(${p.thumbUrl}), ${TINTS[i % 6]}` : TINTS[i % 6] }}>
                    <span className="absolute right-2 bottom-2 bg-black/70 px-1.5 py-0.5 rounded text-[11px] text-white">{formatShort(p.duration)}</span>
                    <span className="absolute left-2 top-2 bg-black/70 px-1.5 py-0.5 rounded text-[11px] text-white">{p.ratio}</span>
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <span className="font-semibold truncate">{p.name}</span>
                    <span className="text-muted text-xs">Edited {timeAgo(p.updatedAt)} · {p.captionCount} caption{p.captionCount === 1 ? '' : 's'}</span>
                  </div>
                </Link>
                <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setToDelete(p)}
                  className="absolute right-2 top-2 w-8 h-8 rounded-md bg-black/70 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center">
                  <Icons.Trash size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {toDelete && (
        <Dialog title="Delete project?" onClose={() => setToDelete(null)} width={420}>
          <p className="m-0 text-muted leading-relaxed">“{toDelete.name}” and its captions will be removed from this browser. Your video files in the data folder are kept.</p>
          <div className="flex gap-2 justify-end">
            <button type="button" className="btn-outline h-10 px-4" onClick={() => setToDelete(null)}>Keep it</button>
            <button type="button" className="btn h-10 px-4 bg-danger text-bg font-bold" onClick={async () => {
              await deleteProject(toDelete.id);
              setProjects(await listProjects());
              setToDelete(null);
            }}>Delete project</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

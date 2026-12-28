// Export refstyle02 like the Export dialog: 1080p, 30 fps, burn-in captions, Normalise loudness on.
const db = await import('/src/lib/db.ts');
const api = await import('/src/lib/api.ts');
const p = await db.loadProject('refstyle02');
const { jobId } = await api.startExport({ project: p, resolution: '1080p', fps: 30, burnIn: true, extras: { srt: false, txt: false },
  fileName: 'reference-2-style-edit', mode: 'quality', audio: { normalize: true, cleanup: false, strong: false } });
const job = await api.pollJob(jobId, () => {}, undefined, 2000);
return { status: job.status, result: job.result, error: job.error, warnings: job.warnings };

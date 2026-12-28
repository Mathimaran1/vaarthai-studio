// Thin typed client for the FastAPI backend.

import type {
  AudioClip, Job, MediaItem, Project,
} from '../types';

export class ApiError extends Error {
  code: string;
  extra: Record<string, unknown>;
  constructor(code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

async function parseError(r: Response): Promise<ApiError> {
  try {
    const body = await r.json();
    if (body?.error) {
      const { code, message, ...extra } = body.error;
      return new ApiError(code, message, extra);
    }
    return new ApiError('http_' + r.status, typeof body?.detail === 'string' ? body.detail : `Request failed (${r.status})`);
  } catch {
    return new ApiError('http_' + r.status, `Request failed (${r.status})`);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  } catch {
    throw new ApiError('backend_down', 'Cannot reach the Vaarthai backend. Is it running? (npm run dev)');
  }
  if (!r.ok) throw await parseError(r);
  return r.json() as Promise<T>;
}

const post = <T>(path: string, body: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body) });

// ---- System ---------------------------------------------------------------

export type SystemCheck = {
  ffmpeg: boolean; premium?: boolean;
  limits: { maxSeconds: number; maxBytes: number };
  /** Online demo: files on the server are lost when it restarts. */
  ephemeral?: boolean;
};
export const systemCheck = () => req<SystemCheck>('/api/system/check');

// ---- Jobs -----------------------------------------------------------------

export const getJob = <T>(id: string) => req<Job<T>>(`/api/jobs/${id}`);
export const cancelJob = (id: string) => req<Job>(`/api/jobs/${id}`, { method: 'DELETE' }).catch(() => null);

/** Poll a job until it finishes. Resolves with the final job (done/error/cancelled). */
export async function pollJob<T>(id: string, onUpdate: (j: Job<T>) => void, signal?: AbortSignal, interval = 600): Promise<Job<T>> {
  for (;;) {
    if (signal?.aborted) throw new ApiError('aborted', 'Cancelled');
    const j = await getJob<T>(id);
    onUpdate(j);
    if (j.status === 'done' || j.status === 'error' || j.status === 'cancelled') return j;
    await new Promise((r) => setTimeout(r, interval));
  }
}

// ---- Media ----------------------------------------------------------------

export type UploadResult = {
  mediaId: string; duration: number; width?: number; height?: number; kind: MediaItem['kind'];
  jobId: string; media: MediaItem;
};

/** Multipart upload with progress; returns a handle with `abort()`. */
export function uploadMedia(file: File, onProgress: (p: number) => void, previewHeight = 540) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<UploadResult>((resolve, reject) => {
    xhr.open('POST', '/api/media/upload');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: any = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else if (body?.error) {
        const { code, message, ...extra } = body.error;
        reject(new ApiError(code, message, extra));
      } else reject(new ApiError('http_' + xhr.status, 'Upload failed'));
    };
    xhr.onerror = () => reject(new ApiError('backend_down', 'Cannot reach the Vaarthai backend. Is it running?'));
    xhr.onabort = () => reject(new ApiError('aborted', 'Upload cancelled'));
    const fd = new FormData();
    fd.append('file', file);
    fd.append('previewHeight', String(previewHeight));
    xhr.send(fd);
  });
  return { promise, abort: () => xhr.abort() };
}

export const truncateMedia = (id: string) => post<UploadResult>(`/api/media/${id}/truncate`, {});
export const getMedia = (id: string) => req<MediaItem>(`/api/media/${id}`);

// ---- Export ---------------------------------------------------------------

export type Loudness = { I: number; TP: number; LRA: number };
export type ExportResult = {
  video: string; srt?: string; txt?: string; width: number; height: number; sizeBytes: number;
  loudness?: { before: Loudness; after: Loudness };
};
export const startExport = (body: {
  project: Project; resolution: '720p' | '1080p' | '4K'; fps: 30 | 60; burnIn: boolean;
  extras: { srt: boolean; txt: boolean }; fileName: string; mode?: 'quality' | 'fast';
  audio?: { normalize: boolean; cleanup: boolean; strong?: boolean };
}) => post<{ jobId: string }>('/api/export', body);
/** Speech_Segments of the main voice (preview music ducking). */
export const voiceSegments = (project: Project) =>
  post<{ segments: { start: number; end: number }[] }>('/api/timing/segments', { project });

// ---- Projects backup -------------------------------------------------------

export const backupProject = (p: Project) =>
  req(`/api/projects/${p.id}`, { method: 'PUT', body: JSON.stringify(p) }).catch(() => null);

/** Projects backed up in data/projects (full project JSON, newest first). */
export const listServerProjects = () => req<unknown[]>('/api/projects');

export const listBackups = () => req<Project[]>('/api/projects').catch(() => [] as Project[]);

export type { AudioClip };

// ---- Storytelling ------------------------------------------------------------

export type SfxItem = { id: string; label: string; file: string; duration: number; url: string };
export const listSfx = () => req<SfxItem[]>('/api/sfx');
export const suggestBroll = (captions: { start: number; text: string }[]) =>
  post<{ markers: { time: number; label: string }[] }>('/api/broll/suggest', { captions });
export type StockResult = { id: string; kind: 'image' | 'video'; thumb: string; url: string; width?: number; height?: number; duration?: number; author?: string; page?: string };
/** `pexels`/`pixabay` = a key saved in Settings; `env` = …last4 of keys from server secrets (read-only). */
export type StockStatus = { pexels: boolean; pixabay: boolean; env?: Partial<Record<'pexels' | 'pixabay', string>> };
export const stockStatus = () => req<StockStatus>('/api/settings/stock');
export const saveStockKeys = (keys: { pexels?: string; pixabay?: string }) =>
  req<StockStatus>('/api/settings/stock', { method: 'PUT', body: JSON.stringify(keys) });
export const stockSearch = (provider: 'pexels' | 'pixabay', q: string, type: 'photo' | 'video') =>
  req<{ results: StockResult[] }>(`/api/stock/search?${new URLSearchParams({ provider, q, type })}`);
export const stockImport = (url: string, kind: 'image' | 'video', name: string) =>
  post<{ jobId: string; mediaId: string; kind: MediaItem['kind']; duration: number; media: MediaItem }>('/api/stock/import', { url, kind, name });

// ---- Overlay tools -------------------------------------------------------------
export const removeBackground = (mediaId: string) => post<{ jobId: string }>(`/api/media/${mediaId}/remove-bg`, {});
/** Person cut-out (transparent video) of source seconds [start, end) of a video, full resolution and frame rate. */
/** Where the person is in a clip / photo (0..1 of the frame); null when nobody is found. */
export type Subject = { x: number; y: number; top: number; bottom: number; x0: number; x1: number };
export const findSubject = (mediaId: string) => req<{ subject: Subject | null }>(`/api/media/${mediaId}/subject`).then((r) => r.subject);
export const cutoutPerson = (mediaId: string, start: number, end: number, detailed = true) => post<{ jobId: string }>(`/api/media/${mediaId}/cutout`, { start, end, detailed });
export const reverseMedia = (mediaId: string) => post<{ jobId: string }>(`/api/media/${mediaId}/reverse`, {});

// ---- Caption timing from the audio ----------------------------------------------

export type TimingEstimate = { times: { start: number; end: number }[]; segments: { start: number; end: number }[]; noiseDb: number; duration: number };
export const estimateTiming = (project: Project, texts: string[]) => post<TimingEstimate>('/api/timing/estimate', { project, texts });
/** Time blocks matched to the audio: block times are rough anchors moved to the real pauses (sorted by start). */
// ---- Time with Google (optional; the key stays in the backend) -------------
/** One saved key as the backend shows it: label + last 4 characters only (`until` = epoch seconds when limited). */
/** `readonly` = from the GOOGLE_API_KEYS server secret: can't be removed or moved here. */
export type GoogleKeyInfo = { id: string; label: string; hint: string; status: 'ready' | 'limited' | 'invalid'; until?: number | null; readonly?: boolean };
export type GoogleStatus = { hasKey: boolean; model: string; keys?: GoogleKeyInfo[] };
export const googleStatus = () => req<GoogleStatus>('/api/settings/google');
export const saveGoogleKey = (key: string) => req<GoogleStatus>('/api/settings/google', { method: 'PUT', body: JSON.stringify({ key }) });
export const addGoogleKey = (key: string, label?: string) => post<GoogleStatus>('/api/settings/google/keys', { key, label });
export const removeGoogleKey = (id: string) => req<GoogleStatus>(`/api/settings/google/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const orderGoogleKeys = (ids: string[]) => req<GoogleStatus>('/api/settings/google/keys/order', { method: 'PUT', body: JSON.stringify({ ids }) });
export type GoogleTiming = {
  captions: { id: string; start: number; end: number; words: { text: string; start: number; end: number }[] }[];
  matchRate: number; warnings: string[]; model: string; keysUsed?: string[];
};
/** Starts the job and waits for it. Throws ApiError (no_key | rate_limited | google_error | …) on failure. */
export async function timeWithGoogle(project: Project, captions: { id: string; text: string }[], signal?: AbortSignal): Promise<GoogleTiming> {
  const { jobId } = await post<{ jobId: string }>('/api/timing/google', { project, captions });
  let j: Job<GoogleTiming>;
  try {
    j = await pollJob<GoogleTiming>(jobId, () => undefined, signal, 1000);
  } catch (e) {
    if (signal?.aborted) void cancelJob(jobId);
    throw e;
  }
  if (signal?.aborted) throw new ApiError('aborted', 'Cancelled');
  if (j.status !== 'done' || !j.result) {
    throw new ApiError(j.error?.code ?? 'google_error', j.error?.message ?? (j.status === 'cancelled' ? 'Cancelled' : 'Google timing failed.'));
  }
  return j.result;
}

export type TimingAlign = { times: { start: number; end: number; words: { text: string; start: number; end: number }[] }[]; noiseDb: number; duration: number };
export const alignTiming = (project: Project, blocks: { text: string; start: number; end: number }[]) =>
  post<TimingAlign>('/api/timing/align', { project, blocks });

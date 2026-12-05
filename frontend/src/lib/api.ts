// Thin typed client for the FastAPI backend.

import type {
  AudioClip, Caption, CaptionStyle, Clip, Job, MediaItem, Project, Ratio, SpellingStyle, WordListEntry,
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
  ffmpeg: boolean; whisper: boolean; ollama: boolean; ollamaModelReady: boolean;
  models: { whisper: string; llm: string };
  limits: { maxSeconds: number; maxBytes: number };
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

// ---- Captions -------------------------------------------------------------

export type GenerateOptions = {
  language: 'tanglish' | 'tamil' | 'english';
  maxLines: number;
  charsPerLine: number;
  wordsPerCaption: 'short' | 'sentence' | 'one';
  wordHighlight: boolean;
  autoKeywords: boolean;
  autoEmoji: boolean;
  ratio: Ratio;
  style: CaptionStyle;
  /** full = normal captions; keyphrases = one short phrase every 3–6 s, made into text layers. */
  mode?: 'full' | 'keyphrases';
};
export type KeyPhrase = { start: number; end: number; text: string; kind: 'number' | 'question' | 'claim' };

type Timeline = { media: MediaItem[]; videoTrack: Clip[] };

export const generateCaptions = (body: { projectTimeline: Timeline; options: GenerateOptions; spellingStyle: SpellingStyle; wordList: WordListEntry[] }) =>
  post<{ jobId: string }>('/api/captions/generate', body);

export type SyncedLine = { text: string; start: number; end: number; words: { text: string; start: number; end: number }[] };
export const syncCaptions = (body: { lines: string[]; projectTimeline: Timeline; ratio: Ratio }) =>
  post<{ captions: SyncedLine[]; usedTranscript: boolean }>('/api/captions/sync', body);

export const convertCaptions = (body: { texts: string[]; to: 'tanglish' | 'tamil'; spellingStyle: SpellingStyle; wordList: WordListEntry[] }) =>
  post<{ texts: string[] }>('/api/captions/convert', body);

export type GenerateResult = { captions: Caption[]; warnings: string[] };

// ---- Export ---------------------------------------------------------------

export type ExportResult = { video: string; srt?: string; txt?: string; width: number; height: number; sizeBytes: number };
export const startExport = (body: {
  project: Project; resolution: '720p' | '1080p' | '4K'; fps: 30 | 60; burnIn: boolean;
  extras: { srt: boolean; txt: boolean }; fileName: string; mode?: 'quality' | 'fast';
}) => post<{ jobId: string }>('/api/export', body);

// ---- Projects backup -------------------------------------------------------

export const backupProject = (p: Project) =>
  req(`/api/projects/${p.id}`, { method: 'PUT', body: JSON.stringify(p) }).catch(() => null);

export const listBackups = () => req<Project[]>('/api/projects').catch(() => [] as Project[]);

export type { AudioClip };

// ---- Storytelling ------------------------------------------------------------

export type SfxItem = { id: string; label: string; file: string; duration: number; url: string };
export const listSfx = () => req<SfxItem[]>('/api/sfx');
export const suggestBroll = (captions: { start: number; text: string }[]) =>
  post<{ markers: { time: number; label: string }[]; ai: boolean }>('/api/broll/suggest', { captions });
export type StockResult = { id: string; kind: 'image' | 'video'; thumb: string; url: string; width?: number; height?: number; duration?: number; author?: string; page?: string };
export const stockStatus = () => req<{ pexels: boolean; pixabay: boolean }>('/api/settings/stock');
export const saveStockKeys = (keys: { pexels?: string; pixabay?: string }) =>
  req<{ pexels: boolean; pixabay: boolean }>('/api/settings/stock', { method: 'PUT', body: JSON.stringify(keys) });
export const stockSearch = (provider: 'pexels' | 'pixabay', q: string, type: 'photo' | 'video') =>
  req<{ results: StockResult[] }>(`/api/stock/search?${new URLSearchParams({ provider, q, type })}`);
export const stockImport = (url: string, kind: 'image' | 'video', name: string) =>
  post<{ jobId: string; mediaId: string; kind: MediaItem['kind']; duration: number; media: MediaItem }>('/api/stock/import', { url, kind, name });

// ---- Overlay tools -------------------------------------------------------------
export const removeBackground = (mediaId: string) => post<{ jobId: string }>(`/api/media/${mediaId}/remove-bg`, {});
export const reverseMedia = (mediaId: string) => post<{ jobId: string }>(`/api/media/${mediaId}/reverse`, {});

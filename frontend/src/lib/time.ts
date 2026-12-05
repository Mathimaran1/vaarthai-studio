// Time formatting / parsing helpers.

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');

/** 75.5 -> "01:15" (or "1:01:15" past an hour). */
export function formatShort(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = Math.floor(s % 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

/** 6.23 -> "00:00:06.23" (player clock). */
export function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const cs = Math.floor((r - Math.floor(r)) * 100);
  return `${pad(h)}:${pad(m)}:${pad(r)}.${pad(cs)}`;
}

/** 6.2 -> "00:06.2" (caption list). */
export function formatTenths(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${pad(m)}:${r.toFixed(1).padStart(4, '0')}`;
}

/**
 * Parse "01:02:03,456", "02:03.4", "1:05", "[00:01]" or "75.2" into seconds.
 * Returns NaN when the string isn't a timestamp.
 */
export function parseTimestamp(raw: string): number {
  const s = raw.trim().replace(/^\[|\]$/g, '').replace(',', '.');
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return NaN;
  const parts = s.split(':').map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** "Edited X ago" style relative time. */
export function timeAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 172800) return 'yesterday';
  if (diff < 604800) return `${Math.floor(diff / 86400)} days ago`;
  if (diff < 1209600) return 'last week';
  return new Date(iso).toLocaleDateString();
}

export function hhmm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Filmstrip thumbnails for timeline video clips (GET /api/media/{id}/thumbs).

import { useEffect, useState } from 'react';

export type Filmstrip = { interval: number; urls: string[] };
const cache = new Map<string, Promise<Filmstrip>>();

export function useFilmstrip(mediaId: string | undefined, ready: boolean | undefined): Filmstrip | null {
  const [strip, setStrip] = useState<Filmstrip | null>(null);
  useEffect(() => {
    if (!mediaId) return;
    let alive = true;
    const key = `${mediaId}:${ready ? 1 : 0}`;
    let p = cache.get(key);
    if (!p) {
      p = fetch(`/api/media/${mediaId}/thumbs`).then((r) => (r.ok ? r.json() : { interval: 0, urls: [] })).catch(() => ({ interval: 0, urls: [] }));
      cache.set(key, p);
    }
    p.then((s) => alive && setStrip(s));
    return () => {
      alive = false;
    };
  }, [mediaId, ready]);
  return strip;
}

// Waveform peaks cache (20 values per second, 0..1) loaded from the backend.

import { useEffect, useState } from 'react';

const cache = new Map<string, number[]>();
const pending = new Map<string, Promise<number[]>>();

export function usePeaks(url?: string): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(url ? cache.get(url) ?? null : null);
  useEffect(() => {
    if (!url) return;
    if (cache.has(url)) {
      setPeaks(cache.get(url)!);
      return;
    }
    let alive = true;
    let p = pending.get(url);
    if (!p) {
      p = fetch(url).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      pending.set(url, p);
    }
    p.then((v: number[]) => {
      cache.set(url, v);
      if (alive) setPeaks(v);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return peaks;
}

export const PEAKS_PER_SECOND = 20;

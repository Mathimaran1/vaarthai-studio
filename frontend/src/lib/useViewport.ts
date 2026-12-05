// Viewport-driven layout modes.
// - compact: window height < 820px (e.g. a 1366×768 laptop with browser bars)
// - narrow:  window width < 1440px (left panel shows 5 tabs + "More")

import { useEffect, useState } from 'react';

export const COMPACT_MAX_H = 820;
export const NARROW_MAX_W = 1440;

function read() {
  return { compact: window.innerHeight < COMPACT_MAX_H, narrow: window.innerWidth < NARROW_MAX_W };
}

export function useViewport() {
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = () => setV((prev) => {
      const next = read();
      return prev.compact === next.compact && prev.narrow === next.narrow ? prev : next;
    });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.compact = v.compact ? '1' : '0';
  }, [v.compact]);
  return v;
}

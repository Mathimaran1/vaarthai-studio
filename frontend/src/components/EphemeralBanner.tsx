// Small persistent notice for online demos (backend VAARTHAI_EPHEMERAL=1): files on the server don't survive a restart.

import { useEffect, useState } from 'react';
import { systemCheck } from '../lib/api';

export const EPHEMERAL_TEXT = "Online demo: uploads and exports are deleted when the server restarts. Download your export when it's done.";

let cached: Promise<boolean> | null = null;
const isEphemeral = () => (cached ??= systemCheck().then((s) => !!s.ephemeral).catch(() => { cached = null; return false; }));

export function EphemeralNotice() {
  return (
    <div role="note" className="px-4 py-1.5 text-xs text-center bg-[#3a2f12] text-[#ffd98a] border-b border-[#5a4a1a]">
      {EPHEMERAL_TEXT}
    </div>
  );
}

export default function EphemeralBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    void isEphemeral().then((v) => { if (live) setShow(v); });
    return () => { live = false; };
  }, []);
  return show ? <EphemeralNotice /> : null;
}

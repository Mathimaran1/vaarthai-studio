// Styles tab: one-click stacked looks. Clicking one restyles ALL captions (one undo step) and
// shows "Applied to N captions" with an Undo button. Tiles are drawn by the real renderer.

import { useEffect, useRef, useState } from 'react';
import { drawStack, stackBounds, unitFrame, type CaptionLine } from '../../../shared/stack.ts';
import { lookPreset, lineStyle, stackYs, type LookDef, type Role } from '../../../shared/storyPreset.ts';
import { loadPremiumFonts, premiumFontsLoaded } from '../lib/premium';
import { BACKDROPS, pickBackdrop, tileCrop } from '../lib/stackStyle';
import { GRID_LOOKS, LOOKS, STORY, applyLook, lookOf, reapplyStory, storyLookId, storySwitches } from '../lib/storyLooks';
import { useEditor } from '../store/editorStore';
import { undo, useProjectStore } from '../store/projectStore';
import { useSettings } from '../store/settingsStore';

const SAMPLE: [string, Role][] = [['you don\'t need a huge', 'lead'], ['INVESTMENT TO START A', 'emphasis'], ['Business', 'tail']];
const TILE_ASPECT = 4 / 3;

/** The three sample lines laid out exactly like applyLook places them (preset frame, preset y positions). */
function sampleLines(look: LookDef): { lines: CaptionLine[]; W: number; H: number } {
  const p = lookPreset(STORY, look);
  const [W, H] = p.frame;
  const u = unitFrame(W, H);
  const ys = stackYs(p, SAMPLE.length, u.H, u.W);
  return { lines: SAMPLE.map(([text, role], i) => ({ ...lineStyle(p, role), text, x: 0.5, y: ys[i] })), W, H };
}

function LookTile({ look, label, ready, on, onClick }: { look: LookDef; label: string; ready: boolean; on: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const w = cv.clientWidth || 150;
      const h = w / TILE_ASPECT;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d')!;
      const { lines, W, H } = sampleLines(look);
      // Soft photo-like backdrop (darker when the line colours need it) with a faint vignette.
      const bd = BACKDROPS[pickBackdrop(lines)];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, bd[0]);
      g.addColorStop(1, bd[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      const v = ctx.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.width * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, cv.width, cv.height);
      if (!ready) return;
      // Same renderer as the export, on the preset frame, cropped to the stack.
      const crop = tileCrop(stackBounds(ctx, lines, W, H), TILE_ASPECT);
      const k = cv.width / crop.w;
      ctx.setTransform(k, 0, 0, k, -crop.x * k, -crop.y * k);
      drawStack(ctx, { start: 0, end: 10, lines }, 5, W, H, { allLines: true });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    draw();
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', draw);
    return () => fonts?.removeEventListener?.('loadingdone', draw);
  }, [look, ready]);
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={`Apply the ${label} look to all captions`}
      className="group flex flex-col gap-1 min-w-0 text-left transition-transform duration-150 hover:-translate-y-0.5">
      <canvas ref={ref} aria-hidden="true"
        className={`block w-full rounded-lg shadow-sm transition-shadow group-hover:shadow-lg ${on ? 'ring-2 ring-mint' : 'ring-1 ring-line group-hover:ring-line3'}`}
        style={{ aspectRatio: '4 / 3' }} />
      <span className={`text-xs truncate px-0.5 ${on ? 'text-mint' : 'text-muted'}`} title={label}>{label}</span>
    </button>
  );
}

export default function StackLooks() {
  const update = useProjectStore((s) => s.update);
  const count = useProjectStore((s) => s.project?.captions.length ?? 0);
  const toast = useEditor((s) => s.toast);
  const stopwords = useSettings((s) => s.stopwords);
  const numberPop = useSettings((s) => s.numberPop);
  const selection = useEditor((s) => s.selection);
  const selected = useProjectStore((s) => (selection?.kind === 'caption' ? s.project?.captions.find((c) => c.id === selection.id) : undefined));
  const current = lookOf(selected);
  // Story switches: the selected caption's Story variant when it has one, else the remembered setting.
  const savedWhite = useSettings((s) => s.storyWhite);
  const savedThree = useSettings((s) => s.storyThree);
  const sw = storySwitches(current) ?? { white: savedWhite, three: savedThree };
  const storyId = storyLookId(sw.white, sw.three);
  const storyLook = LOOKS.find((l) => l.id === storyId) ?? LOOKS[0];
  const [ready, setReady] = useState(premiumFontsLoaded());
  useEffect(() => { void loadPremiumFonts().then(() => setReady(true)).catch(() => setReady(false)); }, []);
  const opts = { stopwords: stopwords ?? undefined, numberPop };

  const apply = (look: LookDef) => {
    if (!count) return toast({ kind: 'info', text: 'Add captions first (Captions → Paste text).' });
    let n = 0;
    let j = 0;
    update((p) => {
      const r = applyLook(p, look.id, opts);
      n = r.count;
      j = r.joined;
      return r.project;
    });
    toast({ kind: 'success', text: `Applied to ${n} captions${j ? ` (${j} short caption${j === 1 ? '' : 's'} joined)` : ''}`, action: { label: 'Undo', run: () => undo() } });
  };

  /** Change a Story switch; captions already using a Story look get the matching look (one undo step). */
  const setSwitch = (white: boolean, three: boolean, text: string) => {
    useSettings.setState({ storyWhite: white, storyThree: three });
    const proj = useProjectStore.getState().project;
    const r = proj && reapplyStory(proj, white, three, opts);
    if (!r) return;
    update(() => r.project);
    toast({ kind: 'success', text: `Story: ${text}`, action: { label: 'Undo', run: () => undo() } });
  };

  const seg = (on: boolean) => `px-2 py-0.5 rounded ${on ? 'bg-mint/20 text-mint' : 'text-muted hover:text-ink'}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h3 className="m-0 text-[13px] font-semibold">Stacked looks</h3>
        <span className="text-faint text-xs">One click · all captions</span>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
        {GRID_LOOKS.map((l) => l.id === 'story'
          ? <LookTile key={l.id} look={storyLook} label={l.label} ready={ready} on={!!storySwitches(current)} onClick={() => apply(storyLook)} />
          : <LookTile key={l.id} look={l} label={l.label} ready={ready} on={current === l.id} onClick={() => apply(l)} />)}
      </div>
      <div className="flex flex-col gap-1.5 rounded-md border border-line px-2 py-1.5 text-xs text-muted" aria-label="Story options">
        <span className="text-faint">Story options</span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sw.white}
            onChange={(e) => setSwitch(e.target.checked, sw.three, `white first line ${e.target.checked ? 'on' : 'off'}`)} />
          White first line
        </label>
        <div className="flex items-center gap-2">
          <span>Last line font</span>
          <div role="group" aria-label="Last line font" className="flex gap-0.5 rounded border border-line p-0.5">
            <button type="button" aria-pressed={!sw.three} className={seg(!sw.three)}
              onClick={() => sw.three && setSwitch(sw.white, false, 'last line Tinos')}>Tinos</button>
            <button type="button" aria-pressed={sw.three} className={seg(sw.three)}
              onClick={() => !sw.three && setSwitch(sw.white, true, 'last line Gelasio')}>Gelasio</button>
          </div>
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={numberPop} onChange={(e) => useSettings.setState({ numberPop: e.target.checked })} />
        Big number for captions with numbers
      </label>
    </div>
  );
}

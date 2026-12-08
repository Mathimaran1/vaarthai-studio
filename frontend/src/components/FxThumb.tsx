// A tile picture of the user's own clip with an effect, transition or motion on it, drawn by the shared compositor
// (the same code as the preview and export). It plays while the pointer is over the tile.
import { useEffect, useRef } from 'react';
import { drawFrame, type CompositorEnv, type Scene } from '../../../shared/compositor.ts';
import { newEffect, type Effect, type EffectType, type MediaLayer, type MotionPreset, type TransitionType } from '../../../shared/layers.ts';
import { applyMotion } from '../lib/layerOps';

const W = 96;
const H = 72;
const LOOP = 1.6;

export type ThumbShow = { effect: Effect } | { transition: TransitionType } | { motion: MotionPreset };

/** What a tile shows for an effect type: settings strong enough to be seen at tile size. */
export function sampleEffect(type: EffectType): Effect {
  const e = newEffect(type);
  if (type === 'curves') return { ...e, curves: { m: [0, 0.14, 0.5, 0.86, 1] } };
  if (type === 'adjust') return { ...e, adjust: { exposure: 0.35, saturation: 0.4 } };
  if (type === 'temperature') return { ...e, amount: 0.9 };
  return { ...e, amount: 0.9 };
}

const canvasOf = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** The picture cropped to the tile, and a second, clearly different one for the far side of a transition. */
function pictures(img: HTMLImageElement) {
  const a = canvasOf(W, H);
  const s = Math.max(W / img.width, H / img.height);
  a.getContext('2d')!.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
  const b = canvasOf(W, H);
  const c = b.getContext('2d')!;
  c.filter = 'hue-rotate(160deg) brightness(0.75)';
  c.translate(W, 0);
  c.scale(-1, 1);
  c.drawImage(a, 0, 0);
  return { a, b };
}

function sceneFor(show: ThumbShow, id: string): Scene {
  const clip = (n: string, mediaId: string, trackStart: number) => ({ id: `${id}${n}`, mediaId, trackStart, in: 0, out: LOOP });
  const scene: Scene = {
    background: '#000000', media: [{ id: 'a', kind: 'image', width: W, height: H }, { id: 'b', kind: 'image', width: W, height: H }],
    videoTrack: [clip('1', 'a', 0)], layers: [], tracks: [], captions: [],
  };
  if ('effect' in show) scene.videoTrack = [{ ...clip('1', 'a', 0), effects: [show.effect] }];
  else if ('transition' in show) {
    scene.videoTrack = [{ ...clip('1', 'a', 0), out: LOOP / 2 }, { ...clip('2', 'b', LOOP / 2), transitionIn: { type: show.transition, duration: 0.8 } }];
  } else {
    const layer: MediaLayer = {
      kind: 'media', id: `${id}m`, trackId: 't', mediaId: 'a', start: 0, end: LOOP, in: 0, out: LOOP, speed: 1, volume: 0, muted: true,
      opacity: 1, blend: 'normal', blur: 0, transform: { x: 0.5, y: 0.5, w: 1, h: 1, scale: 1, rotation: 0, panX: 0, panY: 0 },
    };
    scene.videoTrack = [];
    scene.layers = [applyMotion(layer, show.motion)];
    scene.tracks = [{ id: 't', kind: 'overlay', name: 'Overlay' }];
  }
  return scene;
}

/** Still moment shown when not hovered. */
const restAt = (show: ThumbShow) => ('transition' in show ? LOOP / 2 - 0.1 : 'motion' in show ? LOOP * 0.7 : 0.033);

let seq = 0;

export default function FxThumb({ src, show }: { src?: string; show: ThumbShow }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(show);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas?.getContext('2d') || !src) return;
    const what = JSON.parse(key) as ThumbShow;
    const tile = canvas.closest('button') ?? canvas;
    const img = new Image();
    let raf = 0;
    let stop = () => {};
    img.onload = () => {
      const pics = pictures(img);
      const scene = sceneFor(what, `thumb${++seq}`);
      const env: CompositorEnv = { createCanvas: canvasOf, frame: (_k, mediaId) => (mediaId === 'b' ? pics.b : pics.a) };
      const draw = (t: number) => drawFrame(canvas, scene, t, W, H, env);
      const play = () => {
        cancelAnimationFrame(raf);
        const t0 = performance.now();
        const step = () => { draw(((performance.now() - t0) / 1000) % LOOP); raf = requestAnimationFrame(step); };
        step();
      };
      const rest = () => { cancelAnimationFrame(raf); draw(restAt(what)); };
      rest();
      const on: [string, () => void][] = [['pointerenter', play], ['pointerleave', rest], ['focus', play], ['blur', rest]];
      on.forEach(([n, f]) => tile.addEventListener(n, f));
      stop = () => on.forEach(([n, f]) => tile.removeEventListener(n, f));
    };
    img.src = src;
    return () => { img.onload = null; cancelAnimationFrame(raf); stop(); };
  }, [src, key]);
  return <canvas ref={ref} width={W} height={H} aria-hidden="true" className="w-full aspect-[4/3] rounded bg-field" />;
}

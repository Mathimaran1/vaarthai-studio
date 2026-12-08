// "Text behind person": a front layer (person cut-out) is drawn after every other layer and the premium captions.
// Usage: node render/front.test.ts   (exit code 1 on failure)

import { createCanvas } from '@napi-rs/canvas';
import { drawFrame, type CompositorEnv, type Scene } from '../shared/compositor.ts';
import { FULL_FRAME, type MediaLayer } from '../shared/layers.ts';
import type { RenderCaption } from '../shared/captionRenderer.ts';
import type { CaptionLine } from '../shared/stack.ts';

const W = 108, H = 192;
const solid = (color: string) => {
  const c = createCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.fillRect(0, 0, W, H);
  return c;
};
const sources: Record<string, ReturnType<typeof solid>> = { red: solid('#ff0000'), blue: solid('#0000ff') };
const env: CompositorEnv = {
  createCanvas: (w, h) => createCanvas(w, h) as never,
  frame: (_k, mediaId) => sources[mediaId] as never,
};
const layer = (id: string, mediaId: string, trackId: string, front?: boolean): MediaLayer => ({
  kind: 'media', id, trackId, mediaId, start: 0, end: 2, in: 0, out: 2, speed: 1, volume: 0, opacity: 1, blend: 'normal', blur: 0,
  transform: { ...FULL_FRAME }, front,
});
// Track order: index 0 is drawn on top. "low" holds red, "high" holds blue.
const scene = (front: boolean): Scene => ({
  background: '#000000', media: [{ id: 'red', kind: 'image', width: W, height: H }, { id: 'blue', kind: 'image', width: W, height: H }],
  videoTrack: [], tracks: [{ id: 'high', kind: 'overlay', name: 'O2' }, { id: 'low', kind: 'overlay', name: 'O1' }],
  layers: [layer('r', 'red', 'low', front), layer('b', 'blue', 'high')], captions: [],
});
const centre = (front: boolean) => {
  const c = createCanvas(W, H);
  drawFrame(c as never, scene(front), 1, W, H, env);
  return [...c.getContext('2d').getImageData(W / 2, H / 2, 1, 1).data.slice(0, 3)];
};
const normal = centre(false), front = centre(true);
const ok = normal[2] > 200 && normal[0] < 50 && front[0] > 200 && front[2] < 50;
console.log(ok ? 'front layer: ok' : `front layer: FAIL normal=${normal} front=${front}`);

// Stacked caption (lead / emphasis / tail + number pop, one-by-one): every line goes under the person cut-out.
// Each line is a solid green block "█" so its centre pixel is green unless the front layer covers it.
const block = (y: number, role: CaptionLine['role']): CaptionLine => ({ text: '███', x: 0.5, y, fontFamily: 'Inter', size: 120, color: '#00ff00', width: 0.9, align: 'center', role });
const stack: RenderCaption = {
  id: 's', text: 'a\nb\nc', start: 0, end: 2, x: 0.5, y: 0.5, maxWidth: 0.9, preset: {} as RenderCaption['preset'],
  lines: [block(0.2, 'lead'), block(0.45, 'emphasis'), block(0.7, 'tail')], lineTiming: 'onebyone', numberPop: block(0.9, undefined),
};
const lineScene = (front: boolean): Scene => ({ ...scene(false), layers: front ? [layer('r', 'red', 'low', true)] : [], captions: [stack] });
const at = (front: boolean, y: number, t: number) => {
  const c = createCanvas(W, H);
  drawFrame(c as never, lineScene(front), t, W, H, env);
  return [...c.getContext('2d').getImageData(W / 2, Math.round(H * y), 1, 1).data.slice(0, 3)];
};
let lines = true;
for (const y of [0.2, 0.45, 0.7, 0.9]) {
  const shown = at(false, y, 1.9), hidden = at(true, y, 1.9);
  const good = shown[1] > 200 && hidden[0] > 200 && hidden[1] < 50;
  if (!good) console.log(`stack line y=${y}: FAIL shown=${shown} behind=${hidden}`);
  lines &&= good;
}
console.log(lines ? 'stacked lines behind person: ok' : 'stacked lines behind person: FAIL');
process.exit(ok && lines ? 0 : 1);

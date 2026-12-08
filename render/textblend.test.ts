// Text layers are blended as a whole: at 50% opacity the text must equal the full-opacity text at half strength.
// (Blending each outline / shadow / fill separately makes overlaps darker and blend modes look muddy.)
// Usage: node render/textblend.test.ts   (exit code 1 on failure)

import { createCanvas } from '@napi-rs/canvas';
import { drawFrame, type CompositorEnv, type Scene } from '../shared/compositor.ts';
import { FULL_FRAME, type TextLayer } from '../shared/layers.ts';
import { templateDef } from '../shared/textTemplates.ts';
import { registerFonts } from './overlayCore.ts';

registerFonts();
const W = 270, H = 480;
const env: CompositorEnv = { createCanvas: (w, h) => createCanvas(w, h) as never, frame: () => null };
const layer = (opacity: number): TextLayer => ({
  kind: 'text', id: 'h', trackId: 't', template: 'hook', data: { ...templateDef('hook').defaults }, start: 0, end: 4,
  opacity, blend: 'normal', blur: 0, transform: { ...FULL_FRAME, y: templateDef('hook').y },
});
const render = (opacity: number) => {
  const scene: Scene = { background: '#000000', media: [], videoTrack: [], tracks: [{ id: 't', kind: 'text', name: 'Text 1' }], layers: [layer(opacity)], captions: [] };
  const c = createCanvas(W, H);
  drawFrame(c as never, scene, 2, W, H, env);
  return c.getContext('2d').getImageData(0, 0, W, H).data;
};
const full = render(1), half = render(0.5);
let worst = 0, ink = 0;
for (let i = 0; i < full.length; i += 4) {
  for (let k = 0; k < 3; k++) {
    if (full[i + k] > 40) ink++;
    worst = Math.max(worst, Math.abs(half[i + k] - full[i + k] * 0.5));
  }
}
const ok = ink > 500 && worst <= 3;
console.log(ok ? 'text blend as a whole: ok' : `text blend as a whole: FAIL worst=${worst} ink=${ink}`);
process.exit(ok ? 0 : 1);

import { describe, expect, it } from 'vitest';
import { screenFromPixels } from './screenColour';

/** w x h frame: `bg` everywhere, a grey person block in the middle. */
function frame(bg: [number, number, number], w = 40, h = 70, noise = 0) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, person = x > w * 0.25 && x < w * 0.75 && y > h * 0.2;
    const n = noise ? (((x * 7 + y * 13) % 5) - 2) * noise : 0;
    const c = person ? [200, 200, 200] : [bg[0] + n, bg[1] + n, bg[2] + n];
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}

describe('screenFromPixels', () => {
  it('finds a green screen and returns its colour', () => {
    const s = screenFromPixels(frame([140, 170, 40], 40, 70, 3), 40, 70);
    expect(s?.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseInt(s!.hex.slice(3, 5), 16)).toBeGreaterThan(150);
  });
  it('finds a lime / olive screen (hue about 68°), as in a real reel', () => expect(screenFromPixels(frame([124, 135, 54]), 40, 70)).not.toBeNull());
  it('ignores a yellow wall', () => expect(screenFromPixels(frame([220, 205, 60]), 40, 70)).toBeNull());
  it('finds a blue screen', () => expect(screenFromPixels(frame([30, 70, 200]), 40, 70)).not.toBeNull());
  it('ignores a plain wall, a red wall and a busy background', () => {
    expect(screenFromPixels(frame([220, 220, 215]), 40, 70)).toBeNull();
    expect(screenFromPixels(frame([200, 40, 40]), 40, 70)).toBeNull();
    const busy = frame([140, 170, 40], 40, 70, 40);
    expect(screenFromPixels(busy, 40, 70)).toBeNull();
  });
});

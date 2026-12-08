// Our own colour filters and the Adjust sliders. Pure colour maths, baked into the table in grade.ts.

/** Slider values, each -1..1 (fade 0..1); missing = 0. */
export type Adjust = Partial<Record<'exposure' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks'
  | 'temperature' | 'tint' | 'saturation' | 'vibrance' | 'fade', number>>;

export const ADJUST_SLIDERS: { key: keyof Adjust; label: string; min: number }[] = [
  { key: 'exposure', label: 'Exposure', min: -1 }, { key: 'contrast', label: 'Contrast', min: -1 },
  { key: 'highlights', label: 'Highlights', min: -1 }, { key: 'shadows', label: 'Shadows', min: -1 },
  { key: 'whites', label: 'Whites', min: -1 }, { key: 'blacks', label: 'Blacks', min: -1 },
  { key: 'temperature', label: 'Temperature', min: -1 }, { key: 'tint', label: 'Tint', min: -1 },
  { key: 'saturation', label: 'Saturation', min: -1 }, { key: 'vibrance', label: 'Vibrance', min: -1 },
  { key: 'fade', label: 'Fade', min: 0 },
];

export type Filter = {
  id: string; label: string; adjust: Adjust;
  /** Colour added to the dark / light parts (RGB offsets). */
  shadowTint?: [number, number, number]; lightTint?: [number, number, number];
  sepia?: boolean; sharpen?: number;
};

export const FILTERS: Filter[] = [
  { id: 'mono', label: 'Mono Classic', adjust: { saturation: -1, contrast: 0.1 } },
  { id: 'mono-punch', label: 'Mono Punch', adjust: { saturation: -1, contrast: 0.45, exposure: -0.06 } },
  { id: 'mono-matte', label: 'Mono Matte', adjust: { saturation: -1, fade: 0.5 } },
  { id: 'sepia', label: 'Sepia', adjust: {}, sepia: true },
  { id: 'warm-glow', label: 'Warm Glow', adjust: { temperature: 0.35, exposure: 0.05 } },
  { id: 'cool-air', label: 'Cool Air', adjust: { temperature: -0.35 } },
  { id: 'vivid-pop', label: 'Vivid Pop', adjust: { saturation: 0.35, contrast: 0.1 } },
  { id: 'faded-film', label: 'Faded Film', adjust: { fade: 0.5, saturation: -0.15 } },
  { id: 'teal-orange', label: 'Teal & Orange', adjust: { contrast: 0.08 }, shadowTint: [-0.07, 0.01, 0.08], lightTint: [0.08, 0.01, -0.08] },
  { id: 'cinema-soft', label: 'Cinema Soft', adjust: { contrast: 0.14, saturation: -0.12, highlights: -0.15 } },
  { id: 'night', label: 'Night Boost', adjust: { shadows: 0.5, exposure: 0.1, saturation: 0.1 } },
  { id: 'food', label: 'Food Warm', adjust: { saturation: 0.25, contrast: 0.1, temperature: 0.18 } },
  { id: 'skin', label: 'Skin Soft', adjust: { contrast: -0.08, exposure: 0.07, temperature: 0.1 } },
  { id: 'crisp', label: 'Crisp', adjust: { contrast: 0.07, saturation: 0.1 }, sharpen: 0.6 },
];
export const filterById = (id?: string) => FILTERS.find((f) => f.id === id);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const luma = (px: number[]) => 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2];

/** Apply the sliders to one RGB colour (0..1) in place. `gains` are the temperature channel gains. */
export function adjustColour(px: number[], a: Adjust, gains: number[]): void {
  const tint = a.tint ?? 0; // + = magenta, - = green
  const tintGain = [1 + 0.1 * tint, 1 - 0.15 * tint, 1 + 0.1 * tint];
  for (let c = 0; c < 3; c++) {
    let v = clamp01(px[c] * gains[c] * tintGain[c] * 2 ** (0.8 * (a.exposure ?? 0)));
    // Tone ranges: each slider is strongest in its own part of the scale.
    v += 0.6 * (a.shadows ?? 0) * v * (1 - v) ** 2 + 0.6 * (a.highlights ?? 0) * v * v * (1 - v);
    v += 0.2 * (a.blacks ?? 0) * (1 - v) ** 4 + 0.2 * (a.whites ?? 0) * v ** 4;
    v = (clamp01(v) - 0.5) * (1 + 0.6 * (a.contrast ?? 0)) + 0.5;
    px[c] = clamp01(v);
  }
  const y = luma(px);
  const spread = Math.max(...px) - Math.min(...px);
  const sat = (1 + (a.saturation ?? 0)) * (1 + (a.vibrance ?? 0) * (1 - spread)); // vibrance spares strong colours
  const fade = 0.18 * (a.fade ?? 0);
  for (let c = 0; c < 3; c++) px[c] = fade + clamp01(y + (px[c] - y) * sat) * (1 - 1.7 * fade);
}

/** Apply a filter to one RGB colour in place. */
export function filterColour(px: number[], f: Filter, gains: number[]): void {
  if (f.sepia) {
    const [r, g, b] = px;
    px[0] = clamp01(0.393 * r + 0.769 * g + 0.189 * b);
    px[1] = clamp01(0.349 * r + 0.686 * g + 0.168 * b);
    px[2] = clamp01(0.272 * r + 0.534 * g + 0.131 * b);
  }
  adjustColour(px, f.adjust, gains);
  const y = luma(px);
  for (let c = 0; c < 3; c++) px[c] = clamp01(px[c] + (f.shadowTint?.[c] ?? 0) * (1 - y) + (f.lightTint?.[c] ?? 0) * y);
}

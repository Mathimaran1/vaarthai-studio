// Built-in backdrops for "Replace background": drawn once on a canvas and uploaded as a normal photo
// the first time they are used (nothing is uploaded until the user clicks Replace).

export type Backdrop = { id: string; label: string; stops: [string, string]; radial?: boolean };

export const BACKDROPS: Backdrop[] = [
  { id: 'studio', label: 'Studio white', stops: ['#ffffff', '#e4e6ea'], radial: true },
  { id: 'grey', label: 'Soft grey', stops: ['#d9dce1', '#aeb3bb'] },
  { id: 'black', label: 'Black', stops: ['#1a1a1f', '#050507'], radial: true },
  { id: 'yellow', label: 'Yellow', stops: ['#ffe14d', '#ffb800'] },
  { id: 'red', label: 'Red', stops: ['#ff3b3b', '#a80f12'], radial: true },
  { id: 'sky', label: 'Sky blue', stops: ['#7cc4ff', '#2f7de1'] },
];

/** PNG for a backdrop at the project's frame size (1080 wide, as the compositor uses). */
export async function backdropFile(b: Backdrop, ratio: '9:16' | '16:9' | '1:1'): Promise<File> {
  const [w, h] = ratio === '9:16' ? [1080, 1920] : ratio === '1:1' ? [1080, 1080] : [1920, 1080];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const g = b.radial ? ctx.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.75) : ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, b.stops[0]); g.addColorStop(1, b.stops[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error('Could not draw the backdrop'))), 'image/png'));
  return new File([blob], `Backdrop ${b.label}.png`, { type: 'image/png' });
}

export const backdropCss = (b: Backdrop) => b.radial
  ? `radial-gradient(circle at 50% 40%, ${b.stops[0]}, ${b.stops[1]} 75%)` : `linear-gradient(${b.stops[0]}, ${b.stops[1]})`;

/**
 * Music ducking gain under the voice (dB), shared by the preview. The export uses the same math
 * as an FFmpeg expression (backend/services/ffmpeg_service.py duck_db_expr).
 * Inside a voice segment the gain is `depth`; it ramps down over `attack` from the segment start
 * and back up over `release` after the segment end; 0 dB elsewhere.
 */
export function duckGainDb(t: number, segs: [number, number][], depth = -12, attack = 0.2, release = 0.4): number {
  let g = 0;
  for (const [s, e] of segs) {
    const v = t < s || t > e + release ? 0 : t < s + attack ? (depth * (t - s)) / attack
            : t <= e ? depth : depth * (1 - (t - e) / release);
    g = Math.min(g, v);
  }
  return g;
}

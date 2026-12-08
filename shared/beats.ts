// Beat detection for the music track: no models, just the loudness curve of the audio.
// 1. loudness every 10 ms, 2. "onset" = how much it jumped up (a drum hit), 3. the tempo is the spacing that repeats best
// (autocorrelation, 70–180 BPM), 4. the phase is the offset where the hits line up. Result is a regular grid, which is
// what you want for cutting on the beat.

export type BeatResult = { bpm: number; beats: number[]; confidence: number };

const HOP = 0.01; // seconds per envelope step

/** Onset strength per 10 ms step. */
export function onsetEnvelope(mono: Float32Array, sr: number): Float32Array {
  const hop = Math.max(1, Math.round(sr * HOP));
  const n = Math.floor(mono.length / hop);
  const loud = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) s += mono[k] * mono[k];
    loud[i] = Math.log(1 + 80 * Math.sqrt(s / hop));
  }
  const env = new Float32Array(n);
  for (let i = 1; i < n; i++) env[i] = Math.max(0, loud[i] - loud[i - 1]);
  // remove the slow average so a steady loud part does not count as "beats"
  const w = 50;
  const out = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += env[i];
    if (i >= 2 * w) acc -= env[i - 2 * w];
    const mean = acc / Math.min(i + 1, 2 * w);
    out[i] = Math.max(0, env[i] - mean);
  }
  return out;
}

export function detectBeats(mono: Float32Array, sr: number, minBpm = 70, maxBpm = 180): BeatResult | null {
  const hopSec = Math.max(1, Math.round(sr * HOP)) / sr; // the real length of one step (the hop is a whole number of samples)
  const env = onsetEnvelope(mono, sr);
  const n = env.length;
  if (n < 300) return null; // under 3 s
  const lo = Math.round(60 / maxBpm / hopSec), hi = Math.round(60 / minBpm / hopSec);
  let best = 0, bestLag = 0, total = 0;
  const score = new Float32Array(hi + 1);
  for (let lag = lo; lag <= hi; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += env[i] * env[i - lag];
    s /= n - lag;
    // a hit also repeats at twice the spacing, so reward lags whose double repeats too (picks the beat, not the half-beat)
    const l2 = lag * 2;
    if (l2 < n) { let s2 = 0; for (let i = l2; i < n; i++) s2 += env[i] * env[i - l2]; s += 0.5 * (s2 / (n - l2)); }
    score[lag] = s; total += s;
  }
  for (let lag = lo; lag <= hi; lag++) if (score[lag] > best) { best = score[lag]; bestLag = lag; }
  if (!bestLag || best <= 0) return null;
  // refine the lag to a fraction of a step (parabola through the neighbours) so the grid does not drift over a long song
  let lagF = bestLag;
  if (bestLag > lo && bestLag < hi) {
    const a = score[bestLag - 1], b = score[bestLag], c = score[bestLag + 1];
    const d = a - 2 * b + c;
    if (d < 0) lagF = bestLag + (0.5 * (a - c)) / d;
  }
  // phase: the offset where the hits fall on the grid
  let bestOff = 0, bestSum = -1;
  for (let off = 0; off < bestLag; off++) {
    let s = 0;
    for (let t = off; t < n; t += lagF) s += env[Math.round(t)] ?? 0;
    if (s > bestSum) { bestSum = s; bestOff = off; }
  }
  // Snap each grid point to the strongest hit within ±3 steps, fit one straight line through the hits (tempo + phase),
  // and repeat on the fitted grid: the first grid drifts a little, the fitted one does not.
  let period = lagF, start = bestOff;
  for (let pass = 0; pass < 4; pass++) {
    const idx: number[] = [], pos: number[] = [];
    for (let k = 0; ; k++) {
      const t = start + k * period;
      if (t >= n) break;
      if (t < 0) continue;
      const c = Math.round(t);
      let m = c, mv = -1;
      for (let j = Math.max(0, c - 3); j <= Math.min(n - 1, c + 3); j++) if (env[j] > mv) { mv = env[j]; m = j; }
      if (mv > 0) { idx.push(k); pos.push(m); }
    }
    const N = idx.length;
    if (N < 4) break;
    const mk = idx.reduce((x, y) => x + y, 0) / N, mp = pos.reduce((x, y) => x + y, 0) / N;
    let num = 0, den = 0;
    for (let i = 0; i < N; i++) { num += (idx[i] - mk) * (pos[i] - mp); den += (idx[i] - mk) ** 2; }
    if (den <= 0) break;
    period = num / den;
    start = mp - period * mk;
  }
  const beats: number[] = [];
  for (let k = Math.ceil(-start / period); ; k++) {
    const t = start + k * period;
    if (t >= n) break;
    if (t >= 0) beats.push(Math.round(t * hopSec * 1000) / 1000);
  }
  lagF = period;
  const mean = total / (hi - lo + 1);
  return { bpm: Math.round((60 / (lagF * hopSec)) * 10) / 10, beats, confidence: mean > 0 ? best / mean : 0 };
}

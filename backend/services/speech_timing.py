"""Estimate caption times from the audio (no speech recognition).

1. Adaptive silence threshold: noise = max(-35 dB, mean_volume - 3 dB) (volumedetect), min silence 0.12 s.
2. Speech segments = the gaps between silences.
3. Caption weight = letter count (Latin + Tamil letters) + a small pause weight after . ? !
4. Captions are laid over the SPEECH time in proportion to their weights, skipping silences:
   back to back (no gaps, no overlaps), clamped to the duration. A boundary that falls on a
   silence moves to the start of the next speech segment (the caption stays up through the pause).
"""
from __future__ import annotations

import math
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from services.ffmpeg_service import FFMPEG, probe

PAUSE_WEIGHT = 4.0
MIN_SILENCE = 0.12
_LETTER = re.compile(r"[^\W\d_]", re.UNICODE)  # any letter (Latin, Tamil, ...)
_TAMIL_MARK = re.compile(r"[ஂஃா-்ௗ]")  # Tamil vowel signs / virama count too


def mean_volume(path: Path) -> float:
    err = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
                         capture_output=True, text=True, timeout=600).stderr
    m = re.search(r"mean_volume:\s*(-?[\d.]+) dB", err)
    return float(m.group(1)) if m else -30.0


def noise_floor(mean_db: float) -> float:
    return max(-35.0, mean_db - 3.0)


def silences(path: Path, noise_db: float, min_silence: float = MIN_SILENCE) -> list[tuple[float, float]]:
    duration = probe(path)["duration"]
    err = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path), "-af", f"silencedetect=noise={noise_db:.1f}dB:d={min_silence}",
                          "-f", "null", "-"], capture_output=True, text=True, timeout=600).stderr
    out: list[list[float]] = []
    for line in err.splitlines():
        if "silence_start:" in line:
            out.append([max(0.0, float(line.split("silence_start:")[1].split()[0])), duration])
        elif "silence_end:" in line and out:
            out[-1][1] = float(line.split("silence_end:")[1].split()[0])
    return [(s, e) for s, e in out]


def speech_segments(sil: list[tuple[float, float]], duration: float) -> list[tuple[float, float]]:
    segs, cur = [], 0.0
    for s, e in sorted(sil):
        if s - cur > 0.02:
            segs.append((cur, s))
        cur = max(cur, e)
    if duration - cur > 0.02:
        segs.append((cur, duration))
    return segs or [(0.0, duration)]


def voice_segments(path: Path) -> list[tuple[float, float]]:
    """Speech_Segments for ducking (Adaptive_Threshold); [] when the audio is (near) silent."""
    mean = mean_volume(path)
    if mean < -60:
        return []
    duration = probe(path)["duration"]
    return speech_segments(silences(path, noise_floor(mean)), duration)


def weight(text: str) -> float:
    w = len(_LETTER.findall(text)) + len(_TAMIL_MARK.findall(text))
    if text.rstrip().endswith((".", "?", "!")):
        w += PAUSE_WEIGHT
    return max(1.0, float(w))


def lay_out(texts: list[str], segs: list[tuple[float, float]], duration: float) -> list[tuple[float, float]]:
    """Back-to-back (start, end) per caption over the speech time."""
    if not texts:
        return []
    weights = [weight(t) for t in texts]
    total_w = sum(weights)
    speech = sum(e - s for s, e in segs)

    def at(pos: float) -> float:
        """Speech-time position -> timeline time (a boundary on a segment edge goes to the next segment)."""
        acc = 0.0
        for i, (s, e) in enumerate(segs):
            d = e - s
            if pos < acc + d - 1e-9 or i == len(segs) - 1:
                return min(e, s + max(0.0, pos - acc))
            acc += d
        return segs[-1][1]

    bounds = [segs[0][0]]
    cum = 0.0
    for w in weights[:-1]:
        cum += w
        bounds.append(at(speech * cum / total_w))
    end = min(duration, segs[-1][1])
    bounds.append(end)
    out = []
    for i in range(len(texts)):
        s, e = round(min(bounds[i], duration), 3), round(min(bounds[i + 1], duration), 3)
        out.append((s, max(e, round(s + 0.05, 3))))
    # no overlaps after rounding / minimum length
    for i in range(1, len(out)):
        if out[i][0] < out[i - 1][1]:
            out[i] = (out[i - 1][1], max(out[i][1], round(out[i - 1][1] + 0.05, 3)))
    return [(s, min(e, duration)) for s, e in out]


ALIGN_WINDOW = 1.5   # a pause counts for a pasted boundary when its midpoint is this close (s)
ALIGN_DIST_COST = 0.3  # pause score = length - 0.3 * distance
MIN_BLOCK = 0.3
# Speaking-rate sanity: blocks between two chosen pauses whose speech time is more than 2x off their letter share
# pay 2.0 per ln unit beyond that (a 7-word block is not squeezed into a 0.5 s gap between two pauses).
ALIGN_RATE_COST = 2.0
ALIGN_RATE_FREE = 2.0
_NO_PAUSE = -1.0  # score of "no pause": worse than any pause inside the window


def _clip(segs: list[tuple[float, float]], a: float, b: float) -> list[tuple[float, float]]:
    out = [(max(s, a), min(e, b)) for s, e in segs if min(e, b) - max(s, a) > 0.01]
    return out or [(a, max(b, a + 0.01))]


def _words(text: str, segs: list[tuple[float, float]], start: float, end: float) -> list[dict]:
    """Words spread over the speech inside [start, end] by letter weights (internal pauses skipped)."""
    toks = text.split()
    if not toks:
        return []
    times = lay_out(toks, _clip(segs, start, end), end)
    return [{"text": t, "start": round(min(s, end), 3), "end": round(min(max(e, s), end), 3)} for t, (s, e) in zip(toks, times)]


def align_times(blocks: list[dict], sil: list[tuple[float, float]], duration: float) -> list[dict]:
    """Pasted block times (rough anchors) -> times matched to the pauses in the audio.

    Each boundary between two blocks moves to the best pause whose midpoint is within ±1.5 s of the pasted boundary
    (score = pause length - 0.3 * distance; the block before ends at the pause start, the next starts at its end).
    The choice is made for all boundaries together (dynamic programming) and also pays a speaking-rate cost when the
    blocks between two chosen pauses get far more or less speech time than their letters need (see ALIGN_RATE_*).
    Boundaries with no pause nearby are placed by letter weights over the speech between the fixed neighbours.
    First block starts at the first speech, last ends at the last speech. Blocks stay ordered, each >= 0.3 s.
    Returns [{start, end, words}] in start order of the input blocks.
    """
    blocks = sorted(blocks, key=lambda b: float(b["start"]))
    n = len(blocks)
    if not n:
        return []
    segs = speech_segments(sil, duration)
    s0, s1 = segs[0][0], min(duration, segs[-1][1])
    if s1 - s0 < MIN_BLOCK * n:  # too little speech: use the whole video
        s0, s1 = 0.0, duration
    pauses = [(a, b) for a, b in sorted(sil) if a > s0 + 1e-3 and b < s1 - 1e-3]

    cands: list[list[tuple[int, float]]] = []
    for k in range(n - 1):
        lo, hi = sorted((float(blocks[k]["end"]), float(blocks[k + 1]["start"])))
        row = []
        for j, (a, b) in enumerate(pauses):
            mid = (a + b) / 2
            dist = 0.0 if lo <= mid <= hi else min(abs(mid - lo), abs(mid - hi))
            if dist <= ALIGN_WINDOW:
                row.append((j, (b - a) - ALIGN_DIST_COST * dist))
        cands.append(row)

    sys.setrecursionlimit(max(sys.getrecursionlimit(), 4 * n + 100))

    # Speaking-rate check: blocks lk..k between two chosen pauses should get about their letter share of the speech.
    cw = [0.0]
    for b in blocks:
        cw.append(cw[-1] + weight(b["text"]))
    total_speech = sum(e - s for s, e in _clip(segs, s0, s1))

    def rate_cost(lk: int, k: int, a: float, b: float) -> float:
        expected = total_speech * (cw[k + 1] - cw[lk]) / cw[-1]
        actual = sum(e - s for s, e in _clip(segs, a, b)) if b > a else 0.0
        off = abs(math.log(max(actual, 0.05) / max(expected, 0.05)))
        return ALIGN_RATE_COST * max(0.0, off - math.log(ALIGN_RATE_FREE))

    @lru_cache(maxsize=None)
    def best(k: int, lj: int, lk: int) -> tuple[float, tuple[int, ...]]:
        """Best choices for boundaries k..n-2; lj = last pause used (-1 none), lk = block starting at its end."""
        lt = pauses[lj][1] if lj >= 0 else s0
        if k >= n - 1:
            return -rate_cost(lk, n - 1, lt, s1), ()
        sc, ch = best(k + 1, lj, lk)
        out = (sc + _NO_PAUSE, (-1,) + ch)
        for j, score in cands[k]:
            a, b = pauses[j]
            if j <= lj or a - lt < MIN_BLOCK * (k + 1 - lk) or s1 - b < MIN_BLOCK * (n - 1 - k):
                continue
            sc, ch = best(k + 1, j, k + 1)
            sc += score - rate_cost(lk, k, lt, a)
            if sc > out[0]:
                out = (sc, (j,) + ch)
        return out

    choice = best(0, -1, 0)[1]
    start = [0.0] * n
    end = [0.0] * n
    start[0], end[-1] = s0, s1
    fixed = [0]  # blocks whose start is fixed
    for k, j in enumerate(choice):
        if j >= 0:
            end[k], start[k + 1] = pauses[j]
            fixed.append(k + 1)
    fixed.append(n)
    # Runs of blocks with no pause between them: letter weights over the speech between the fixed neighbours.
    for i0, i1 in zip(fixed, fixed[1:]):
        if i1 - i0 > 1:
            times = lay_out([b["text"] for b in blocks[i0:i1]], _clip(segs, start[i0], end[i1 - 1]), end[i1 - 1])
            for m in range(1, i1 - i0):
                end[i0 + m - 1] = start[i0 + m] = times[m][0]
    # Ordered, no overlaps, each >= 0.3 s, inside the video.
    for i in range(n):
        if i:
            start[i] = max(start[i], end[i - 1])
        end[i] = max(end[i], start[i] + MIN_BLOCK)
    for i in range(n - 1, -1, -1):
        lim = start[i + 1] if i + 1 < n else duration
        end[i] = min(end[i], lim)
        start[i] = max(0.0, min(start[i], end[i] - MIN_BLOCK))
    return [{"start": round(start[i], 3), "end": round(end[i], 3), "words": _words(blocks[i]["text"], segs, start[i], end[i])}
            for i in range(n)]


def align(path: Path, blocks: list[dict]) -> dict:
    duration = probe(path)["duration"]
    noise = noise_floor(mean_volume(path))
    times = align_times(blocks, silences(path, noise), duration)
    return {"times": times, "noiseDb": round(noise, 1), "duration": round(duration, 3)}


def estimate(path: Path, texts: list[str]) -> dict:
    duration = probe(path)["duration"]
    noise = noise_floor(mean_volume(path))
    segs = speech_segments(silences(path, noise), duration)
    times = lay_out(texts, segs, duration)
    return {"times": [{"start": s, "end": e} for s, e in times], "segments": [{"start": round(s, 3), "end": round(e, 3)} for s, e in segs],
            "noiseDb": round(noise, 1), "duration": round(duration, 3)}

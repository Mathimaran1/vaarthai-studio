"""Caption timing: map converted words onto Whisper timings, chunk words into
captions, and sync plain text lines to speech."""
from __future__ import annotations

import difflib
import re
import uuid
from typing import Optional

from models import CaptionStyle, GenerateOptions

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def new_id() -> str:
    return "c" + uuid.uuid4().hex[:10]


def default_y(ratio: str) -> float:
    return 0.62 if ratio == "9:16" else 0.78


def _r(x: float) -> float:
    return round(float(x), 3)


def distribute(tokens: list[str], start: float, end: float) -> list[dict]:
    """Spread tokens across [start, end] weighted by character length."""
    if not tokens:
        return []
    weights = [max(1, len(t)) for t in tokens]
    total = sum(weights)
    span = max(0.0, end - start)
    out, cursor = [], start
    for t, w in zip(tokens, weights):
        d = span * w / total
        out.append({"text": t, "start": _r(cursor), "end": _r(cursor + d)})
        cursor += d
    return out


def map_words(orig_words: list[dict], new_text: str, seg_start: float, seg_end: float) -> list[dict]:
    """Put converted text's words onto the original Whisper word timings.

    Same word count -> 1:1. Otherwise distribute by character length within
    the segment's speech span.
    """
    tokens = new_text.split()
    if orig_words and len(tokens) == len(orig_words):
        return [{"text": t, "start": _r(w["start"]), "end": _r(w["end"])} for t, w in zip(tokens, orig_words)]
    start = orig_words[0]["start"] if orig_words else seg_start
    end = orig_words[-1]["end"] if orig_words else seg_end
    return distribute(tokens, start, end)


def wrap_lines(tokens: list[str], chars_per_line: int) -> list[str]:
    """Greedy wrap at word boundaries; a single long word gets its own line."""
    lines: list[str] = []
    cur = ""
    for t in tokens:
        if not cur:
            cur = t
        elif len(cur) + 1 + len(t) <= chars_per_line:
            cur += " " + t
        else:
            lines.append(cur)
            cur = t
    if cur:
        lines.append(cur)
    return lines


# ---------------------------------------------------------------------------
# Chunking words into captions
# ---------------------------------------------------------------------------

_SENT_END = re.compile(r"[.?!।]$")


def chunk_captions(
    segments_words: list[list[dict]],
    options: GenerateOptions,
    style: Optional[CaptionStyle] = None,
) -> list[dict]:
    """segments_words: one list of timed words per segment -> Caption dicts."""
    style = style or options.style or CaptionStyle()
    style = style.model_copy(update={"wordHighlight": options.wordHighlight})
    max_lines, cpl = options.maxLines, options.charsPerLine
    groups: list[list[dict]] = []

    for words in segments_words:
        cur: list[dict] = []
        for w in words:
            if cur:
                gap = w["start"] - cur[-1]["end"]
                trial = [x["text"] for x in cur] + [w["text"]]
                too_long = len(wrap_lines(trial, cpl)) > max_lines
                if options.wordsPerCaption == "one":
                    brk = True
                elif options.wordsPerCaption == "short":
                    brk = too_long or len(cur) >= 5 or gap > 0.6 or (len(cur) >= 3 and _SENT_END.search(cur[-1]["text"]) is not None)
                else:  # sentence
                    brk = too_long or gap > 1.2 or _SENT_END.search(cur[-1]["text"]) is not None
                if brk:
                    groups.append(cur)
                    cur = []
            cur.append(w)
        if cur:
            groups.append(cur)

    # Merge tiny trailing groups (1 word) of "short" mode into previous when they fit.
    if options.wordsPerCaption == "short":
        merged: list[list[dict]] = []
        for g in groups:
            if merged and len(g) == 1 and g[0]["start"] - merged[-1][-1]["end"] < 0.3:
                trial = [x["text"] for x in merged[-1]] + [g[0]["text"]]
                if len(wrap_lines(trial, cpl)) <= max_lines and len(merged[-1]) < 6:
                    merged[-1] = merged[-1] + g
                    continue
            merged.append(g)
        groups = merged

    captions = []
    for i, g in enumerate(groups):
        tokens = [w["text"] for w in g]
        lines = wrap_lines(tokens, cpl)
        start, end = g[0]["start"], g[-1]["end"]
        nxt = groups[i + 1][0]["start"] if i + 1 < len(groups) else None
        # Hold captions a little longer so they don't flash; close small gaps.
        if nxt is not None and nxt - end < 0.5:
            end = nxt
        else:
            end = end + 0.25 if nxt is None else min(nxt, end + 0.25)
        if end - start < 0.4:
            end = start + 0.4 if nxt is None else max(end, min(nxt, start + 0.4))
        captions.append({
            "id": new_id(),
            "text": "\n".join(lines),
            "start": _r(start),
            "end": _r(end),
            "x": 0.5,
            "y": default_y(options.ratio),
            "maxWidth": 0.8,
            "words": [{"text": w["text"], "start": _r(w["start"]), "end": _r(w["end"]),
                       **({"emphasis": True} if w.get("emphasis") else {})} for w in g],
            "script": "tamil" if options.language == "tamil" else "tanglish",
            "style": style.model_dump(),
        })
    return captions


# ---------------------------------------------------------------------------
# Sync plain text to speech
# ---------------------------------------------------------------------------

def _speech_to_real(regions: list[tuple[float, float]], t: float) -> float:
    """Map a position on the concatenated 'speech-only' timeline to real time."""
    acc = 0.0
    for s, e in regions:
        d = e - s
        if t <= acc + d:
            return s + (t - acc)
        acc += d
    return regions[-1][1] if regions else t


def _norm(tok: str) -> str:
    return re.sub(r"[^\w]", "", tok.lower())


def sync_lines(
    lines: list[str],
    regions: list[tuple[float, float]],
    duration: float,
    transcript_words: Optional[list[dict]] = None,
) -> list[tuple[float, float, list[dict]]]:
    """Return (start, end, words) per caption text in `lines`.

    With a transcript: align pasted words to transcribed words using difflib;
    matched words get exact times, the rest are interpolated by char length.
    Without: spread lines over the speech regions weighted by char length.
    """
    if not lines:
        return []
    regions = [r for r in regions if r[1] - r[0] > 0.05] or [(0.0, max(duration, 0.1 * len(lines)))]
    line_tokens = [l.split() for l in lines]
    flat = [t for toks in line_tokens for t in toks]

    times: list[Optional[tuple[float, float]]] = [None] * len(flat)
    if transcript_words:
        a = [_norm(t) for t in flat]
        b = [_norm(w["text"]) for w in transcript_words]
        sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
        for blk in sm.get_matching_blocks():
            for k in range(blk.size):
                w = transcript_words[blk.b + k]
                times[blk.a + k] = (w["start"], w["end"])

    if any(times):
        _interpolate(times, flat, regions, duration)
    else:
        total_speech = sum(e - s for s, e in regions)
        weights = [max(1, len(t)) for t in flat]
        total_w = sum(weights)
        cum = 0.0
        for i, w in enumerate(weights):
            s = _speech_to_real(regions, total_speech * cum / total_w)
            cum += w
            e = _speech_to_real(regions, total_speech * cum / total_w)
            times[i] = (s, e)

    out = []
    idx = 0
    for toks in line_tokens:
        if not toks:
            continue
        ws = [{"text": t, "start": _r(times[idx + k][0]), "end": _r(times[idx + k][1])} for k, t in enumerate(toks)]
        idx += len(toks)
        out.append((ws[0]["start"], max(ws[-1]["end"], ws[0]["start"] + 0.3), ws))
    # No overlaps: each caption ends no later than the next one starts.
    fixed = []
    for i, (s, e, ws) in enumerate(out):
        if i + 1 < len(out):
            e = min(e, out[i + 1][0]) if out[i + 1][0] > s else e
        fixed.append((s, max(e, s + 0.2), ws))
    return fixed


def _interpolate(times: list, flat: list[str], regions, duration: float) -> None:
    """Fill None entries between anchored times, weighted by char length."""
    n = len(times)
    i = 0
    speech_start = regions[0][0]
    speech_end = regions[-1][1] if regions else duration
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        chars = sum(max(1, len(flat[k])) for k in range(i, j))
        left = times[i - 1][1] if i > 0 else None
        right = times[j][0] if j < n else None
        if left is None:
            left = max(speech_start, (right or speech_end) - chars * 0.07)
        if right is None:
            right = min(max(speech_end, left + 0.3), left + chars * 0.07 + 0.3)
        if right < left:
            right = left
        cursor = left
        for k in range(i, j):
            d = (right - left) * max(1, len(flat[k])) / chars
            times[k] = (cursor, cursor + d)
            cursor += d
        i = j

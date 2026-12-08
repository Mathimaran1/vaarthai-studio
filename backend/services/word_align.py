"""Pure alignment of the user's caption words to timed words heard by a speech service (Time with Google).

The user's text and line breaks are never changed: every whitespace token of each caption gets a time.
Tokens are compared after normalising both sides (lowercase, no punctuation, Tamil script -> rough Latin, similar
sounds folded, repeated letters collapsed) with an edit-distance ratio, and matched by a banded dynamic-programming
alignment (keeps order, allows missing and extra words). Unmatched words are spread between matched neighbours by
letter count. Below 40 % matched words, Google's word times are used as speech anchors by word-count proportion.
"""
from __future__ import annotations

import re
from typing import Optional

MATCH_SIM = 0.55
LOW_MATCH = 0.40
MIN_DUR = 0.3
JOIN_GAP = 0.15
SEC_PER_LETTER = 0.07
MIN_WORD = 0.08

# ---- Tamil script -> rough Latin --------------------------------------------------

_VOWELS = {"அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ii", "உ": "u", "ஊ": "uu", "எ": "e", "ஏ": "ee", "ஐ": "ai",
           "ஒ": "o", "ஓ": "oo", "ஔ": "au", "ஃ": "h"}
_CONS = {"க": "k", "ங": "ng", "ச": "s", "ஞ": "nj", "ட": "t", "ண": "n", "த": "th", "ந": "n", "ப": "p", "ம": "m",
         "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n", "ஜ": "j", "ஷ": "sh",
         "ஸ": "s", "ஹ": "h"}
_SIGNS = {"ா": "aa", "ி": "i", "ீ": "ii", "ு": "u", "ூ": "uu", "ெ": "e", "ே": "ee", "ை": "ai", "ொ": "o",
          "ோ": "oo", "ௌ": "au", "்": ""}
_DIGITS = {chr(0x0BE6 + i): str(i) for i in range(10)}


def transliterate(s: str) -> str:
    out, i = [], 0
    while i < len(s):
        ch = s[i]
        if ch in _CONS:
            nxt = s[i + 1] if i + 1 < len(s) else ""
            if nxt in _SIGNS:
                out.append(_CONS[ch] + _SIGNS[nxt])
                i += 2
                continue
            out.append(_CONS[ch] + "a")
        elif ch in _VOWELS:
            out.append(_VOWELS[ch])
        elif ch in _DIGITS:
            out.append(_DIGITS[ch])
        elif ch in _SIGNS:
            out.append(_SIGNS[ch])
        else:
            out.append(ch)
        i += 1
    return "".join(out)


_DIGRAPHS = [("zh", "l"), ("th", "t"), ("dh", "t"), ("ch", "s"), ("sh", "s"), ("ph", "p"), ("bh", "p"),
             ("kh", "k"), ("gh", "k"), ("ng", "nk")]
_SINGLE = str.maketrans({"g": "k", "b": "p", "d": "t", "c": "k", "q": "k", "w": "v", "f": "p", "z": "s", "j": "s",
                         "x": "k"})


def normalise(token: str) -> str:
    """'Neengaa,' / 'நீங்க' -> comparable Latin key."""
    s = transliterate(token.lower())
    s = re.sub(r"[^a-z0-9]", "", s)
    for a, b in _DIGRAPHS:
        s = s.replace(a, b)
    s = s.translate(_SINGLE)
    return re.sub(r"(.)\1+", r"\1", s)


def similarity(a: str, b: str) -> float:
    """1 - edit distance / longer length (0..1)."""
    if a == b:
        return 1.0 if a else 0.0
    la, lb = len(a), len(b)
    if not la or not lb or abs(la - lb) > max(la, lb) / 2:
        return 0.0
    prev = list(range(lb + 1))
    for i in range(1, la + 1):
        cur = [i] + [0] * lb
        for j in range(1, lb + 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
        prev = cur
    return 1 - prev[lb] / max(la, lb)


def align_tokens(user: list[str], heard: list[str]) -> list[Optional[int]]:
    """For each user token, the index of the matched heard token (or None). Order is kept."""
    n, m = len(user), len(heard)
    if not n or not m:
        return [None] * n
    un = [normalise(t) for t in user]
    hn = [normalise(t) for t in heard]
    cache: dict[tuple[str, str], float] = {}

    def sim(i: int, j: int) -> float:
        k = (un[i], hn[j])
        if k not in cache:
            cache[k] = similarity(*k)
        return cache[k]

    band = max(40, abs(n - m) + 20, int(0.2 * max(n, m)))
    NEG = -1e9
    prev = [0.0] * (m + 1)
    back = [bytearray(m + 1)]  # 1 = skip user, 2 = skip heard, 3 = match
    for i in range(1, n + 1):
        centre = i * m / n
        lo, hi = max(0, int(centre - band)), min(m, int(centre + band) + 1)
        cur = [NEG] * (m + 1)
        bp = bytearray(m + 1)
        for j in range(lo, hi + 1):
            best, how = prev[j], 1
            if j > 0:
                if cur[j - 1] > best:
                    best, how = cur[j - 1], 2
                s = sim(i - 1, j - 1)
                if s >= MATCH_SIM and prev[j - 1] > NEG / 2 and prev[j - 1] + s > best:
                    best, how = prev[j - 1] + s, 3
            cur[j], bp[j] = best, how
        prev = cur
        back.append(bp)
    out: list[Optional[int]] = [None] * n
    i, j = n, m
    while i > 0 and j > 0:
        how = back[i][j]
        if how == 3:
            out[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif how == 2:
            j -= 1
        else:
            i -= 1
    return out


# ---- word times -------------------------------------------------------------------

def _weight(t: str) -> int:
    return max(1, len(normalise(t)) or len(t))


def _spread(tokens: list[str], a: float, b: float) -> list[tuple[float, float]]:
    w = [_weight(t) for t in tokens]
    total = sum(w)
    out, t = [], a
    for x in w:
        d = (b - a) * x / total
        out.append((t, t + d))
        t += d
    return out


def word_times(user: list[str], heard: list[dict], duration: float,
               matched_out: Optional[list[bool]] = None) -> tuple[list[tuple[float, float]], float]:
    """(start, end) per user token and the match rate (0..1). matched_out (optional) gets, per token, whether its
    time comes from the speech (matched word, or every word when the match rate is low)."""
    n = len(user)
    idx = align_tokens(user, [w["text"] for w in heard])
    matched = sum(1 for x in idx if x is not None)
    rate = matched / n if n else 0.0
    if matched_out is not None:
        # low match: every word follows the speech anchors, so all count as timed from speech
        matched_out[:] = [x is not None or rate < LOW_MATCH for x in idx]
    if rate < LOW_MATCH:
        return _proportional(n, heard, duration), rate
    times: list[Optional[tuple[float, float]]] = [None if x is None else (heard[x]["start"], heard[x]["end"]) for x in idx]
    i = 0
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        run = user[i:j]
        est = sum(_weight(t) for t in run) * SEC_PER_LETTER
        a = times[i - 1][1] if i > 0 else None
        b = times[j][0] if j < n else None
        if a is None:
            a = max(0.0, b - est)
        if b is None:
            b = min(duration, a + est) if duration else a + est
        b = max(a, b)
        for k, t in enumerate(_spread(run, a, b)):
            times[i + k] = t
        i = j
    return [t for t in times if t is not None], rate


def _proportional(n: int, heard: list[dict], duration: float) -> list[tuple[float, float]]:
    """Low match: user word k takes the time of Google word k*M/N (speech anchors by word count)."""
    m = len(heard)
    if not m:
        return [(duration * k / n, duration * (k + 1) / n) for k in range(n)]

    def at(x: float) -> float:
        if x >= m:
            return heard[-1]["end"]
        i = int(x)
        t0 = heard[i]["start"]
        t1 = heard[i + 1]["start"] if i + 1 < m else heard[i]["end"]
        return t0 + (t1 - t0) * (x - i)

    return [(at(k * m / n), at((k + 1) * m / n)) for k in range(n)]


def time_captions(captions: list[dict], heard: list[dict], duration: float) -> dict:
    """captions [{id, text}] (in order) + heard words -> {captions:[{id,start,end,words}], matchRate, warnings}."""
    warnings: list[str] = []
    toks = [c["text"].split() for c in captions]
    flat = [t for ts in toks for t in ts]
    flags: list[bool] = []
    times, rate = word_times(flat, heard, duration, flags) if flat else ([], 0.0)
    if flat and rate < LOW_MATCH:
        warnings.append(f"Only {round(rate * 100)} % of your words matched what Google heard, so times follow the "
                        "speech by word count. Check them while playing.")
    out, matched, k = [], [], 0
    for c, ts in zip(captions, toks):
        ws = [{"text": t, "start": times[k + i][0], "end": times[k + i][1]} for i, t in enumerate(ts)]
        matched.append(flags[k:k + len(ts)])
        k += len(ts)
        out.append({"id": c["id"], "start": ws[0]["start"] if ws else None, "end": ws[-1]["end"] if ws else None,
                    "words": ws})
    _fix_spans(out, duration)
    for c, m in zip(out, matched):
        _settle_words(c["words"], m, c["start"], c["end"])
    return {"captions": out, "matchRate": round(rate, 3), "warnings": warnings}


def _settle_words(ws: list[dict], matched: list[bool], s: float, e: float) -> None:
    """Words inside their caption [s, e]: unmatched words at the start / end are spread inside the caption by
    letter weight (never zero length, never at the caption end); every word >= MIN_WORD when the caption allows."""
    n = len(ws)
    if not n:
        return
    if len(matched) != n or not any(matched):
        matched = [False] * n
    for w in ws:
        w["start"] = min(max(w["start"], s), e)
        w["end"] = min(max(w["end"], w["start"]), e)
    if not any(matched):
        _put(ws, 0, n, s, e)
    else:
        first = matched.index(True)
        last = n - 1 - matched[::-1].index(True)
        if last < n - 1:  # trailing unmatched run
            run = ws[last + 1:]
            need = sum(_weight(w["text"]) for w in run) * SEC_PER_LETTER
            a = ws[last]["end"]
            if e - a >= MIN_WORD * len(run):
                _put(ws, last + 1, n, a, min(e, a + max(need, MIN_WORD * len(run))))
            else:  # no room after the last heard word: share its time with the run
                _put(ws, last, n, ws[last]["start"], e)
        if first > 0:  # leading unmatched run
            run = ws[:first]
            need = sum(_weight(w["text"]) for w in run) * SEC_PER_LETTER
            b = ws[first]["start"]
            if b - s >= MIN_WORD * len(run):
                _put(ws, 0, first, max(s, b - max(need, MIN_WORD * len(run))), b)
            else:
                _put(ws, 0, first + 1, s, ws[first]["end"])
    if e - s >= MIN_WORD * n:  # minimum length per word, kept in order and inside the caption
        prev = s
        for w in ws:
            w["start"] = max(w["start"], prev)
            w["end"] = max(w["end"], w["start"] + MIN_WORD)
            prev = w["end"]
        nxt = e
        for w in reversed(ws):
            w["end"] = min(w["end"], nxt)
            w["start"] = min(w["start"], w["end"] - MIN_WORD)
            nxt = w["start"]
    elif e > s:
        _put(ws, 0, n, s, e)
    for w in ws:
        w["start"], w["end"] = round(w["start"], 3), round(w["end"], 3)


def _put(ws: list[dict], i: int, j: int, a: float, b: float) -> None:
    """Spread words i..j-1 over [a, b] by letter weight."""
    for w, (x, y) in zip(ws[i:j], _spread([w["text"] for w in ws[i:j]], a, b)):
        w["start"], w["end"] = x, y


def _fix_spans(caps: list[dict], duration: float) -> None:
    """Ordered, no overlaps, inside [0, duration], each >= MIN_DUR, small gaps closed; words kept inside."""
    dur = duration if duration and duration > 0 else float("inf")
    prev_end = 0.0
    for c in caps:  # empty captions sit right after the previous one
        if c["start"] is None:
            c["start"] = c["end"] = prev_end
        prev_end = c["end"]
    for i, c in enumerate(caps):
        nxt = caps[i + 1] if i + 1 < len(caps) else None
        if nxt and 0 < nxt["start"] - c["end"] < JOIN_GAP:
            c["end"] = nxt["start"]
    prev_end = 0.0
    for c in caps:  # forward: after the previous caption, long enough
        c["start"] = max(c["start"], prev_end, 0.0)
        c["end"] = max(c["end"], c["start"] + MIN_DUR)
        prev_end = c["end"]
    next_start = dur
    for c in reversed(caps):  # backward: inside the video, before the next caption
        c["end"] = min(c["end"], next_start)
        c["start"] = max(0.0, min(c["start"], c["end"] - MIN_DUR))
        next_start = c["start"]
    for c in caps:
        c["start"], c["end"] = round(c["start"], 3), round(c["end"], 3)
        for w in c["words"]:
            w["start"] = round(min(max(w["start"], c["start"]), c["end"]), 3)
            w["end"] = round(min(max(w["end"], w["start"]), c["end"]), 3)

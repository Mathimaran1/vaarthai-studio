"""Clean a Whisper transcript: drop words in scripts we never expect (Cyrillic, Hangul, Arabic, CJK ...)
and loops where the same word repeats 4+ times in a row (a typical hallucination)."""
import re

# Allowed: Basic Latin .. Latin Extended-B, Tamil, general punctuation, and emoji/symbol blocks.
_ALLOWED = re.compile(
    r"[\u0000-ɏ஀-௿ -⁯₠-⃏←-⇿☀-➿⬀-⯿️\U0001F000-\U0001FAFF]"
)
REPEAT_LIMIT = 4


def word_ok(word: str) -> bool:
    """True when every character of the word is Latin, Tamil, a digit, punctuation or an emoji."""
    return all(_ALLOWED.fullmatch(ch) for ch in word)


def _norm(w: str) -> str:
    return re.sub(r"[^\w]", "", w.lower())


def _repeat_runs(texts: list[str]) -> set[int]:
    """Indexes belonging to a run of REPEAT_LIMIT or more identical words."""
    bad: set[int] = set()
    i = 0
    while i < len(texts):
        j = i
        while j + 1 < len(texts) and _norm(texts[j + 1]) == _norm(texts[i]) and _norm(texts[i]):
            j += 1
        if j - i + 1 >= REPEAT_LIMIT:
            bad.update(range(i, j + 1))
        i = j + 1
    return bad


def clean_segments(segments: list[dict]) -> tuple[list[dict], int]:
    """Return (cleaned segments, number of words removed). Segments left with no words are dropped."""
    out, removed = [], 0
    flat = [w["text"] for s in segments for w in s["words"]] or [t for s in segments for t in s["text"].split()]
    looped = _repeat_runs(flat)
    k = 0
    for s in segments:
        words = s["words"]
        if words:
            keep = []
            for w in words:
                if word_ok(w["text"]) and k not in looped:
                    keep.append(w)
                else:
                    removed += 1
                k += 1
            if not keep:
                continue
            out.append({**s, "words": keep, "text": " ".join(w["text"] for w in keep)})
        else:
            toks = s["text"].split()
            keep_t = []
            for t in toks:
                if word_ok(t) and k not in looped:
                    keep_t.append(t)
                else:
                    removed += 1
                k += 1
            if keep_t:
                out.append({**s, "text": " ".join(keep_t)})
    return out, removed

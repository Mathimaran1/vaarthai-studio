"""Tanglish conversion with a local LLM (Ollama), plus an offline fallback.

The LLM gets segments in batches of ~20 with `format: "json"` and must return
the same ids. Timings never pass through the LLM, so they can't be changed.
When Ollama is not running we fall back to a rule-based Tamil-script ->
Tanglish transliterator so the app still works (English words spoken in
Tamil script won't be respelled correctly in that mode).
"""
from __future__ import annotations

import json
import re
from typing import Callable, Optional

import httpx

from config import OLLAMA_MODEL, OLLAMA_TIMEOUT, OLLAMA_URL
from jobs import FriendlyError, Job
from models import SpellingStyle, WordListEntry

BATCH_SIZE = 20
TAMIL_RE = re.compile(r"[஀-௿]")

# ---------------------------------------------------------------------------
# Ollama client
# ---------------------------------------------------------------------------

def ollama_status() -> dict:
    """{running, model, modelReady}."""
    try:
        r = httpx.get(f"{OLLAMA_URL}/api/tags", timeout=2.0)
        r.raise_for_status()
        names = [m.get("name", "") for m in r.json().get("models", [])]
        ready = any(n == OLLAMA_MODEL or n.split(":")[0] == OLLAMA_MODEL.split(":")[0] and OLLAMA_MODEL in n
                    for n in names) or OLLAMA_MODEL in names
        return {"running": True, "model": OLLAMA_MODEL, "modelReady": ready}
    except Exception:  # noqa: BLE001
        return {"running": False, "model": OLLAMA_MODEL, "modelReady": False}


def _chat_json(system: str, user: str) -> dict:
    body = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.2},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }
    try:
        r = httpx.post(f"{OLLAMA_URL}/api/chat", json=body, timeout=OLLAMA_TIMEOUT)
    except httpx.HTTPError as e:
        raise FriendlyError("ollama_down", "The AI caption writer (Ollama) is not running. "
                            "Open a terminal, run \"ollama serve\", then try again.") from e
    if r.status_code == 404:
        raise FriendlyError("ollama_model", f"The model {OLLAMA_MODEL} is not downloaded. "
                            f"Run \"ollama pull {OLLAMA_MODEL}\" and try again.")
    r.raise_for_status()
    content = r.json().get("message", {}).get("content", "{}")
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        # Some models wrap JSON in prose; grab the outermost object.
        m = re.search(r"\{.*\}", content, re.S)
        return json.loads(m.group(0)) if m else {}


# ---------------------------------------------------------------------------
# Prompts
# ---------------------------------------------------------------------------

def style_rules(style: SpellingStyle) -> list[str]:
    return [
        'Write ழ as "zh" (Tamizh, mazhai, vazhi).' if style.zh == "zh" else 'Write ழ as "l" (Tamil, malai, vali).',
        'Double long vowels (paadal, veedu, poovu, naan).' if style.longVowel == "double"
        else 'Write long vowels single (padal, vidu, povu, nan).',
        'Write ச at the start of a word as "ch" (cheyyalam, chollu).' if style.cha == "ch"
        else 'Write ச at the start of a word as "s" (seyyalam, sollu).',
        'Use the short spoken verb ending "panren" (panren, solren, varen).' if style.verb == "panren"
        else 'Use the longer verb ending "pannuren" (pannuren, solluren, varuren).',
    ]


def _word_list_rules(words: list[WordListEntry]) -> str:
    if not words:
        return "(none)"
    return "; ".join(f'"{w.hears}" -> "{w.write}"' for w in words if w.hears.strip())


TANGLISH_SYSTEM = """You turn Tamil speech transcripts into casual Tanglish: Tamil written in English letters, the way Tamil creators type on Instagram and YouTube.
Rules:
1. Transliterate Tamil words phonetically into casual, easy-to-read Tanglish. Never translate Tamil into English.
2. English words must use correct English spelling, even when the transcript wrote them in Tamil script (சேல்ஸ் = sales, கஸ்டமர் = customer, வீடியோ = video). Join Tamil suffixes on English words with a hyphen: sales-la, video-va, customer-ku.
3. Spelling style:
{rules}
4. Always use these spellings from the user's word list (left = what is heard, right = what to write): {words}
5. Keep every item's "id" exactly. Return exactly one output item per input item, in the same order. Never merge, split, drop or add items. Do not add words that were not spoken.
Reply only with JSON: {{"items":[{{"id":"...","text":"..."}}]}}"""

TANGLISH_EXAMPLE_IN = '{"items":[{"id":"x1","text":"நான் கன்டென்ட் சேல்ஸ்ல வொர்க் பண்றேன்"},{"id":"x2","text":"இந்த வீடியோல ஒரு டிப் சொல்றேன்"}]}'
TANGLISH_EXAMPLE_OUT = '{"items":[{"id":"x1","text":"Naan content sales-la work panren"},{"id":"x2","text":"Indha video-la oru tip solren"}]}'


def _llm_tanglish_batch(items: list[dict], style: SpellingStyle, words: list[WordListEntry]) -> dict[str, str]:
    system = TANGLISH_SYSTEM.format(rules="\n".join(f"   - {r}" for r in style_rules(style)),
                                    words=_word_list_rules(words))
    user = (f"Example input: {TANGLISH_EXAMPLE_IN}\nExample output: {TANGLISH_EXAMPLE_OUT}\n\n"
            f"Now convert this input:\n{json.dumps({'items': items}, ensure_ascii=False)}")
    data = _chat_json(system, user)
    out: dict[str, str] = {}
    for it in data.get("items", []) if isinstance(data, dict) else []:
        if isinstance(it, dict) and "id" in it and isinstance(it.get("text"), str):
            out[str(it["id"])] = it["text"].strip()
    return out


def to_tanglish(
    items: list[dict],
    style: SpellingStyle,
    words: list[WordListEntry],
    job: Optional[Job] = None,
    on_progress: Optional[Callable[[float], None]] = None,
    warnings: Optional[list[str]] = None,
) -> dict[str, str]:
    """items: [{id, text}] -> {id: tanglish_text}. Falls back to rule-based."""
    result: dict[str, str] = {}
    use_llm = ollama_status()["running"]
    if not use_llm and warnings is not None:
        warnings.append("Ollama is not running, so captions used basic offline spelling. "
                        "Run \"ollama serve\" and generate again for better Tanglish.")
    for b in range(0, len(items), BATCH_SIZE):
        if job:
            job.check_cancelled()
        batch = items[b: b + BATCH_SIZE]
        got: dict[str, str] = {}
        if use_llm:
            try:
                got = _llm_tanglish_batch(batch, style, words)
            except FriendlyError as e:
                if e.code == "ollama_model" and warnings is not None and e.message not in warnings:
                    warnings.append(e.message)
                use_llm = False
            except Exception:  # noqa: BLE001 - one bad batch shouldn't kill the job
                got = {}
        for it in batch:
            text = got.get(it["id"]) or transliterate(it["text"], style)
            result[it["id"]] = postprocess(text, style, words)
        if on_progress:
            on_progress(min(1.0, (b + len(batch)) / max(1, len(items))))
    return result


TAMIL_SYSTEM = """Convert each item from Tanglish (Tamil written in English letters, mixed with English words) into Tamil script.
Write Tamil words in proper Tamil spelling. Write English words in Tamil script the way Tamil speakers usually write them (sales -> சேல்ஸ்).
Keep every "id" exactly, one output per input, same order. Reply only with JSON: {"items":[{"id":"...","text":"..."}]}"""


def convert(texts: list[str], to: str, style: SpellingStyle, words: list[WordListEntry]) -> list[str]:
    """Convert caption texts between Tanglish and Tamil script (keeps line breaks)."""
    if to == "tanglish":
        items = [{"id": str(i), "text": t} for i, t in enumerate(texts)]
        res = to_tanglish(items, style, words)
        return [res[str(i)] for i in range(len(texts))]
    if not ollama_status()["running"]:
        raise FriendlyError("ollama_down", "Converting to Tamil script needs the AI writer. "
                            "Open a terminal, run \"ollama serve\", then try again.")
    out: list[str] = []
    for b in range(0, len(texts), BATCH_SIZE):
        batch = [{"id": str(i), "text": t} for i, t in enumerate(texts[b: b + BATCH_SIZE], start=b)]
        data = _chat_json(TAMIL_SYSTEM, json.dumps({"items": batch}, ensure_ascii=False))
        got = {str(it.get("id")): it.get("text", "") for it in data.get("items", []) if isinstance(it, dict)}
        out += [got.get(it["id"]) or it["text"] for it in batch]
    return out


def pick_keywords(items: list[dict]) -> dict[str, str]:
    """One key word per caption for auto-highlight. {} if Ollama is down."""
    if not items or not ollama_status()["running"]:
        return {}
    system = ('For each caption pick the single most important word to highlight (a key noun, number or strong verb). '
              'Copy the word exactly as written. Keep ids. Reply only with JSON: {"items":[{"id":"...","keyword":"..."}]}')
    out: dict[str, str] = {}
    for b in range(0, len(items), BATCH_SIZE):
        try:
            data = _chat_json(system, json.dumps({"items": items[b: b + BATCH_SIZE]}, ensure_ascii=False))
            for it in data.get("items", []):
                if isinstance(it, dict) and it.get("keyword"):
                    out[str(it["id"])] = str(it["keyword"]).strip()
        except Exception:  # noqa: BLE001
            continue
    return out


def pick_emojis(items: list[dict]) -> dict[str, str]:
    """At most one fitting emoji per caption ('' when none fits)."""
    if not items or not ollama_status()["running"]:
        return {}
    system = ('For each caption suggest at most one emoji that clearly fits its meaning. Most captions should get '
              'an empty string; only add one when it really fits. Keep ids. '
              'Reply only with JSON: {"items":[{"id":"...","emoji":""}]}')
    out: dict[str, str] = {}
    for b in range(0, len(items), BATCH_SIZE):
        try:
            data = _chat_json(system, json.dumps({"items": items[b: b + BATCH_SIZE]}, ensure_ascii=False))
            for it in data.get("items", []):
                e = str(it.get("emoji") or "").strip() if isinstance(it, dict) else ""
                if e and len(e) <= 8 and not re.search(r"[A-Za-z0-9]", e):
                    out[str(it["id"])] = e
        except Exception:  # noqa: BLE001
            continue
    return out


# ---------------------------------------------------------------------------
# Post-processing shared by both paths
# ---------------------------------------------------------------------------

def apply_word_list(text: str, words: list[WordListEntry]) -> str:
    for w in words:
        hears = w.hears.strip()
        if not hears:
            continue
        text = re.sub(rf"(?<![\w-]){re.escape(hears)}(?![\w])", w.write, text, flags=re.I)
    return text


def postprocess(text: str, style: SpellingStyle, words: list[WordListEntry]) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if style.verb == "panren":
        text = re.sub(r"\bpannuren\b", "panren", text, flags=re.I)
    else:
        text = re.sub(r"\bpanren\b", "pannuren", text, flags=re.I)
    return apply_word_list(text, words)


# ---------------------------------------------------------------------------
# Rule-based Tamil script -> Tanglish (offline fallback)
# ---------------------------------------------------------------------------

_VOWELS = {"அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo", "எ": "e", "ஏ": "e",
           "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au"}
_SIGNS = {"ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e", "ே": "e", "ை": "ai",
          "ொ": "o", "ோ": "o", "ௌ": "au"}
_CONS = {"க": "k", "ங": "ng", "ச": "ch", "ஞ": "nj", "ட": "t", "ண": "n", "த": "th", "ந": "n", "ப": "p",
         "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n",
         "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h"}
_VIRAMA = "்"
_SHORT = {"aa": "a", "ee": "i", "oo": "u"}


def _units(word: str) -> list[tuple[str, str, Optional[str]]]:
    """Split a Tamil word into (kind, base, vowel) units.
    kind: 'C' consonant (+vowel, None = pure consonant/virama), 'V' vowel, 'X' other."""
    units: list[tuple[str, str, Optional[str]]] = []
    i = 0
    while i < len(word):
        ch = word[i]
        if ch in _CONS:
            nxt = word[i + 1] if i + 1 < len(word) else ""
            if nxt == _VIRAMA:
                units.append(("C", ch, None)); i += 2; continue
            if nxt in _SIGNS:
                units.append(("C", ch, _SIGNS[nxt])); i += 2; continue
            units.append(("C", ch, "a")); i += 1; continue
        if ch in _VOWELS:
            units.append(("V", ch, _VOWELS[ch]))
        elif ch == "ஃ":
            units.append(("X", "h", None))
        else:
            units.append(("X", ch, None))
        i += 1
    return units


def _translit_word(word: str, style: SpellingStyle) -> str:
    units = _units(word)
    out: list[str] = []
    for idx, (kind, base, vowel) in enumerate(units):
        prev = units[idx - 1] if idx > 0 else None
        nxt = units[idx + 1] if idx + 1 < len(units) else None
        if kind == "X":
            out.append(base)
            continue
        if kind == "V":
            v = vowel or ""
            out.append(_SHORT.get(v, v) if style.longVowel == "single" else v)
            continue
        rom = _CONS[base]
        after_vowel = prev is not None and (prev[0] == "V" or (prev[0] == "C" and prev[2] is not None))
        doubled_prev = prev is not None and prev[0] == "C" and prev[2] is None and prev[1] == base
        doubles_next = vowel is None and nxt is not None and nxt[0] == "C" and nxt[1] == base
        prev_base = prev[1] if prev and prev[0] == "C" and prev[2] is None else None

        if base == "க":
            rom = "g" if (after_vowel or prev_base == "ங") and not (doubled_prev or doubles_next) else "k"
        elif base == "ட":
            rom = "d" if (after_vowel or prev_base == "ண") and not (doubled_prev or doubles_next) else "t"
        elif base == "த":
            if doubled_prev:
                rom = "th"
            elif doubles_next:
                rom = "t"
            elif after_vowel or prev_base in ("ந", "ன"):
                rom = "dh"
        elif base == "ப":
            rom = "b" if prev_base == "ம" else "p"
        elif base == "ச":
            if doubles_next:
                rom = "c"
            elif doubled_prev:
                rom = "ch"
            elif prev_base == "ஞ":
                rom = "j"
            elif idx == 0:
                rom = "ch" if style.cha == "ch" else "s"
            else:
                rom = "s"
        elif base == "ற":
            if doubles_next:
                rom = "t"
            elif prev_base == "ன":
                rom = "dr"
            elif prev_base == "ண":
                rom = "r"
        elif base == "ழ":
            rom = "zh" if style.zh == "zh" else "l"
        elif base == "ஞ" and nxt and nxt[1] == "ச":
            rom = "n"
        if vowel:
            v = _SHORT.get(vowel, vowel) if style.longVowel == "single" else vowel
            out.append(rom + v)
        else:
            out.append(rom)
    return "".join(out)


def transliterate(text: str, style: SpellingStyle) -> str:
    """Tamil script -> casual Tanglish. Latin text passes through unchanged."""
    if not TAMIL_RE.search(text):
        return text
    parts = re.split(r"(\s+)", text)
    res = []
    for p in parts:
        if TAMIL_RE.search(p):
            res.append(re.sub(r"[஀-௿]+", lambda m: _translit_word(m.group(0), style), p))
        else:
            res.append(p)
    s = "".join(res)
    return s[:1].upper() + s[1:]


# ---------------------------------------------------------------------------
# Storytelling helpers: key phrases and B-roll moments
# ---------------------------------------------------------------------------

_STOP = set("""naan nee neenga avan aval adhu idhu indha andha oru enna epdi eppadi en enakku unakku ungalukku
romba konjam nalla la le ku ah um oh and the a an to of in on is are was it this that for with you i we they
pannunga panren pannuren panna pannu solren solluren sollunga varen vanga po poi irukku irukken iruku dhaan than
so but or if just very really like also yeah okay ok""".split())


def _words_in_window(words: list[dict], a: float, b: float) -> list[dict]:
    return [w for w in words if a <= w["start"] < b]


def heuristic_key_phrases(words: list[dict], duration: float) -> list[dict]:
    """One phrase (2–6 words) every ~4.5 s: numbers > questions > the densest words."""
    out = []
    t = 0.5
    while t < duration - 1.0:
        win = _words_in_window(words, t, t + 4.5)
        if len(win) >= 2:
            idx = next((i for i, w in enumerate(win) if any(ch.isdigit() for ch in w["text"])), None)
            kind = "number" if idx is not None else ("question" if any(w["text"].endswith("?") for w in win) else "claim")
            if idx is None:
                # Start the phrase at the most "content-heavy" word.
                idx = max(range(len(win)), key=lambda i: sum(len(w["text"]) for w in win[i:i + 4] if w["text"].lower().strip("?.,!") not in _STOP))
            phrase = win[idx: idx + 5] if len(win[idx: idx + 5]) >= 2 else win[max(0, idx - 3): idx + 2]
            out.append({"start": round(phrase[0]["start"], 2), "end": round(min(phrase[0]["start"] + 2.6, duration), 2),
                        "text": " ".join(w["text"] for w in phrase), "kind": kind})
        t += 4.5
    return out


def pick_key_phrases(words: list[dict], duration: float) -> list[dict]:
    """LLM picks 1 short phrase (2–6 words) every 3–6 s that carries the main point."""
    if not words:
        return []
    if not ollama_status()["running"]:
        return heuristic_key_phrases(words, duration)
    transcript = " ".join(f"[{w['start']:.1f}] {w['text']}" for w in words)
    system = ("You edit short vertical videos. From the timed transcript, pick ONE short key phrase (2 to 6 words, copied "
              "exactly from the transcript) every 3 to 6 seconds — the words that carry the main point: numbers, strong "
              "claims, questions. kind is 'number' if it contains a number, 'question' if it asks something, else 'claim'. "
              'Reply only with JSON: {"phrases":[{"time": <seconds of the first word>, "text": "...", "kind": "claim"}]}')
    try:
        data = _chat_json(system, transcript[:12000])
        out = []
        for p in data.get("phrases", []):
            text = str(p.get("text", "")).strip()
            n = len(text.split())
            if not (2 <= n <= 6):
                continue
            start = float(p.get("time", 0))
            out.append({"start": round(start, 2), "end": round(min(start + 2.6, duration), 2), "text": text,
                        "kind": p.get("kind") if p.get("kind") in ("number", "question", "claim") else "claim"})
        return out or heuristic_key_phrases(words, duration)
    except Exception:  # noqa: BLE001
        return heuristic_key_phrases(words, duration)


def suggest_broll(captions: list[dict]) -> list[dict]:
    """Timeline markers with a stock search word: LLM, or the most visual word every ~6 s."""
    if not captions:
        return []
    if ollama_status()["running"]:
        try:
            lines = "\n".join(f"[{c['start']:.1f}] {c['text']}" for c in captions)
            system = ("Suggest B-roll moments for this short video. For every 5–8 seconds pick the time and ONE simple "
                      "English search word for a stock photo/video (e.g. 'laptop', 'market', 'coffee'). "
                      'Reply only with JSON: {"markers":[{"time": 3.2, "word": "laptop"}]}')
            data = _chat_json(system, lines[:12000])
            out = [{"time": round(float(m["time"]), 2), "label": str(m["word"]).strip()[:30]}
                   for m in data.get("markers", []) if m.get("word")]
            if out:
                return out
        except Exception:  # noqa: BLE001
            pass
    out, next_t = [], 0.0
    for c in sorted(captions, key=lambda c: c["start"]):
        if c["start"] < next_t:
            continue
        words = [w.strip("?.,!").lower() for w in c["text"].split()]
        cands = [w for w in words if w not in _STOP and len(w) > 3 and not w.isdigit()]
        if cands:
            out.append({"time": round(c["start"], 2), "label": max(cands, key=len).split("-")[0]})
            next_t = c["start"] + 6
    return out

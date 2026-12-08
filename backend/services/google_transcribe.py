"""Word-level speech timestamps from Google's Gemini 3.5 Transcribe (optional, user's own AI Studio key).

What the official docs say (read 2026-12):
- Model page https://ai.google.dev/gemini-api/docs/models/gemini-3.5-transcribe
  model code `gemini-3.5-transcribe` (unary; `gemini-3.5-transcribe-live` is the WebSocket Live API and has NO word
  timestamps). Audio up to 1 h per request, 30 min when word timestamps are on. Free tier: input may be used to
  improve Google's products. ~25 audio tokens per second.
- Guide https://ai.google.dev/gemini-api/docs/generate-content/transcribe
  REST: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent
  header `x-goog-api-key`, body {"contents":[{"parts":[<audio part>]}],
  "generationConfig":{"audioTranscriptionConfig":{"wordTimestamp":true,"languageCodes":[]}}}.
  Empty languageCodes = auto-detect with code-switching (Tamil `ta-IN` is NOT in the listed locales, so we use
  auto-detect). VERBATIM mode (default) is required for timestamps; customVocabulary is rejected with timestamps.
  No option for romanised / Latin output: Tamil-script words are transliterated in word_align.py instead.
  Response: candidates[0].content.parts[].audioTranscription.words[] = {word, startOffset, endOffset} with offsets
  as duration strings like "0.100s" (we also accept "MM:SS.mmm", numbers and {seconds, nanos}).
  Formats include audio/flac and audio/mp3.
- Input methods https://ai.google.dev/gemini-api/docs/file-input-methods : inline base64 data up to 100 MB per
  request (we send ~4.5 min of 16 kHz mono FLAC, a few MB, as inlineData; no Files API upload needed).
The user's free tier: 3 requests/min, 10K tokens/min, 25 requests/day. Chunks are <= 4.5 min (~32 tokens/s budget,
so one chunk fits in 10K TPM) and requests are spaced to stay under the per-minute limits.
"""
from __future__ import annotations

import base64
import json
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Optional

import httpx

from jobs import FriendlyError, Job

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
CHUNK_SECONDS = 270.0      # 4.5 min
TOKENS_PER_SECOND = 32     # conservative (docs: ~25)
TPM = 10_000
RPM = 3
TIMEOUT = 180.0
RATE_MSG = "Google limit reached (free tier: 3 per minute, 25 per day). Try again later."


def mask(text: str, key: str) -> str:
    """Remove the key (and anything that looks like an AI Studio key) from text shown or logged."""
    if key:
        text = text.replace(key, "••••")
    return re.sub(r"AIza[0-9A-Za-z_\-]{20,}", "••••", text)


def plan_chunks(duration: float, size: float = CHUNK_SECONDS) -> list[tuple[float, float]]:
    """[(offset, length)] covering [0, duration] in pieces of at most `size` seconds."""
    out, t = [], 0.0
    while t < duration - 0.01:
        out.append((round(t, 3), round(min(size, duration - t), 3)))
        t += size
    return out


def parse_offset(v) -> Optional[float]:
    """'1.500s' | '01:02.345' | '1:02:03.5' | 1.5 | {'seconds': 1, 'nanos': 5e8} -> seconds."""
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, dict):
        return float(v.get("seconds", 0) or 0) + float(v.get("nanos", 0) or 0) / 1e9
    s = str(v).strip()
    if s.endswith("s") and ":" not in s:
        s = s[:-1]
    try:
        if ":" in s:
            parts = [float(p) for p in s.split(":")]
            secs = 0.0
            for p in parts:
                secs = secs * 60 + p
            return secs
        return float(s)
    except ValueError:
        return None


def parse_words(resp: dict, offset: float = 0.0) -> list[dict]:
    """Pure: Google response JSON -> [{text, start, end}] in seconds, shifted by the chunk offset."""
    words = []
    for cand in resp.get("candidates") or []:
        for part in (cand.get("content") or {}).get("parts") or []:
            tr = part.get("audioTranscription") or part.get("audio_transcription")
            if not tr:
                continue
            for w in tr.get("words") or []:
                text = (w.get("word") or w.get("text") or "").strip()
                start = parse_offset(w.get("startOffset", w.get("start_offset")))
                end = parse_offset(w.get("endOffset", w.get("end_offset")))
                if not text or start is None:
                    continue
                if end is None or end < start:
                    end = start
                words.append({"text": text, "start": round(start + offset, 3), "end": round(end + offset, 3)})
        break  # first candidate only
    words.sort(key=lambda w: w["start"])
    return words


def build_body(audio: bytes, mime: str) -> dict:
    return {
        "contents": [{"parts": [{"inlineData": {"mimeType": mime, "data": base64.b64encode(audio).decode("ascii")}}]}],
        "generationConfig": {"audioTranscriptionConfig": {"wordTimestamp": True, "languageCodes": []}},
    }


def _google_message(r: httpx.Response) -> str:
    try:
        return str((r.json().get("error") or {}).get("message") or "")[:300]
    except ValueError:
        return r.text[:300]


class KeyLimited(FriendlyError):
    """429 / RESOURCE_EXHAUSTED for one key. `daily` = the per-day quota is used up (resets at midnight Pacific)."""

    def __init__(self, daily: bool):
        super().__init__("rate_limited", RATE_MSG)
        self.daily = daily


class KeyInvalid(FriendlyError):
    """401 / 403 / API_KEY_INVALID: Google does not accept this key."""

    def __init__(self):
        super().__init__("google_error", "Google did not accept the AI key. Check it in Settings.")


def _raw(r) -> str:
    try:
        return json.dumps(r.json())[:4000]
    except (ValueError, TypeError):
        return str(getattr(r, "text", ""))[:4000]


def call_google(audio: bytes, mime: str, key: str, model: str, post: Callable = httpx.post) -> dict:
    """One generateContent request (timeout, 1 retry on network errors / 5xx). Errors never contain the key.
    Raises KeyLimited / KeyInvalid when this key cannot be used (the caller may try another key)."""
    url = ENDPOINT.format(model=model)
    headers = {"x-goog-api-key": key, "Content-Type": "application/json"}
    body = build_body(audio, mime)
    last = ""
    for attempt in range(2):
        try:
            r = post(url, headers=headers, json=body, timeout=TIMEOUT)
        except httpx.HTTPError as e:
            last = mask(f"Could not reach Google ({e.__class__.__name__}).", key)
            continue
        raw = _raw(r) if r.status_code >= 400 else ""
        if r.status_code == 429 or "RESOURCE_EXHAUSTED" in raw:
            raise KeyLimited(daily=bool(re.search(r"(?i)per.?day|daily", raw)))
        if r.status_code in (401, 403) or "API_KEY_INVALID" in raw or (
                r.status_code == 400 and re.search(r"(?i)api.?key", _google_message(r))):
            raise KeyInvalid()
        if r.status_code >= 500 and attempt == 0:
            last = mask(f"Google error {r.status_code}: {_google_message(r)}", key)
            continue
        if r.status_code >= 400:
            raise FriendlyError("google_error", mask(f"Google error {r.status_code}: {_google_message(r)}", key))
        try:
            return r.json()
        except ValueError:
            raise FriendlyError("google_error", "Google sent an unreadable answer.")
    raise FriendlyError("google_error", last or "Could not reach Google.")


class RateWindow:
    """Keep requests under RPM and audio tokens under TPM in any 60 s window."""

    def __init__(self, clock: Callable[[], float] = time.monotonic, sleep: Callable[[float], None] = time.sleep):
        self.clock, self.sleep, self.sent = clock, sleep, []  # [(time, tokens)]

    def wait_for(self, tokens: int, job: Optional[Job] = None) -> None:
        while True:
            now = self.clock()
            self.sent = [(t, k) for t, k in self.sent if now - t < 60]
            if not self.sent or (len(self.sent) < RPM and sum(k for _, k in self.sent) + tokens <= TPM):
                break
            wait = 60 - (now - self.sent[0][0]) + 0.5
            if job:
                job.update(step=f"Waiting {int(wait) + 1} s for Google's free-tier limit…")
            self.sleep(min(wait, 5.0))
        self.sent.append((self.clock(), tokens))


def chunk_audio(wav: Path, offset: float, length: float, dst: Path, job: Optional[Job] = None) -> None:
    """Cut a piece of the 16 kHz mono timeline wav to FLAC (small, lossless)."""
    from services import ffmpeg_service

    ffmpeg_service.run_ffmpeg(["-ss", f"{offset:.3f}", "-t", f"{length:.3f}", "-i", str(wav),
                               "-ac", "1", "-ar", "16000", "-c:a", "flac", str(dst)], job, length)


def next_pacific_midnight(now: Optional[float] = None) -> float:
    """Epoch seconds of the next midnight in US Pacific time (when Google's daily quota resets)."""
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo("America/Los_Angeles")
    except Exception:  # no tz database: PST
        tz = timezone(timedelta(hours=-8))
    t = datetime.fromtimestamp(time.time() if now is None else now, tz)
    nxt = (t + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return nxt.timestamp()


def key_ready(k: dict, now: Optional[float] = None) -> bool:
    st = k.get("status") or "ready"
    if st == "invalid":
        return False
    if st == "limited":
        return float(k.get("until") or 0) <= (time.time() if now is None else now)
    return True


class KeyPool:
    """The user's keys in their order. Each request uses the first key that is not at its limit / invalid;
    a limited or rejected key is marked (via `on_status(id, status, until)`) and the next key is tried for the
    SAME request. Only labels and last-4 hints are ever put into `used` / `warnings`."""

    def __init__(self, keys, on_status: Optional[Callable] = None, clock: Callable[[], float] = time.time):
        if isinstance(keys, str):
            keys = [{"id": "key", "label": "Key", "key": keys}] if keys else []
        self.keys = [dict(k) for k in keys if (k.get("key") or "").strip()]
        self.on_status, self.clock = on_status, clock
        self.used: list[str] = []
        self.warnings: list[str] = []

    def secrets(self) -> list[str]:
        return [k["key"] for k in self.keys]

    def _mark(self, k: dict, status: str, until: Optional[float]) -> None:
        k["status"], k["until"] = status, until
        if self.on_status:
            try:
                self.on_status(k.get("id"), status, until)
            except Exception:
                pass

    def _warn(self, text: str) -> None:
        if text not in self.warnings:
            self.warnings.append(text)

    def call(self, audio: bytes, mime: str, model: str, post: Callable) -> dict:
        if not self.keys:
            raise FriendlyError("no_key", "Add a Google AI key in Settings.")
        passed: list[tuple[str, str]] = []  # (label, "limit" | "invalid") of keys skipped for this request
        for k in self.keys:
            label = k.get("label") or "Key"
            if not key_ready(k, self.clock()):
                passed.append((label, "invalid" if k.get("status") == "invalid" else "limit"))
                continue
            try:
                resp = call_google(audio, mime, k["key"], model, post)
            except KeyLimited as e:
                now = self.clock()
                self._mark(k, "limited", next_pacific_midnight(now) if e.daily else now + 60)
                passed.append((label, "limit"))
                continue
            except KeyInvalid:
                self._mark(k, "invalid", None)
                passed.append((label, "invalid"))
                continue
            if label not in self.used:
                self.used.append(label)
            if passed:
                first, why = passed[0]
                self._warn(f"Key '{first}' hit its limit, used '{label}'" if why == "limit"
                           else f"Key '{first}' was not accepted by Google, used '{label}'")
            return resp
        n = len(self.keys)
        if any(why == "limit" for _, why in passed):
            if n == 1:
                raise FriendlyError("rate_limited", RATE_MSG + " Or add another key in Settings.")
            raise FriendlyError("rate_limited", f"All {n} Google keys are at their limit. Try again later or add another key.")
        raise FriendlyError("google_error", "Google did not accept the AI key. Check it in Settings." if n == 1
                            else f"Google did not accept any of your {n} AI keys. Check them in Settings.")


def transcribe(wav: Path, duration: float, keys, model: str, job: Optional[Job] = None,
               post: Optional[Callable] = None, cut: Optional[Callable] = None,
               window: Optional[RateWindow] = None, pool: Optional[KeyPool] = None) -> list[dict]:
    """All words of the timeline audio with timeline times (chunk offsets added).
    `keys` = one key string or [{id, label, key, status?, until?}] in the order to try (or pass a ready `pool`)."""
    pool = pool or KeyPool(keys)
    if not pool.keys:
        raise FriendlyError("no_key", "Add a Google AI key in Settings.")
    post = post or httpx.post
    cut = cut or chunk_audio
    window = window or RateWindow()
    chunks = plan_chunks(duration)
    words: list[dict] = []
    for i, (off, length) in enumerate(chunks):
        if job:
            job.update(progress=0.1 + 0.8 * i / max(1, len(chunks)), step=f"Google is listening ({i + 1}/{len(chunks)})…")
        dst = wav.with_name(f"chunk{i}.flac")
        cut(wav, off, length, dst, job)
        window.wait_for(int(length * TOKENS_PER_SECOND) + 200, job)
        resp = pool.call(dst.read_bytes(), "audio/flac", model, post)
        words += [w for w in parse_words(resp, off) if w["start"] < off + length + 0.5]
    words.sort(key=lambda w: w["start"])
    return words

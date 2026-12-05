"""Speech to text with faster-whisper (word timestamps + VAD)."""
from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Callable, Optional

from config import MOCK_WHISPER, WHISPER_COMPUTE, WHISPER_DEVICE, WHISPER_MODEL
from jobs import FriendlyError, Job

# Xet transfers can hang on some networks; plain HTTPS downloads resume fine.
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

_model = None
_model_lock = threading.Lock()


def available() -> bool:
    if MOCK_WHISPER:
        return True
    try:
        import faster_whisper  # noqa: F401
    except Exception:  # noqa: BLE001
        return False
    return True


def load_wav(path: Path):
    """Read our 16 kHz mono PCM WAV into float32 numpy (no PyAV needed).

    faster-whisper's own decoder depends on PyAV, whose API changes between
    versions; the audio we pass is always a WAV made by ffmpeg_service.
    """
    import wave

    import numpy as np

    with wave.open(str(path), "rb") as w:
        frames = w.readframes(w.getnframes())
        channels = w.getnchannels()
    audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if channels > 1:
        audio = audio.reshape(-1, channels).mean(axis=1)
    return audio


# Approximate download sizes (MB) so the UI can show real progress.
_MODEL_MB = {"tiny": 75, "base": 145, "small": 484, "medium": 1530, "large-v1": 3090,
             "large-v2": 3090, "large-v3": 3090, "turbo": 1620, "large-v3-turbo": 1620}
STALL_SECONDS = 300
_model_path: Optional[str] = None


MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
_WANTED = ("config.json", "preprocessor_config.json", "model.bin", "tokenizer.json",
           "vocabulary.txt", "vocabulary.json")


def _repo_id() -> str:
    from faster_whisper.utils import _MODELS

    return _MODELS.get(WHISPER_MODEL, WHISPER_MODEL)


def _own_dir() -> Path:
    return MODELS_DIR / ("faster-whisper-" + WHISPER_MODEL.replace("/", "--"))


def _local_model_path() -> Optional[str]:
    """Path of the model if it is already fully downloaded, else None."""
    if Path(WHISPER_MODEL).is_dir():
        return WHISPER_MODEL
    own = _own_dir()
    if (own / ".complete").exists():
        return str(own)
    from faster_whisper.utils import download_model

    try:  # also accept a copy faster-whisper downloaded into the HF cache earlier
        return download_model(WHISPER_MODEL, local_files_only=True)
    except Exception:  # noqa: BLE001
        return None


def _download_file(client, url: str, dst: Path, on_bytes, job: Optional[Job]) -> None:
    """Resumable download: Range requests, retried whenever the stream stalls."""
    import httpx

    part = dst.with_suffix(dst.suffix + ".part")
    total = None
    attempts, last_progress_at = 0, time.time()
    while True:
        have = part.stat().st_size if part.exists() else 0
        headers = {"Range": f"bytes={have}-"} if have else {}
        try:
            with client.stream("GET", url, headers=headers) as r:
                if r.status_code == 416:  # already complete
                    break
                r.raise_for_status()
                if r.status_code == 200 and have:
                    have = 0  # server ignored Range; start over
                    part.unlink(missing_ok=True)
                if total is None:
                    cr = r.headers.get("content-range", "")
                    total = int(cr.split("/")[-1]) if "/" in cr else int(r.headers.get("content-length", 0)) + have
                with part.open("ab") as f:
                    for chunk in r.iter_bytes(1 << 20):
                        f.write(chunk)
                        have += len(chunk)
                        on_bytes(len(chunk))
                        last_progress_at = time.time()
                        if job:
                            job.check_cancelled()
            if total is None or have >= total:
                break
        except (httpx.TimeoutException, httpx.TransportError):
            pass  # stalled or dropped: resume from where we are
        attempts += 1
        if time.time() - last_progress_at > STALL_SECONDS:
            raise FriendlyError(
                "model_download",
                f"The speech model download has not moved for {STALL_SECONDS // 60} minutes. Check your internet "
                "connection and press Create again; it continues where it stopped.",
            )
        time.sleep(min(5, attempts))
    part.replace(dst)


def ensure_model(job: Optional[Job] = None, on_progress: Optional[Callable[[float], None]] = None) -> str:
    """Download the Whisper model once into backend/models (first run).

    Our own downloader resumes after network stalls (the Hugging Face client
    can hang forever on some connections) and reports MB progress to the UI.
    """
    global _model_path
    if _model_path:
        return _model_path
    path = _local_model_path()
    if path:
        _model_path = path
        return path

    import httpx

    repo = _repo_id()
    out = _own_dir()
    out.mkdir(parents=True, exist_ok=True)
    timeout = httpx.Timeout(20.0, read=20.0)
    with httpx.Client(follow_redirects=True, timeout=timeout) as client:
        try:
            info = client.get(f"https://huggingface.co/api/models/{repo}").json()
        except Exception as e:  # noqa: BLE001
            raise FriendlyError("model_download", "Could not reach huggingface.co to download the speech model "
                                "(needed once). Check your internet connection and try again.") from e
        files = [s["rfilename"] for s in info.get("siblings", []) if s["rfilename"] in _WANTED]
        if "model.bin" not in files:
            raise FriendlyError("model_download", f"Whisper model '{WHISPER_MODEL}' was not found on huggingface.co.")
        total_mb = float(_MODEL_MB.get(WHISPER_MODEL, 1500))
        done = {"bytes": sum((out / f).stat().st_size for f in files if (out / f).exists())
                + sum((out / (f + ".part")).stat().st_size for f in files if (out / (f + ".part")).exists())}

        def on_bytes(n: int) -> None:
            done["bytes"] += n
            mb = done["bytes"] / 1e6
            if job:
                job.step = f"Downloading speech model {mb:.0f} / {total_mb:.0f} MB (first time only)"
            if on_progress:
                on_progress(min(0.99, mb / total_mb))

        for name in files:
            if (out / name).exists():
                continue
            _download_file(client, f"https://huggingface.co/{repo}/resolve/main/{name}", out / name, on_bytes, job)
    (out / ".complete").write_text("ok")
    _model_path = str(out)
    return _model_path


def _get_model():
    global _model
    with _model_lock:
        if _model is None:
            from faster_whisper import WhisperModel

            _model = WhisperModel(ensure_model(), device=WHISPER_DEVICE, compute_type=WHISPER_COMPUTE)
        return _model


_LANG = {"tanglish": "ta", "tamil": "ta", "english": "en"}
# A few typical words so Whisper stays in the right language/spelling and hallucinates less (never auto-detected per segment).
_PROMPT = {
    "ta": "வணக்கம். Vanakkam friends, naan solren, ungalukku theriyuma? Content, video, tips, family, diabetes, doctor, DM pannunga.",
    "en": "Hello friends, today I will share some simple tips about health, family, content and video.",
}


def transcribe(
    wav: Path,
    language: str,
    duration: float,
    job: Optional[Job] = None,
    on_progress: Optional[Callable[[float], None]] = None,
    on_segment: Optional[Callable[[dict], None]] = None,
) -> list[dict]:
    """Return segments: [{id, text, start, end, words:[{text,start,end}]}].

    Timings are seconds relative to the start of `wav` (= timeline time).
    """
    if MOCK_WHISPER:
        segs = _mock_segments(duration)
        for sg in segs:
            if on_segment:
                on_segment(sg)
        return segs
    if not available():
        raise FriendlyError(
            "whisper_missing",
            "Speech recognition (faster-whisper) is not installed. Run the backend setup again, "
            "or paste/import your captions instead.",
        )
    try:
        model = _get_model()
    except Exception as e:  # noqa: BLE001
        raise FriendlyError(
            "whisper_model",
            f"Could not load the Whisper '{WHISPER_MODEL}' model: {e}. The first run needs internet to "
            "download it once. You can also set WHISPER_MODEL=small for a lighter model.",
        ) from e

    segments_iter, _info = model.transcribe(
        load_wav(wav),
        language=_LANG.get(language, "ta"),
        initial_prompt=_PROMPT[_LANG.get(language, "ta")],
        word_timestamps=True,
        vad_filter=True,
        beam_size=5,
        condition_on_previous_text=False,
    )
    out: list[dict] = []
    for i, seg in enumerate(segments_iter):
        if job:
            job.check_cancelled()
        words = [
            {"text": w.word.strip(), "start": round(float(w.start), 3), "end": round(float(w.end), 3)}
            for w in (seg.words or [])
            if w.word.strip()
        ]
        text = seg.text.strip()
        if not text:
            continue
        out.append({"id": f"s{i}", "text": text, "start": round(float(seg.start), 3),
                    "end": round(float(seg.end), 3), "words": words})
        if on_segment:
            on_segment(out[-1])
        if on_progress and duration > 0:
            on_progress(min(1.0, seg.end / duration))
    return out


def speech_regions(wav: Path) -> list[tuple[float, float]]:
    """Speech regions (seconds). Uses Silero VAD bundled with faster-whisper,
    falling back to FFmpeg silencedetect."""
    try:
        from faster_whisper.vad import VadOptions, get_speech_timestamps

        audio = load_wav(wav)
        stamps = get_speech_timestamps(audio, VadOptions(min_silence_duration_ms=300, speech_pad_ms=120))
        regions = [(s["start"] / 16000, s["end"] / 16000) for s in stamps]
        return regions
    except Exception:  # noqa: BLE001
        from services.ffmpeg_service import detect_speech_regions_ffmpeg

        return detect_speech_regions_ffmpeg(wav)


def _mock_segments(duration: float) -> list[dict]:
    """Demo transcript (VAARTHAI_MOCK_WHISPER=1). Already Tanglish."""
    lines = [
        "Vanakkam friends",
        "Naan content sales-la work panren",
        "Indha video-la oru simple tip solren",
        "Customer kitta first trust build pannunga",
        "Apram dhaan sales varum",
        "Follow pannunga share pannunga nandri",
    ]
    duration = max(duration, 6.0)
    slot = duration / len(lines)
    segs = []
    for i, line in enumerate(lines):
        start, end = i * slot + 0.2, (i + 1) * slot - 0.2
        toks = line.split()
        wdur = (end - start) / len(toks)
        words = [{"text": t, "start": round(start + k * wdur, 3), "end": round(start + (k + 1) * wdur, 3)}
                 for k, t in enumerate(toks)]
        segs.append({"id": f"s{i}", "text": line, "start": round(start, 3), "end": round(end, 3), "words": words})
    return segs

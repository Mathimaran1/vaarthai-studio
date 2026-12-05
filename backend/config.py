"""Central configuration for the Vaarthai Studio backend.

Every value can be overridden with an environment variable so the app can be
tuned without editing code (e.g. `WHISPER_MODEL=small npm run dev`).
"""
from __future__ import annotations

import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("VAARTHAI_DATA_DIR", ROOT_DIR / "data")).resolve()
UPLOADS_DIR = DATA_DIR / "uploads"
PREVIEWS_DIR = DATA_DIR / "previews"
EXPORTS_DIR = DATA_DIR / "exports"
PROJECTS_DIR = DATA_DIR / "projects"
CACHE_DIR = DATA_DIR / "cache"
FONTS_DIR = Path(__file__).resolve().parent / "fonts"

for _d in (UPLOADS_DIR, PREVIEWS_DIR, EXPORTS_DIR, PROJECTS_DIR, CACHE_DIR, FONTS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# Upload limits (checked on client and server).
MAX_VIDEO_SECONDS = float(os.environ.get("VAARTHAI_MAX_SECONDS", 600))
MAX_UPLOAD_BYTES = int(os.environ.get("VAARTHAI_MAX_BYTES", 500 * 1024 * 1024))

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm"}
# .gif / .webp may be animated: those become looping "video" items.
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg"}
SUPPORTED_TEXT = ("Supported files: photos JPG, PNG, WebP (transparency kept); animated GIF and WebP; "
                  "videos MP4, MOV, MKV, WebM (WebM VP9 and MOV ProRes 4444 keep transparency); "
                  "audio MP3, WAV, M4A, AAC, OGG.")

# Speech to text
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "medium")
WHISPER_DEVICE = os.environ.get("WHISPER_DEVICE", "auto")  # auto | cpu | cuda
WHISPER_COMPUTE = os.environ.get("WHISPER_COMPUTE", "int8")

# Local LLM through Ollama
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5:7b")
OLLAMA_TIMEOUT = float(os.environ.get("OLLAMA_TIMEOUT", 180))

# Demo mode: when set, caption generation returns a short sample transcript
# instead of running Whisper. Useful on machines that can't run the model.
MOCK_WHISPER = os.environ.get("VAARTHAI_MOCK_WHISPER", "") == "1"

FFMPEG = os.environ.get("FFMPEG_BIN", "ffmpeg")
FFPROBE = os.environ.get("FFPROBE_BIN", "ffprobe")

"""On-disk registry of uploaded media.

Each upload gets `data/uploads/<id><ext>` plus a sidecar `<id>.json` with probe
info. Export and caption jobs resolve files through this registry using the
mediaId only, never through client-supplied paths or URLs.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Optional

from config import PREVIEWS_DIR, UPLOADS_DIR

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def valid_id(media_id: str) -> bool:
    return bool(_ID_RE.match(media_id or ""))


def meta_path(media_id: str) -> Path:
    return UPLOADS_DIR / f"{media_id}.json"


def save_meta(media_id: str, meta: dict) -> None:
    meta_path(media_id).write_text(json.dumps(meta, indent=2))


def load_meta(media_id: str) -> Optional[dict]:
    if not valid_id(media_id):
        return None
    p = meta_path(media_id)
    if not p.exists():
        return None
    return json.loads(p.read_text())


def source_path(media_id: str) -> Optional[Path]:
    meta = load_meta(media_id)
    if not meta:
        return None
    p = UPLOADS_DIR / meta["file"]
    return p if p.exists() else None


def preview_path(media_id: str) -> Path:
    meta = load_meta(media_id) or {}
    return PREVIEWS_DIR / f"{media_id}.{meta.get('previewExt', 'mp4')}"


def decode_path(media_id: str) -> Optional[Path]:
    """File FFmpeg should decode for export (animated WebP → converted MOV), else the original."""
    meta = load_meta(media_id)
    if meta and meta.get("decodeFile"):
        p = UPLOADS_DIR / meta["decodeFile"]
        if p.exists():
            return p
    return source_path(media_id)


def thumb_path(media_id: str) -> Path:
    return PREVIEWS_DIR / f"{media_id}.jpg"


def peaks_path(media_id: str) -> Path:
    return PREVIEWS_DIR / f"{media_id}.peaks.json"


def public_info(media_id: str) -> Optional[dict]:
    """Shape returned to the frontend (urls are served from /data)."""
    meta = load_meta(media_id)
    if not meta:
        return None
    info = {
        "id": media_id,
        "kind": meta["kind"],
        "name": meta["name"],
        "url": f"/data/uploads/{meta['file']}",
        "duration": meta["duration"],
        "width": meta.get("width"),
        "height": meta.get("height"),
        "hasAudio": meta.get("hasAudio", False),
        "hasSpeech": meta.get("hasSpeech"),
        "ready": meta.get("ready", False),
        "alpha": meta.get("alpha", False),
        "animated": meta.get("animated", False),
    }
    if preview_path(media_id).exists() and meta.get("previewReady"):
        info["previewUrl"] = f"/data/previews/{preview_path(media_id).name}"
    if thumb_path(media_id).exists():
        info["thumbUrl"] = f"/data/previews/{media_id}.jpg"
    if peaks_path(media_id).exists():
        info["peaksUrl"] = f"/data/previews/{media_id}.peaks.json"
    return info

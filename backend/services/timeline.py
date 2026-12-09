"""Resolve timeline clips (from the client) to real files on disk."""
from __future__ import annotations

import hashlib
import json

from jobs import FriendlyError
from models import AudioClip, Clip
from services import media_store


def resolve_video_clips(clips: list[Clip]) -> list[dict]:
    out = []
    for c in sorted(clips, key=lambda c: c.trackStart):
        meta = media_store.load_meta(c.mediaId)
        path = media_store.source_path(c.mediaId)
        if not meta or not path:
            raise FriendlyError("missing_media", "A clip on the timeline points to a file that no longer exists. "
                                "Remove it and import the video again.")
        dur = c.out - c.in_
        if dur <= 0.01:
            continue
        out.append({"path": path, "kind": meta["kind"], "hasAudio": meta.get("hasAudio", False),
                    "in": c.in_, "out": c.out, "trackStart": c.trackStart, "speed": c.speed or 1.0, "volume": c.volume,
                    "mediaId": c.mediaId, "width": meta.get("width"), "height": meta.get("height")})
    return out


def resolve_music_clips(clips: list[AudioClip]) -> list[dict]:
    out = []
    for c in clips:
        meta = media_store.load_meta(c.mediaId)
        path = media_store.source_path(c.mediaId)
        if not meta or not path or not meta.get("hasAudio"):
            continue
        out.append({"path": path, "in": c.in_, "out": c.out, "trackStart": c.trackStart, "volume": c.volume,
                    "duck": c.duck, "fadeIn": c.fadeIn, "fadeOut": c.fadeOut})
    return out


def timeline_key(clips: list[dict]) -> str:
    """Stable cache key for a video track (used for audio + transcript caches)."""
    raw = json.dumps([[str(c["path"].name), round(c["in"], 2), round(c["out"], 2), c.get("speed", 1.0)] for c in clips])
    return hashlib.sha1(raw.encode()).hexdigest()[:16]

"""Animated images (GIF, animated WebP) and background removal, via Pillow / rembg.

FFmpeg 4.4 decodes GIF but not animated WebP, so animated WebP is converted to
a lossless PNG-in-MOV (RGBA) once at upload; the export decodes that file.
"""
from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Callable, Optional

from config import ROOT_DIR
from jobs import FriendlyError

REMBG_MODEL = os.environ.get("VAARTHAI_REMBG_MODEL", "u2net")
REMBG_HOME = ROOT_DIR / "backend" / "models" / "rembg"


def inspect(path: Path) -> Optional[dict]:
    """{'animated', 'frames', 'duration', 'width', 'height', 'alpha'} for GIF/WebP, None if Pillow can't read it."""
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(path) as im:
            n = getattr(im, "n_frames", 1)
            total = 0
            if n > 1:
                for i in range(n):
                    im.seek(i)
                    total += int(im.info.get("duration", 100) or 100)
                im.seek(0)
            alpha = im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info
            return {"animated": n > 1, "frames": n, "duration": max(0.1, total / 1000) if n > 1 else 0.0,
                    "width": im.width, "height": im.height, "alpha": bool(alpha)}
    except Exception:  # noqa: BLE001
        return None


def to_png(src: Path, dst: Path) -> None:
    """Single-frame GIF/WebP → PNG (keeps transparency)."""
    from PIL import Image
    with Image.open(src) as im:
        im.convert("RGBA").save(dst)


def animated_to_mov(src: Path, dst: Path) -> None:
    """Animated GIF/WebP → PNG-in-MOV with alpha, honouring per-frame durations."""
    from PIL import Image, ImageSequence
    with tempfile.TemporaryDirectory() as tmp, Image.open(src) as im:
        lines = []
        for i, frame in enumerate(ImageSequence.Iterator(im)):
            f = Path(tmp) / f"f{i:05d}.png"
            frame.convert("RGBA").save(f)
            dur = max(0.02, int(frame.info.get("duration", 100) or 100) / 1000)
            lines += [f"file '{f}'", f"duration {dur:.3f}"]
        lines.append(lines[-2])  # concat demuxer needs the last file repeated
        lst = Path(tmp) / "list.txt"
        lst.write_text("\n".join(lines))
        r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
                            "-vf", "fps=30", "-c:v", "png", "-pix_fmt", "rgba", str(dst)], capture_output=True, text=True)
        if r.returncode != 0:
            raise FriendlyError("unsupported", "We could not read this animated image.", detail=r.stderr[-300:])


def rembg_model_ready() -> bool:
    return any(REMBG_HOME.rglob(f"{REMBG_MODEL}.onnx"))


def remove_background(src: Path, dst: Path, on_step: Callable[[float, str], None]) -> None:
    """Cut out the subject with rembg (runs locally; the model downloads once)."""
    os.environ.setdefault("U2NET_HOME", str(REMBG_HOME))
    REMBG_HOME.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image
        from rembg import new_session, remove
    except ImportError as e:
        raise FriendlyError("rembg_missing", "Background removal is not installed. Run npm run setup "
                            "(it installs rembg), then try again.") from e
    if not rembg_model_ready():
        on_step(0.05, "Downloading the background remover (first time only, about 170 MB)")
    try:
        session = new_session(REMBG_MODEL)
    except Exception as e:  # noqa: BLE001
        raise FriendlyError("rembg_model", "Could not download the background-removal model. Check your internet "
                            "connection and try again (it is only needed once).", detail=str(e)[:300]) from e
    on_step(0.5, "Removing background")
    with Image.open(src) as im:
        out = remove(im.convert("RGBA"), session=session)
    out.save(dst)

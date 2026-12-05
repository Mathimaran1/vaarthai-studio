"""Premium captions: Node canvas renderer piped into FFmpeg (quality mode),
and the libass fallback (fast mode)."""
import json
import subprocess
import threading
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from jobs import create_job, run_job
from main import app
from models import ExportRequest
from routers.export import _export
from services import ffmpeg_service
from services.timeline import resolve_music_clips, resolve_video_clips

client = TestClient(app)
ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.skipif(not ffmpeg_service.node_available(), reason="node + @napi-rs/canvas not installed")


def presets() -> dict:
    out = subprocess.run(["node", "-e", "import('%s').then(m=>console.log(JSON.stringify(m.PREMIUM_PRESETS)))" % (ROOT / "shared/premiumPresets.ts")],
                         capture_output=True, text=True, cwd=ROOT / "render", check=True).stdout
    return {p["id"]: p for p in json.loads(out)}


def run(project: dict, **kw):
    req = ExportRequest.model_validate({"project": project, "resolution": "720p", "fps": 30, **kw})
    job = create_job("export")
    t = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack),
                                               resolve_music_clips(req.project.musicTrack)))
    t.start()
    t.join(240)
    assert job.status == "done", (job.status, job.error)
    return job


def frame(path: Path, t: float) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(path), "-frames:v", "1", "-f", "rawvideo",
                          "-pix_fmt", "gray", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(1280, 720).astype(int)


def test_premium_and_fast_export(tmp_path):
    from config import EXPORTS_DIR
    vid = tmp_path / "v.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30:duration=4",
                    "-f", "lavfi", "-i", "sine=duration=4", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(vid)], check=True)
    with vid.open("rb") as fh:
        up = client.post("/api/media/upload", files={"file": ("v.mp4", fh, "video/mp4")}).json()
    P = presets()
    words = [{"text": t, "start": 0.2 + i * 0.3, "end": 0.5 + i * 0.3} for i, t in enumerate("Naan content sales-la work".split())]
    caps = [
        {"id": "a", "text": "Naan content sales-la work", "start": 0.1, "end": 1.9, "x": 0.5, "y": 0.3, "maxWidth": 0.86,
         "words": words, "script": "tanglish", "style": {"premium": P["spotlight"]}},
        {"id": "b", "text": "Glass card test", "start": 0.1, "end": 1.9, "x": 0.5, "y": 0.62, "maxWidth": 0.86,
         "script": "tanglish", "style": {"premium": P["glass"]}},
        {"id": "c", "text": "Simple caption", "start": 2.2, "end": 3.8, "x": 0.5, "y": 0.62, "maxWidth": 0.8, "script": "tanglish", "style": {}},
    ]
    project = {"id": "pp", "name": "t", "ratio": "9:16", "media": [], "videoTrack": [{"id": "v", "mediaId": up["mediaId"], "trackStart": 0, "in": 0, "out": 4}],
               "musicTrack": [], "captions": caps}
    plain = run(project, burnIn=False)
    quality = run(project, burnIn=True, mode="quality")
    fast = run(project, burnIn=True, mode="fast")
    p0 = EXPORTS_DIR / plain.result["video"].split("/data/exports/")[1]
    pq = EXPORTS_DIR / quality.result["video"].split("/data/exports/")[1]
    pf = EXPORTS_DIR / fast.result["video"].split("/data/exports/")[1]
    assert (pq.parent / "overlay.json").exists() and not (pf.parent / "overlay.json").exists()
    a, b = frame(p0, 1.2), frame(pq, 1.2)
    diff = np.abs(a - b) > 40
    top, mid = diff[300:470].mean(), diff[700:900].mean()
    assert top > 0.02, top   # Spotlight text drawn by the canvas renderer
    assert mid > 0.02, mid   # Glass card + text
    assert (np.abs(frame(p0, 3.0) - frame(pq, 3.0)) > 40).mean() > 0.002  # simple caption via libass in the same export
    assert (np.abs(frame(p0, 1.2) - frame(pf, 1.2)) > 40).mean() > 0.002  # fast mode still shows premium captions (approximated)

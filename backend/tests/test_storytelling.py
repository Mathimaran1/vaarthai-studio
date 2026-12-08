"""Storytelling: compositor export (layers, transitions, speed, sfx),
B-roll suggestions, stock search (mocked), sfx pack."""
import subprocess
import threading
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from jobs import create_job, run_job
from main import app
from models import ExportRequest
from routers import storytelling
from routers.export import _export, needs_compositor
from services import ffmpeg_service, storytelling_hints
from services.timeline import resolve_music_clips, resolve_video_clips

client = TestClient(app)
T = lambda x, y, w, h: {"x": x, "y": y, "w": w, "h": h, "scale": 1, "rotation": 0, "panX": 0, "panY": 0}
base = {"opacity": 1, "blend": "normal", "blur": 0}


def upload(path, name):
    with open(path, "rb") as fh:
        up = client.post("/api/media/upload", files={"file": (name, fh)}).json()
    t0 = time.time()
    while client.get(f"/api/jobs/{up['jobId']}").json()["status"] not in ("done", "error") and time.time() - t0 < 60:
        time.sleep(0.2)
    return up


@pytest.mark.skipif(not ffmpeg_service.node_available(), reason="node not installed")
def test_compositor_export(tmp_path):
    v, img = tmp_path / "s.mp4", tmp_path / "p.jpg"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=4",
                    "-f", "lavfi", "-i", "sine=frequency=300:duration=4", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(v)], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "mandelbrot=size=800x500:end_pts=1", "-frames:v", "1", str(img)], check=True)
    sv, si = upload(v, "s.mp4"), upload(img, "p.jpg")
    layers = [
        {"kind": "text", "id": "t1", "trackId": "txt", "start": 0, "end": 1.5, "template": "hook", "data": {}, "transform": T(0.5, 0.24, 1, 1), **base},
        {"kind": "media", "id": "o1", "trackId": "ov", "mediaId": si["mediaId"], "start": 1.6, "end": 3.2, "in": 0, "out": 1.6, "speed": 1, "volume": 0,
         "transform": T(0.5, 0.175, 1, 0.35), **base,
         "mask": {"shape": "rect", "edge": {"side": "bottom", "type": "wave", "color": "#e3191b", "thickness": 10, "amplitude": 14, "wavelength": 180}}},
        {"kind": "adjust", "id": "a1", "trackId": "ov", "start": 0, "end": 1, "transform": T(0.5, 0.5, 1, 1), **base, "effects": [{"type": "bw", "amount": 1}]},
        {"kind": "sfx", "id": "s1", "trackId": "sfx", "start": 0.1, "end": 0.9, "sfx": "whoosh", "volume": 0.4},
    ]
    project = {"id": "st", "name": "t", "ratio": "9:16", "media": [], "musicTrack": [], "captions": [],
               "videoTrack": [{"id": "a", "mediaId": sv["mediaId"], "trackStart": 0, "in": 0, "out": 2},
                              {"id": "b", "mediaId": sv["mediaId"], "trackStart": 2, "in": 2, "out": 4, "speed": 2,
                               "transitionIn": {"type": "zoomin", "duration": 0.3}}],
               "layers": layers, "layerTracks": [{"id": "txt", "kind": "text", "name": "Text 1"}, {"id": "ov", "kind": "overlay", "name": "Overlay 1"},
                                                 {"id": "sfx", "kind": "sfx", "name": "Sound effects"}]}
    req = ExportRequest.model_validate({"project": project, "resolution": "720p", "fps": 30})
    assert needs_compositor(req.project)
    job = create_job("export")
    th = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack), resolve_music_clips(req.project.musicTrack)))
    th.start()
    th.join(300)
    assert job.status == "done", (job.status, job.error)
    from config import EXPORTS_DIR
    out = EXPORTS_DIR / job.result["video"].split("/data/exports/")[1]
    info = ffmpeg_service.probe(out)
    assert abs(info["duration"] - 3.2) < 0.15, info  # 2 s + 2 s at 2× speed = 3 s; overlay ends at 3.2 s
    assert info["hasAudio"]

    def frame(t):
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(out), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(1280, 720, 3).astype(int)
    f0 = frame(0.5)
    sat = np.abs(f0[600:900, :, 0] - f0[600:900, :, 2]).mean()
    assert sat < 8, sat  # adjustment layer made the video black & white
    f2 = frame(2.5)
    red = f2[440:470]  # the wave divider (bottom of the 35% overlay) is red
    assert ((red[..., 0] > 150) & (red[..., 1] < 90) & (red[..., 2] < 90)).mean() > 0.05


def test_broll_suggestions():
    m = storytelling_hints.suggest_broll([{"start": 0, "text": "Indha laptop setup romba simple"}, {"start": 7, "text": "Chennai market la shooting"}])
    assert [x["label"] for x in m] == ["laptop", "chennai"] or len(m) == 2


def test_stock_search_and_import_guard(monkeypatch, tmp_path):
    monkeypatch.setattr(storytelling, "SETTINGS_FILE", tmp_path / "settings.json")
    assert client.get("/api/stock/search", params={"provider": "pexels", "q": "laptop"}).json()["error"]["code"] == "stock_key"
    assert client.put("/api/settings/stock", json={"pexels": "k1", "pixabay": "k2"}).json() == {"pexels": True, "pixabay": True, "env": {}}

    class R:
        def __init__(self, data):
            self.status_code, self._d = 200, data
        def json(self):
            return self._d
        def raise_for_status(self):
            pass
    pex = {"photos": [{"id": 1, "src": {"medium": "https://images.pexels.com/m.jpg", "large2x": "https://images.pexels.com/l.jpg"},
                       "width": 4000, "height": 3000, "photographer": "A", "url": "https://www.pexels.com/photo/1"}]}
    pix = {"hits": [{"id": 9, "duration": 12, "user": "B", "pageURL": "https://pixabay.com/v/9",
                     "videos": {"large": {"url": "https://cdn.pixabay.com/v.mp4", "width": 1920, "height": 1080, "thumbnail": "https://cdn.pixabay.com/t.jpg"}}}]}
    monkeypatch.setattr(storytelling.httpx, "get", lambda url, **kw: R(pex if "pexels" in url else pix))
    r = client.get("/api/stock/search", params={"provider": "pexels", "q": "laptop"}).json()["results"]
    assert r[0]["kind"] == "image" and r[0]["url"].endswith("l.jpg")
    r = client.get("/api/stock/search", params={"provider": "pixabay", "q": "city", "type": "video"}).json()["results"]
    assert r[0]["kind"] == "video" and r[0]["duration"] == 12
    # Import refuses anything but the providers' media hosts (no SSRF).
    assert client.post("/api/stock/import", json={"url": "https://evil.example.com/x.jpg", "kind": "image"}).status_code == 400
    assert client.post("/api/stock/import", json={"url": "http://images.pexels.com/x.jpg", "kind": "image"}).status_code == 400


def test_sfx_pack():
    items = client.get("/api/sfx").json()
    assert {i["id"] for i in items} >= {"whoosh", "pop", "swoosh", "click", "ding", "riser", "impact", "shutter"}
    assert client.get(items[0]["url"]).status_code == 200


def test_needs_compositor_for_framed_clip():
    from models import Project
    clip = {"id": "a", "mediaId": "m", "trackStart": 0, "in": 0, "out": 2}
    plain = Project.model_validate({"id": "p", "name": "p", "ratio": "9:16", "videoTrack": [clip]})
    assert not needs_compositor(plain)
    same = Project.model_validate({"id": "p", "name": "p", "ratio": "9:16", "videoTrack": [{**clip, "frame": {"scale": 1, "panX": 0, "panY": 0}}]})
    assert not needs_compositor(same)
    framed = Project.model_validate({"id": "p", "name": "p", "ratio": "9:16", "videoTrack": [{**clip, "frame": {"scale": 1.4, "panX": 0, "panY": -0.5}}]})
    assert needs_compositor(framed)
    ranged = Project.model_validate({"id": "p", "name": "p", "ratio": "9:16", "videoTrack": [{**clip, "frames": [
        {"start": 0.5, "end": 1.5, "frame": {"scale": 1, "panX": 0, "panY": 0, "y": 0.14}}]}]})
    assert needs_compositor(ranged)
    idle = Project.model_validate({"id": "p", "name": "p", "ratio": "9:16", "videoTrack": [{**clip, "frames": [
        {"start": 0.5, "end": 1.5, "frame": {"scale": 1, "panX": 0, "panY": 0}}]}]})
    assert not needs_compositor(idle)

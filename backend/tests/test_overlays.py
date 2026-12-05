"""Overlays: every supported format (alpha, animated), unsupported-file error, reverse,
remove background (mocked model), and a composited export with chroma key / alpha / GIF loop / masks."""
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import overlay_assets  # noqa: E402

from config import EXPORTS_DIR  # noqa: E402
from jobs import create_job, run_job  # noqa: E402
from main import app  # noqa: E402
from models import ExportRequest  # noqa: E402
from routers.export import _export  # noqa: E402
from services import anim, ffmpeg_service, media_store  # noqa: E402
from services.timeline import resolve_music_clips, resolve_video_clips  # noqa: E402

client = TestClient(app)


@pytest.fixture(scope="module")
def assets(tmp_path_factory):
    d = tmp_path_factory.mktemp("ov")
    return overlay_assets.make_all(d)


def upload(path: Path) -> dict:
    with path.open("rb") as fh:
        r = client.post("/api/media/upload", files={"file": (path.name, fh)})
    assert r.status_code == 200, r.text
    up = r.json()
    wait(up["jobId"])
    return client.get(f"/api/media/{up['mediaId']}").json()


def wait(job_id: str) -> dict:
    t0 = time.time()
    while time.time() - t0 < 120:
        j = client.get(f"/api/jobs/{job_id}").json()
        if j["status"] in ("done", "error"):
            return j
        time.sleep(0.2)
    raise AssertionError("job timeout")


def test_formats(assets):
    logo = upload(assets["logo.png"])
    assert logo["kind"] == "image" and logo["alpha"]
    gif = upload(assets["sticker.gif"])
    assert gif["kind"] == "video" and gif["animated"] and gif["alpha"] and gif["previewUrl"].endswith(".webm")
    assert abs(gif["duration"] - 0.96) < 0.05
    webp = upload(assets["sticker.webp"])
    assert webp["kind"] == "video" and webp["animated"]
    assert media_store.decode_path(webp["id"]).suffix == ".mov"  # FFmpeg 4.4 can't decode animated WebP
    webm = upload(assets["alpha.webm"])
    assert webm["alpha"] and webm["previewUrl"].endswith(".webm")
    assert media_store.load_meta(webm["id"])["decodeArgs"] == ["-c:v", "libvpx-vp9"]
    mov = upload(assets["alpha.mov"])
    assert mov["alpha"] and mov["previewUrl"].endswith(".webm")  # ProRes isn't playable in browsers
    # The browser preview copy keeps transparency.
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream_tags=alpha_mode", "-of", "csv=p=0",
                          str(media_store.preview_path(mov["id"]))], capture_output=True, text=True).stdout
    assert "1" in out


def test_unsupported_file(tmp_path):
    f = tmp_path / "clip.avi"
    f.write_bytes(b"RIFF....AVI ")
    r = client.post("/api/media/upload", files={"file": (f.name, f.open("rb"))})
    body = r.json()["error"]
    assert body["code"] == "unsupported" and "Supported files" in body["message"] and "WebM" in body["message"]
    bad = tmp_path / "broken.mp4"
    bad.write_bytes(b"not a video")
    body = client.post("/api/media/upload", files={"file": (bad.name, bad.open("rb"))}).json()["error"]
    assert "Supported files" in body["message"]


def test_reverse_and_remove_bg(assets, monkeypatch):
    gs = upload(assets["alpha.mov"])
    j = wait(client.post(f"/api/media/{gs['id']}/reverse").json()["jobId"])
    assert j["status"] == "done", j
    rev = j["result"]
    assert rev["alpha"] and abs(rev["duration"] - gs["duration"]) < 0.1

    def fake_remove(src, dst, on_step):  # the real model is exercised by the overlay sample
        from PIL import Image
        on_step(0.5, "Removing background")
        im = Image.open(src).convert("RGBA")
        im.putalpha(0)
        im.save(dst)
    monkeypatch.setattr(anim, "remove_background", fake_remove)
    photo = upload(assets["product.jpg"])
    j = wait(client.post(f"/api/media/{photo['id']}/remove-bg").json()["jobId"])
    assert j["status"] == "done", j
    assert j["result"]["kind"] == "image" and j["result"]["name"].endswith("(no background).png")
    assert client.post(f"/api/media/{gs['id']}/remove-bg").json()["error"]["code"] == "not_photo"


T = lambda x, y, w, h: {"x": x, "y": y, "w": w, "h": h, "scale": 1, "rotation": 0, "panX": 0, "panY": 0}
B = {"opacity": 1, "blend": "normal", "blur": 0}


@pytest.mark.skipif(not ffmpeg_service.node_available(), reason="node not installed")
def test_composite_overlays(assets, tmp_path):
    main = tmp_path / "main.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x3050c0:s=360x640:r=30:d=3",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(main)], check=True)
    mv, gs, webm, gif, logo = (upload(p) for p in (main, assets["greenscreen.mp4"], assets["alpha.webm"], assets["sticker.gif"], assets["logo.png"]))
    lay = lambda i, m, tr, **kw: {"kind": "media", "id": i, "trackId": "ov", "mediaId": m["id"], "start": 0, "end": 3, "in": 0, "out": 3,
                                  "speed": 1, "volume": 1, "muted": True, "transform": tr, **B, **kw}
    layers = [
        lay("gs", gs, T(0.5, 0.75, 1, 0.5), chroma={"on": True, "color": "#00b140", "strength": 0.4, "softness": 0.3, "spill": 0.6}),
        lay("wa", webm, T(0.25, 0.2, 0.4, 0.225)),
        lay("gif", gif, T(0.75, 0.2, 0.3, 0.17), loop=True, out=gif["duration"], trackId="ov2"),
        lay("logo", logo, T(0.5, 0.45, 0.3, 0.17), trackId="ov3", flipX=True,
            mask={"shape": "heart", "feather": 10, "shadow": {"blur": 20, "dx": 0, "dy": 10, "color": "rgba(0,0,0,0.6)"}}),
    ]
    project = {"id": "ov", "name": "ov", "ratio": "9:16", "media": [], "musicTrack": [], "captions": [],
               "videoTrack": [{"id": "a", "mediaId": mv["id"], "trackStart": 0, "in": 0, "out": 3}], "layers": layers,
               "layerTracks": [{"id": "ov3", "kind": "overlay", "name": "Overlay 3"}, {"id": "ov2", "kind": "overlay", "name": "Overlay 2"},
                               {"id": "ov", "kind": "overlay", "name": "Overlay 1"}]}
    req = ExportRequest.model_validate({"project": project, "resolution": "720p", "fps": 30})
    job = create_job("export")
    th = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack), resolve_music_clips([])))
    th.start()
    th.join(300)
    assert job.status == "done", job.error
    out = EXPORTS_DIR / job.result["video"].split("/data/exports/")[1]

    def frame(t):
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(out), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(1280, 720, 3).astype(int)
    f = frame(1.5)
    # Chroma key: the green screen's background is gone (main video's blue shows), the figure stays.
    bottom_corner = f[1240:1270, 10:60].mean(axis=(0, 1))
    assert bottom_corner[2] > 150 and bottom_corner[1] < 120, bottom_corner
    # WebM alpha: outside the circle we see the main video (blue), not black.
    corner = f[130:140, 40:50].mean(axis=(0, 1))
    assert corner[2] > 150 and corner[0] < 90, corner
    centre = f[250:262, 175:185].mean(axis=(0, 1))
    assert abs(centre - np.array([48, 80, 192])).sum() > 60  # the test pattern is drawn there
    # Heart mask on the logo: the top-centre notch of the heart shows the background.
    notch = f[int(0.45 * 1280 - 0.17 * 1280 / 2) + 6, 360]
    assert notch[2] > 150 and notch[0] < 120, notch
    # GIF loops: the sticker is still drawn after its 0.96 s length.
    star = f[230:285, 520:560]
    assert ((star[..., 0] > 200) & (star[..., 1] > 170) & (star[..., 2] < 80)).mean() > 0.05


@pytest.mark.skipif(not ffmpeg_service.node_available(), reason="node not installed")
def test_image_overlay_export_pixel(assets, tmp_path):
    """2 s export with a 5 s image overlay: the pixel at the overlay position differs from the base frame."""
    main = tmp_path / "base.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x202020:s=360x640:r=30:d=2",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(main)], check=True)
    mv, logo = upload(main), upload(assets["logo.png"])
    ov = {"kind": "media", "id": "i1", "trackId": "ov", "mediaId": logo["id"], "start": 0, "end": 5, "in": 0, "out": 5, "speed": 1,
          "volume": 1, "muted": True, "transform": T(0.5, 0.5, 0.5, 0.28), **B}
    project = {"id": "ovp", "name": "ovp", "ratio": "9:16", "media": [], "musicTrack": [], "captions": [],
               "videoTrack": [{"id": "a", "mediaId": mv["id"], "trackStart": 0, "in": 0, "out": 2}], "layers": [ov],
               "layerTracks": [{"id": "ov", "kind": "overlay", "name": "Overlay 1"}]}
    req = ExportRequest.model_validate({"project": project, "resolution": "720p", "fps": 30})
    job = create_job("export")
    th = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack), resolve_music_clips([])))
    th.start()
    th.join(300)
    assert job.status == "done", job.error
    out = EXPORTS_DIR / job.result["video"].split("/data/exports/")[1]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(1280, 720, 3).astype(int)
    base = np.array([32, 32, 32])
    assert abs(f[640 - 20:640 + 20, 360 - 20:360 + 20].mean(axis=(0, 1)) - base).sum() > 40  # overlay drawn at the centre
    assert abs(f[10:30, 10:30].mean(axis=(0, 1)) - base).sum() < 20  # corner is still the base video

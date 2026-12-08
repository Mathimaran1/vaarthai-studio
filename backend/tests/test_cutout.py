"""Person cut-out ("text behind person"): streaming decode -> mask -> VP9-alpha encode, and the API route.

The real rembg model is replaced by a fake mask (left half = person) so the test needs no model download.
"""
import subprocess
import time

import pytest
from fastapi.testclient import TestClient

from main import app
from services import anim, ffmpeg_service

client = TestClient(app)


def left_half(im):
    from PIL import Image
    w, h = im.size
    m = Image.new("L", (w, h), 0)
    m.paste(255, (0, 0, w // 2, h))
    return m


@pytest.fixture(scope="module")
def clip(tmp_path_factory):
    p = tmp_path_factory.mktemp("cut") / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
                    "-i", "testsrc=size=160x96:rate=25:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(p)], check=True)
    return p


def alpha_at(path, x, y, w, h):
    dec = ffmpeg_service.probe(path)["decodeArgs"]  # VP8 cut-out, VP9 preview copy: each needs its libvpx decoder to keep alpha
    raw = subprocess.run(["ffmpeg", "-v", "error", *dec, "-i", str(path), "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True, check=True).stdout
    return raw[(y * w + x) * 4 + 3]


def test_cut_out_keeps_full_size_frame_rate_and_alpha(clip, tmp_path):
    out = tmp_path / "cut.webm"
    steps = []
    n = anim.cut_out_person(clip, out, 0.5, 1.0, 160, 96, [], None, lambda p, s: steps.append(p), mask_fn=left_half)
    assert n == 25  # 1 s at the source's 25 fps
    info = ffmpeg_service.probe(out)
    assert (info["width"], info["height"]) == (160, 96)
    assert info["alpha"] and info["decodeArgs"] == ["-c:v", "libvpx"]  # VP8 + alpha (fast to encode)
    assert abs(info["duration"] - 1.0) < 0.1
    assert alpha_at(out, 20, 48, 160, 96) > 200 and alpha_at(out, 140, 48, 160, 96) < 40
    assert steps and steps[-1] > 0.9


def test_cutout_route(clip, monkeypatch):
    real = anim.cut_out_person
    monkeypatch.setattr(anim, "cut_out_person", lambda *a, **k: real(*a, **{**k, "mask_fn": left_half}))
    with clip.open("rb") as fh:
        up = client.post("/api/media/upload", files={"file": ("clip.mp4", fh, "video/mp4")}).json()
    mid = up["mediaId"]
    for _ in range(300):
        if client.get(f"/api/jobs/{up['jobId']}").json()["status"] in ("done", "error"):
            break
        time.sleep(0.1)

    bad = client.post(f"/api/media/{mid}/cutout", json={"start": 2.95, "end": 9})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "bad_range"

    r = client.post(f"/api/media/{mid}/cutout", json={"start": 1, "end": 2})
    assert r.status_code == 200, r.text
    for _ in range(600):
        j = client.get(f"/api/jobs/{r.json()['jobId']}").json()
        if j["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert j["status"] == "done", j
    m = j["result"]
    assert m["kind"] == "video" and m["width"] == 160 and abs(m["duration"] - 1) < 0.1
    meta = client.get(f"/api/media/{m['id']}").json()
    assert meta.get("previewUrl", "").endswith(".webm")
    # The preview copy and the export must both keep the transparency (else the cut-out covers the whole frame).
    from services import media_store
    assert media_store.load_meta(m["id"])["decodeArgs"] == ["-c:v", "libvpx"]
    preview = media_store.preview_path(m["id"])
    pw, ph = ffmpeg_service.probe(preview)["width"], ffmpeg_service.probe(preview)["height"]
    assert alpha_at(preview, 2, ph // 2, pw, ph) > 200 and alpha_at(preview, pw - 3, ph // 2, pw, ph) < 40


def test_every_second_frame_runs_model_half_as_often(clip, tmp_path):
    calls = []

    def counting(im):
        calls.append(1)
        return left_half(im)

    out = tmp_path / "fast.webm"
    n = anim.cut_out_person(clip, out, 0.5, 1.0, 160, 96, [], None, lambda p, s: None, mask_fn=counting, every=2)
    assert n == round(1.0 * anim.video_fps(clip))
    assert len(calls) == (n + 1) // 2


needs_rvm = pytest.mark.skipif(not anim.rvm_ready(), reason="video matting model not downloaded")


def test_rvm_ratio_scales_with_size():
    assert anim.rvm_ratio(576, 1024) == pytest.approx(0.4375)
    assert anim.rvm_ratio(3840, 2160) < anim.rvm_ratio(1920, 1080) < 0.3
    assert anim.rvm_ratio(200, 100) == 1.0


@needs_rvm
def test_rvm_cut_out_full_size_and_alpha(clip, tmp_path):
    out = tmp_path / "rvm.webm"
    n = anim.cut_out_person(clip, out, 0.5, 1.0, 160, 96, [], None, lambda p, s: None, mask_fn=anim.VideoMatter(), clean=False)
    assert n == round(1.0 * anim.video_fps(clip))
    info = anim.inspect(out)
    assert out.exists() and out.stat().st_size > 0
    assert info is None or (info["width"], info["height"]) == (160, 96)


def test_detailed_works_at_a_higher_internal_size():
    assert anim.rvm_ratio(576, 1024, anim.RVM_DETAIL_SIDE) > anim.rvm_ratio(576, 1024) * 1.5
    assert anim.RVM_DETAIL_SIDE > anim.RVM_FAST_SIDE


def test_find_subject_reports_where_the_person_is(clip, monkeypatch):
    """A fake mask with the person in the left third, upper half: x ~ 0.17, top ~ 0, bottom ~ 0.5."""
    import numpy as np
    import rembg
    from PIL import Image

    def fake_remove(im, session=None, only_mask=False):
        w, h = im.size
        m = np.zeros((h, w), dtype=np.uint8)
        m[: h // 2, : w // 3] = 255
        return Image.fromarray(m)

    monkeypatch.setattr(rembg, "remove", fake_remove)
    monkeypatch.setattr(anim, "_rembg_session", lambda *_: object())
    s = anim.find_subject(clip, 3.0)
    assert s and abs(s["x"] - 1 / 6) < 0.03 and s["top"] < 0.03 and abs(s["bottom"] - 0.5) < 0.03
    assert s["y"] == pytest.approx(s["top"] + 0.2 * (s["bottom"] - s["top"]), abs=0.01) and s["frames"] == 5
    monkeypatch.setattr(rembg, "remove", lambda im, **k: Image.fromarray(np.zeros((im.size[1], im.size[0]), dtype=np.uint8)))
    assert anim.find_subject(clip, 3.0) is None  # nobody in the picture

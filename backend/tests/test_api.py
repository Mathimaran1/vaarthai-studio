"""End-to-end: upload -> process -> generate (demo whisper) -> sync -> export."""
import subprocess
import time

import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def wait(job_id, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        j = client.get(f"/api/jobs/{job_id}").json()
        if j["status"] in ("done", "error", "cancelled"):
            return j
        time.sleep(0.2)
    raise TimeoutError(job_id)


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    p = tmp_path_factory.mktemp("v") / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=6",
                    "-f", "lavfi", "-i", "sine=frequency=300:duration=6",
                    "-shortest", "-c:v", "libx264", "-c:a", "aac", str(p)], check=True)
    return p


def test_check():
    r = client.get("/api/system/check").json()
    assert r["ffmpeg"] is True and r["ollama"] is False


def test_rejects_bad_type(tmp_path):
    f = tmp_path / "x.webm"
    f.write_bytes(b"nope")
    r = client.post("/api/media/upload", files={"file": ("x.webm", f.open("rb"))})
    assert r.status_code == 400 and r.json()["error"]["code"] == "unsupported"


def test_full_flow(video):
    with video.open("rb") as fh:
        r = client.post("/api/media/upload", files={"file": ("clip.mp4", fh, "video/mp4")})
    assert r.status_code == 200, r.text
    up = r.json()
    assert abs(up["duration"] - 6) < 0.3 and up["width"] == 1280
    j = wait(up["jobId"])
    assert j["status"] == "done", j
    info = client.get(f"/api/media/{up['mediaId']}").json()
    assert info["previewUrl"].endswith(".mp4") and info["peaksUrl"]

    media = [{**info, "duration": up["duration"]}]
    track = [{"id": "v1", "mediaId": up["mediaId"], "trackStart": 0, "in": 0, "out": 6}]
    r = client.post("/api/captions/generate", json={
        "projectTimeline": {"media": media, "videoTrack": track},
        "options": {"language": "tanglish", "ratio": "16:9"}})
    j = wait(r.json()["jobId"])
    assert j["status"] == "done", j
    caps = j["result"]["captions"]
    assert caps and all(c["words"] for c in caps)

    r = client.post("/api/captions/sync", json={"lines": ["Vanakkam friends", "Naan content sales-la work panren"],
                                                "projectTimeline": {"media": media, "videoTrack": track}})
    assert r.status_code == 200 and r.json()["usedTranscript"] is True
    assert len(r.json()["captions"]) == 2

    project = {"id": "p1", "name": "t", "ratio": "9:16", "media": media, "videoTrack": track,
               "musicTrack": [{"id": "m1", "mediaId": up["mediaId"], "trackStart": 1, "in": 0, "out": 3, "volume": 0.3}],
               "captions": caps}
    r = client.post("/api/export", json={"project": project, "resolution": "720p", "fps": 30, "burnIn": True,
                                         "extras": {"srt": True, "txt": True}, "fileName": "my reel"})
    j = wait(r.json()["jobId"], 180)
    assert j["status"] == "done", j
    res = j["result"]
    assert res["video"].endswith("my-reel.mp4") and res["srt"] and res["txt"]
    assert (res["width"], res["height"]) == (720, 1280)
    assert client.get(res["srt"]).status_code == 200


def test_export_cancel(video):
    """TestClient runs background tasks inline, so drive the worker in a thread."""
    import threading

    from jobs import create_job, run_job
    from models import ExportRequest
    from routers.export import _export
    from services.timeline import resolve_video_clips

    with video.open("rb") as fh:
        up = client.post("/api/media/upload", files={"file": ("c.mp4", fh, "video/mp4")}).json()
    wait(up["jobId"])
    track = [{"id": f"v{i}", "mediaId": up["mediaId"], "trackStart": i * 6, "in": 0, "out": 6} for i in range(4)]
    req = ExportRequest.model_validate({"project": {"id": "p2", "name": "t", "ratio": "16:9", "media": [],
                                        "videoTrack": track, "musicTrack": [], "captions": []}, "resolution": "4K"})
    job = create_job("export")
    t = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack), []))
    t.start()
    time.sleep(1.0)
    client.delete(f"/api/jobs/{job.id}")
    t.join(30)
    assert job.status == "cancelled"

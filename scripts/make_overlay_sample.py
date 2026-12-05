"""10-second overlay sample through the real backend API:
a transparent PNG logo, an animated GIF, a green-screen MP4 with chroma key,
a WebM with alpha, and a photo with its background removed (rembg), over a main video.

    backend/.venv/bin/python scripts/make_overlay_sample.py [project.json]

Saves docs/samples/overlays.mp4 (1080×1920) and, optionally, the project JSON
(used by scripts/check-overlay-parity.mjs to compare the editor preview with the export).
Needs the backend on 127.0.0.1:8000 (npm run dev). All media is synthetic.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent))
import overlay_assets  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
API = "http://127.0.0.1:8000"
OUT = ROOT / "docs" / "samples" / "overlays.mp4"


def wait(c: httpx.Client, job_id: str, label: str = "") -> dict:
    while True:
        j = c.get(f"{API}/api/jobs/{job_id}").json()
        if label:
            print(f"\r{label}: {round(j['progress'] * 100)}% {j.get('step') or ''}        ", end="", flush=True)
        if j["status"] in ("done", "error", "cancelled"):
            if label:
                print()
            if j["status"] != "done":
                sys.exit(f"{label or 'Job'} failed: {j.get('error')}")
            return j
        time.sleep(0.4)


def upload(c: httpx.Client, p: Path) -> dict:
    with p.open("rb") as fh:
        r = c.post(f"{API}/api/media/upload", files={"file": (p.name, fh)})
    if r.status_code >= 400:
        sys.exit(r.text)
    wait(c, r.json()["jobId"])
    return c.get(f"{API}/api/media/{r.json()['mediaId']}").json()


def main_video(p: Path) -> None:
    font = str(ROOT / "backend" / "fonts" / "Inter-ExtraBold.ttf").replace(":", r"\:")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                    "-i", "gradients=s=720x1280:c0=0x1d2b53:c1=0x7e2553:c2=0x29adff:n=3:speed=0.01:r=30:d=10",
                    "-f", "lavfi", "-i", "sine=frequency=200:sample_rate=48000:duration=10",
                    "-vf", f"drawtext=fontfile='{font}':text='MAIN VIDEO':x=(w-tw)/2:y=h*0.42:fontsize=64:fontcolor=white@0.8",
                    "-af", "volume=0.1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(p)], check=True)


T = lambda x, y, w, h: {"x": x, "y": y, "w": w, "h": h, "scale": 1, "rotation": 0, "panX": 0, "panY": 0}
B = {"opacity": 1, "blend": "normal", "blur": 0}


def build_project(main: dict, logo: dict, gif: dict, gs: dict, webm: dict, cut: dict, photo: dict) -> dict:
    def lay(i, m, track, start, tr, **kw):
        return {"kind": "media", "id": i, "trackId": track, "mediaId": m["id"], "start": start, "end": 10, "in": 0,
                "out": min(m["duration"], 10 - start) if m["kind"] == "video" else 10 - start, "speed": 1, "volume": 1, "muted": True,
                "transform": tr, **B, "transIn": {"type": "dissolve", "duration": 0.4}, **kw}
    shadow = {"blur": 30, "dx": 0, "dy": 14, "color": "rgba(0,0,0,0.55)"}
    layers = [
        lay("gs", gs, "ov1", 0, T(0.3, 0.7, 0.6, 0.6),
            chroma={"on": True, "color": "#00b140", "strength": 0.4, "softness": 0.3, "spill": 0.6}, transIn=None),
        lay("webm", webm, "ov2", 0.5, T(0.27, 0.2, 0.4, 0.225)),
        lay("gif", gif, "ov3", 1.0, T(0.76, 0.19, 0.3, 0.169), loop=True, out=gif["duration"]),
        lay("cut", cut, "ov4", 2.0, T(0.73, 0.78, 0.46, 0.194), originalMediaId=photo["id"],
            mask={"shape": "rect", "shadow": shadow}),
        lay("logo", logo, "ov5", 0, T(0.5, 0.065, 0.16, 0.09), mask={"shape": "rect", "shadow": shadow}, transIn=None),
    ]
    for l in layers:
        if l.get("transIn") is None:
            l.pop("transIn")
    tracks = [{"id": f"ov{i}", "kind": "overlay", "name": f"Overlay {i}"} for i in range(5, 0, -1)]  # display order: top first
    return {
        "id": "overlay-sample", "name": "Overlay sample", "ratio": "9:16", "background": "#000000", "updatedAt": "",
        "media": [main, logo, gif, gs, webm, cut, photo], "musicTrack": [], "captions": [],
        "videoTrack": [{"id": "main", "mediaId": main["id"], "trackStart": 0, "in": 0, "out": 10}],
        "layers": layers, "layerTracks": tracks, "markers": [],
    }


def main() -> None:
    project_out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    with tempfile.TemporaryDirectory() as tmp, httpx.Client(timeout=120) as c:
        d = Path(tmp)
        print("Making synthetic media…")
        a = overlay_assets.make_all(d)
        main_video(d / "main.mp4")
        main_m, logo, gif, gs, webm, photo = (upload(c, p) for p in
                                              (d / "main.mp4", a["logo.png"], a["sticker.gif"], a["greenscreen.mp4"], a["alpha.webm"], a["product.jpg"]))
        j = wait(c, c.post(f"{API}/api/media/{photo['id']}/remove-bg").json()["jobId"], "Remove background")
        cut = j["result"]
        project = build_project(main_m, logo, gif, gs, webm, cut, photo)
        if project_out:
            project_out.write_text(json.dumps(project, indent=1))
        body = {"project": project, "resolution": "1080p", "fps": 30, "burnIn": True, "fileName": "overlays", "mode": "quality",
                "extras": {"srt": False, "txt": False}}
        r = c.post(f"{API}/api/export", json=body)
        if r.status_code >= 400:
            sys.exit(r.text)
        t0 = time.time()
        j = wait(c, r.json()["jobId"], "Exporting 1080×1920")
        src = ROOT / "data" / j["result"]["video"].removeprefix("/data/")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(src, OUT)
        info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration",
                                          "-of", "json", str(OUT)], capture_output=True, text=True, check=True).stdout)
        print(f"Saved {OUT.relative_to(ROOT)} in {time.time() - t0:.0f} s:", json.dumps(info))


if __name__ == "__main__":
    main()

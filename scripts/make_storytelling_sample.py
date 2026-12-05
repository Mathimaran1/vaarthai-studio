"""Build the 20-second storytelling sample through the real backend API.

  0 s  Hook stack (text layer)
  3 s  Ken Burns photo, full B-roll, light-leak transition in
  7 s  Split top (35%) B-roll video with a red wave divider
 12 s  Zoom blur back to the speaker
 15 s  Lower-third badge
 18 s  End card
 + auto SFX (whoosh / swoosh / pop at 40%) and two captions.

The "speaker" and B-roll are synthetic (no real people), made with FFmpeg.
Needs the backend on 127.0.0.1:8000 (npm run dev).

    backend/.venv/bin/python scripts/make_storytelling_sample.py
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

ROOT = Path(__file__).resolve().parents[1]
API = "http://127.0.0.1:8000"
OUT = ROOT / "docs" / "samples" / "storytelling.mp4"
FONT = ROOT / "backend" / "fonts" / "Inter-ExtraBold.ttf"


def ff(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-v", "error", *args], check=True)


def make_assets(d: Path) -> tuple[Path, Path, Path]:
    speaker, photo, broll = d / "speaker.mp4", d / "photo.jpg", d / "broll.mp4"
    font = str(FONT).replace(":", r"\:")
    # Speaker: dark studio wall, a simple figure, a soft "voice" tone.
    ff("-f", "lavfi", "-i", "color=c=0x23263a:s=720x1280:r=30:d=20",
       "-f", "lavfi", "-i", "sine=frequency=180:sample_rate=48000:duration=20",
       "-filter_complex",
       "[0:v]drawbox=x=0:y=0:w=720:h=1280:color=0x2e3350@1:t=fill,"
       "drawbox=x=40:y=60:w=640:h=520:color=0x3b4262@1:t=fill,"
       "drawbox=x=250:y=520:w=220:h=240:color=0xd9a77c@1:t=fill,"
       "drawbox=x=150:y=760:w=420:h=520:color=0x1f6f5c@1:t=fill,"
       f"drawtext=fontfile='{font}':text='SPEAKER':x=(w-tw)/2:y=1180:fontsize=44:fontcolor=white@0.5[v];"
       "[1:a]volume=0.15,tremolo=f=3:d=0.7[a]",
       "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(speaker))
    # Photo for the Ken Burns move.
    ff("-f", "lavfi", "-i", "gradients=s=1600x1000:c0=0xff7a3d:c1=0x5b2a86:c2=0x1aa6b7:n=3:seed=7:d=1",
       "-vf", f"drawtext=fontfile='{font}':text='CHENNAI MARKET':x=(w-tw)/2:y=h*0.72:fontsize=90:fontcolor=white:borderw=4:bordercolor=black@0.5",
       "-frames:v", "1", str(photo))
    # B-roll video for the split-top layout.
    ff("-f", "lavfi", "-i", "gradients=s=1080x720:c0=0x0f9d58:c1=0xf4b400:c2=0x4285f4:n=3:speed=0.03:r=30:d=6",
       "-vf", f"drawtext=fontfile='{font}':text='B-ROLL':x=(w-tw)/2:y=(h-th)/2:fontsize=110:fontcolor=white:borderw=5:bordercolor=black@0.4",
       "-c:v", "libx264", "-pix_fmt", "yuv420p", str(broll))
    return speaker, photo, broll


def upload(c: httpx.Client, path: Path) -> dict:
    with path.open("rb") as fh:
        r = c.post(f"{API}/api/media/upload", files={"file": (path.name, fh)})
    r.raise_for_status()
    res = r.json()
    wait(c, res["jobId"])
    return res


def wait(c: httpx.Client, job_id: str, label: str = "") -> dict:
    while True:
        j = c.get(f"{API}/api/jobs/{job_id}").json()
        if label:
            print(f"\r{label}: {round(j['progress'] * 100)}% {j.get('step', '')}      ", end="", flush=True)
        if j["status"] in ("done", "error", "cancelled"):
            if label:
                print()
            if j["status"] != "done":
                sys.exit(f"Job failed: {j.get('error')}")
            return j
        time.sleep(0.5)


T = lambda x, y, w, h, scale=1.0: {"x": x, "y": y, "w": w, "h": h, "scale": scale, "rotation": 0, "panX": 0, "panY": 0}
BASE = {"opacity": 1, "blend": "normal", "blur": 0}


def project(speaker: dict, photo: dict, broll: dict) -> dict:
    wave = {"side": "bottom", "type": "wave", "color": "#e3191b", "thickness": 10, "amplitude": 14, "wavelength": 180}
    layers = [
        {"kind": "text", "id": "hook", "trackId": "text1", "start": 0, "end": 3, "template": "hook", **BASE, "transform": T(0.5, 0.24, 1, 1),
         "data": {"l1": "Nobody tells you", "l2": "THIS SECRET", "l3": "about growing on Instagram"}, "transOut": {"type": "flash", "duration": 0.3}},
        {"kind": "media", "id": "photo", "trackId": "ov1", "mediaId": photo["mediaId"], "start": 3, "end": 7, "in": 0, "out": 4, "speed": 1, "volume": 0,
         **BASE, "transform": T(0.5, 0.5, 1, 1), "transIn": {"type": "lightleak", "duration": 0.5},
         "keyframes": {"scale": [{"t": 0, "v": 1, "ease": "linear"}, {"t": 4, "v": 1.18, "ease": "linear"}],
                       "panX": [{"t": 0, "v": -0.3, "ease": "linear"}, {"t": 4, "v": 0.3, "ease": "linear"}]}},
        {"kind": "media", "id": "split", "trackId": "ov1", "mediaId": broll["mediaId"], "start": 7, "end": 12, "in": 0, "out": 5, "speed": 1, "volume": 0,
         **BASE, "transform": T(0.5, 0.175, 1, 0.35), "mask": {"shape": "rect", "edge": wave}, "transIn": {"type": "whipleft", "duration": 0.3},
         "transOut": {"type": "zoomin", "duration": 0.4}},
        {"kind": "text", "id": "lower", "trackId": "text1", "start": 15, "end": 18, "template": "lowerthird", **BASE, "transform": T(0.5, 0.8, 1, 1),
         "data": {"handle": "@vaarthai.studio", "subtitle": "Tanglish captions · Chennai", "logo": ""}},
        {"kind": "text", "id": "end", "trackId": "text1", "start": 18, "end": 20, "template": "endcard", **BASE, "transform": T(0.5, 0.5, 1, 1),
         "data": {"handle": "@vaarthai.studio", "cta": "Follow", "bg": "#000000", "button": "#e3191b", "text": "#ffffff"},
         "transIn": {"type": "dissolve", "duration": 0.3}},
        # Auto SFX at 40%.
        {"kind": "sfx", "id": "s1", "trackId": "sfx1", "start": 0.0, "end": 0.18, "sfx": "pop", "volume": 0.4, "auto": "auto"},
        {"kind": "sfx", "id": "s2", "trackId": "sfx1", "start": 2.85, "end": 3.65, "sfx": "whoosh", "volume": 0.4, "auto": "auto"},
        {"kind": "sfx", "id": "s3", "trackId": "sfx1", "start": 6.85, "end": 7.3, "sfx": "swoosh", "volume": 0.4, "auto": "auto"},
        {"kind": "sfx", "id": "s4", "trackId": "sfx1", "start": 11.6, "end": 12.4, "sfx": "whoosh", "volume": 0.4, "auto": "auto"},
        {"kind": "sfx", "id": "s5", "trackId": "sfx1", "start": 15.0, "end": 15.18, "sfx": "pop", "volume": 0.4, "auto": "auto"},
        {"kind": "sfx", "id": "s6", "trackId": "sfx1", "start": 18.0, "end": 18.4, "sfx": "ding", "volume": 0.4, "auto": "auto"},
    ]
    style = {"font": "Anton", "size": 72, "color": "#ffffff", "highlightColor": "#ffd60a", "stroke": "#000000", "strokeWidth": 6,
             "align": "center", "animation": "pop", "wordHighlight": False, "preset": "Bold"}
    cap = lambda i, s, e, t: {"id": f"c{i}", "text": t, "start": s, "end": e, "x": 0.5, "y": 0.62, "maxWidth": 0.86, "script": "tanglish", "style": style}
    return {
        "id": "storytelling-sample", "name": "Storytelling sample", "ratio": "9:16", "media": [], "musicTrack": [],
        "videoTrack": [{"id": "main", "mediaId": speaker["mediaId"], "trackStart": 0, "in": 0, "out": 20}],
        "captions": [cap(1, 12.5, 14.6, "Indha tip romba simple"), cap(2, 15.2, 17.8, "Daily post pannunga")],
        "layers": layers,
        "layerTracks": [{"id": "text1", "kind": "text", "name": "Text 1"}, {"id": "ov1", "kind": "overlay", "name": "Overlay 1"},
                        {"id": "sfx1", "kind": "sfx", "name": "Sound effects"}],
    }


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp, httpx.Client(timeout=60) as c:
        print("Making synthetic speaker, photo and B-roll…")
        sp, ph, br = make_assets(Path(tmp))
        speaker, photo, broll = upload(c, sp), upload(c, ph), upload(c, br)
        body = {"project": project(speaker, photo, broll), "resolution": "1080p", "fps": 30, "burnIn": True, "fileName": "storytelling",
                "mode": "quality", "extras": {"srt": False, "txt": False}}
        r = c.post(f"{API}/api/export", json=body)
        if r.status_code >= 400:
            sys.exit(r.text)
        t0 = time.time()
        j = wait(c, r.json()["jobId"], "Exporting 1080×1920")
        src = ROOT / "data" / j["result"]["video"].removeprefix("/data/")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(src, OUT)
        info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", str(OUT)],
                                         capture_output=True, text=True, check=True).stdout)
        print(f"Saved {OUT.relative_to(ROOT)} in {time.time() - t0:.0f} s:", json.dumps(info))


if __name__ == "__main__":
    main()

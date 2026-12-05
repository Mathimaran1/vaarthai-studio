"""Contact sheet of all caption styles (20 simple + 9 premium) -> docs/style-review/sheet.png

Every style is exported through the real export pipeline (premium styles through the shared Node canvas renderer,
simple styles through libass) on the same 9:16 frame with the sample text "Naan work pannitten" and the word
"work" highlighted, then one frame is taken. Nothing in the app is changed.

Usage (from the repo root):
  backend/.venv/bin/python scripts/style_sheet.py                      # sheet.png: flat backdrop, full 9:16 tiles, 4 columns
  backend/.venv/bin/python scripts/style_sheet.py VIDEO [SECONDS]      # sheet2.png: a real frame of VIDEO as backdrop,
                                                                       # landscape crop around the caption, 3 columns
"""
import json, os, re, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
from fastapi.testclient import TestClient  # noqa: E402
from config import EXPORTS_DIR  # noqa: E402
from jobs import create_job, run_job  # noqa: E402
from main import app  # noqa: E402
from models import ExportRequest  # noqa: E402
from routers.export import _export  # noqa: E402
from services.timeline import resolve_music_clips, resolve_video_clips  # noqa: E402

TEXT = "Naan work pannitten"
WORDS = [("Naan", 0.2, 0.7), ("work", 0.7, 1.4), ("pannitten", 1.4, 2.1)]
T_SAMPLE = 1.0  # "work" is the active word
REAL = len(sys.argv) > 1
COLS, TILE_W, GAP, LABEL_H = (3, 640, 12, 34) if REAL else (4, 440, 12, 34)
OUT = ROOT / "docs" / "style-review" / ("sheet4.png" if REAL else "sheet.png")
CAP_Y = 0.62  # default caption height in a 9:16 project
CROP_H = 460  # landscape band (of the 1280 px frame) kept around the caption

client = TestClient(app)


def simple_presets() -> dict:
    src = (ROOT / "frontend/src/lib/presets.ts").read_text()
    body = src.split("export const BUILTIN_PRESETS")[1].split("export const PRESET_TAGS")[0]
    out = {}
    for m in re.finditer(r"^\s*(?:'([^']+)'|([A-Za-z]+)): make\('[^']+', \{(.*)\}\),\s*$", body, re.M):
        name = m.group(1) or m.group(2)
        st = {"align": "center", "lineSpacing": 1.15, "wordHighlight": True, "stroke": "#000000", "strokeWidth": 5, "preset": name}
        for k, v in re.findall(r"(\w+): ('[^']*'|[\d.]+|true|false)", m.group(3)):
            st[k] = True if v == "true" else False if v == "false" else float(v) if re.fullmatch(r"[\d.]+", v) else v.strip("'")
        if isinstance(st.get("size"), float):
            st["size"] = int(st["size"])
        out[name] = st
    return out


def premium_presets() -> dict:
    js = "import('%s').then(m=>console.log(JSON.stringify(m.PREMIUM_PRESETS)))" % (ROOT / "shared/premiumPresets.ts")
    out = subprocess.run(["node", "-e", js], capture_output=True, text=True, cwd=ROOT / "render", check=True).stdout
    return {p["id"]: p for p in json.loads(out)}


def main():
    tmp = Path(tempfile.mkdtemp())
    bg = tmp / "bg.mp4"
    if REAL:
        # One real frame of the given video, held for 3 s as the backdrop (scaled/padded to 720x1280 like the editor does).
        still = tmp / "still.png"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", sys.argv[2] if len(sys.argv) > 2 else "5", "-i", sys.argv[1], "-frames:v", "1", str(still)], check=True)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", "30", "-t", "3", "-i", str(still), "-f", "lavfi", "-i", "sine=duration=3",
                        "-vf", "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,format=yuv420p", "-shortest",
                        "-c:v", "libx264", "-c:a", "aac", str(bg)], check=True)
    else:
        # Neutral two-tone backdrop so light and dark styles are both readable.
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "gradients=s=720x1280:c0=0x4a5568:c1=0x1a202c:x0=0:y0=0:x1=0:y1=1280:r=30:d=3",
                        "-f", "lavfi", "-i", "sine=duration=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(bg)], check=True)
    with bg.open("rb") as fh:
        up = client.post("/api/media/upload", files={"file": ("bg.mp4", fh, "video/mp4")}).json()
    for _ in range(100):
        if client.get(f"/api/jobs/{up['jobId']}").json()["status"] in ("done", "error"):
            break
        time.sleep(0.3)

    styles = [(f"{n}", st) for n, st in simple_presets().items()]
    styles += [(f"{p['name']} (premium)", {"premium": p, "wordHighlight": True, "align": "center", "size": 54}) for p in premium_presets().values()]

    tiles = []
    for label, style in styles:
        words = [{"text": t, "start": s, "end": e} for t, s, e in WORDS]
        cap = {"id": "a", "text": TEXT, "start": 0.0, "end": 2.6, "x": 0.5, "y": CAP_Y if REAL else 0.5, "maxWidth": 0.86, "words": words,
               "script": "tanglish", "style": style}
        project = {"id": "sheet", "name": "sheet", "ratio": "9:16", "media": [], "musicTrack": [], "captions": [cap],
                   "videoTrack": [{"id": "v", "mediaId": up["mediaId"], "trackStart": 0, "in": 0, "out": 3}]}
        req = ExportRequest.model_validate({"project": project, "resolution": "720p", "fps": 30, "mode": "quality"})
        job = create_job("export")
        th = threading.Thread(target=run_job, args=(job, _export, req, resolve_video_clips(req.project.videoTrack), resolve_music_clips([])))
        th.start()
        th.join(240)
        assert job.status == "done", (label, job.error)
        video = EXPORTS_DIR / job.result["video"].split("/data/exports/")[1]
        png = tmp / f"{len(tiles)}.png"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(T_SAMPLE), "-i", str(video), "-frames:v", "1", str(png)], check=True)
        im = Image.open(png).convert("RGB")
        if REAL:  # landscape crop around the caption
            cy = int(CAP_Y * im.height)
            im = im.crop((0, max(0, min(im.height - CROP_H, cy - CROP_H // 2)), im.width, max(0, min(im.height - CROP_H, cy - CROP_H // 2)) + CROP_H))
            im = im.resize((TILE_W, int(TILE_W * CROP_H / im.width)), Image.LANCZOS)
        else:
            im = im.resize((TILE_W, int(TILE_W * 16 / 9)), Image.LANCZOS)
        tiles.append((label, im))
        shutil.rmtree(video.parent, ignore_errors=True)
        print("rendered", label, flush=True)

    th_ = tiles[0][1].height
    rows = -(-len(tiles) // COLS)
    W = COLS * TILE_W + (COLS + 1) * GAP
    H = rows * (th_ + LABEL_H) + (rows + 1) * GAP
    sheet = Image.new("RGB", (W, H), (18, 18, 22))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(str(ROOT / "backend/fonts/Inter.ttf"), 20)
    for i, (label, im) in enumerate(tiles):
        r, c = divmod(i, COLS)
        x = GAP + c * (TILE_W + GAP)
        y = GAP + r * (th_ + LABEL_H + GAP)
        sheet.paste(im, (x, y))
        tw = d.textlength(label, font=font)
        d.text((x + (TILE_W - tw) / 2, y + th_ + 6), label, fill=(235, 235, 240), font=font)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    assert sheet.width < 2000
    shutil.rmtree(tmp, ignore_errors=True)
    print(OUT, sheet.size)


if __name__ == "__main__":
    main()

"""Import your own font: name/weight read from the file, variable fonts frozen,
libass finds it for export, delete works. Cleans up after itself."""
import io
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient
from fontTools.ttLib import TTFont

from config import FONTS_DIR
from main import app
from services import fonts as reg
from services.ffmpeg_service import fontconfig_env

client = TestClient(app)
ROOT = Path(__file__).resolve().parent.parent.parent


def renamed(src: Path, family: str) -> bytes:
    f = TTFont(src)
    for rec in f["name"].names:
        if rec.nameID in (1, 4, 16):
            rec.string = family
        elif rec.nameID == 6:
            rec.string = family.replace(" ", "")
    buf = io.BytesIO()
    f.save(buf)
    return buf.getvalue()


def test_import_static_and_variable_font(tmp_path):
    static = renamed(FONTS_DIR / "Righteous-Regular.ttf", "VS Test Sans")
    var = renamed(ROOT / "frontend/public/ui-fonts/InterVariable.ttf", "VS Test Var")
    try:
        r = client.post("/api/fonts/upload", files={"file": ("mine.ttf", static, "font/ttf")})
        assert r.status_code == 200, r.text
        item = r.json()
        assert item["family"] == "VS Test Sans" and item["weight"] == 400 and (FONTS_DIR / item["file"]).exists()
        assert "VS Test Sans" in reg.FONTS and reg.libass_ratio("VS Test Sans") > 1

        r = client.post("/api/fonts/upload", files={"file": ("var.ttf", var, "font/ttf")})
        v = r.json()
        assert v["weight"] == 700 and "fvar" not in TTFont(FONTS_DIR / v["file"])  # frozen to one weight

        # libass (export) picks the uploaded file by family name.
        ass = tmp_path / "t.ass"
        ass.write_text("[Script Info]\nScriptType: v4.00+\nPlayResX: 400\nPlayResY: 200\n\n[V4+ Styles]\n"
                       "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
                       "Style: A,VS Test Sans,40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1\n\n[Events]\n"
                       "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:01.00,A,,0,0,0,,Naan work\n")
        err = subprocess.run(["ffmpeg", "-hide_banner", "-v", "verbose", "-f", "lavfi", "-i", "color=black:s=400x200:d=1",
                              "-vf", f"ass={ass}", "-frames:v", "1", "-f", "null", "-"],
                             capture_output=True, text=True, env=fontconfig_env()).stderr
        assert item["file"] in err, [l for l in err.splitlines() if "fontselect" in l]

        assert {f["family"] for f in client.get("/api/fonts/user").json()} >= {"VS Test Sans", "VS Test Var"}
        assert client.post("/api/fonts/upload", files={"file": ("x.ttf", renamed(FONTS_DIR / "Anton-Regular.ttf", "Anton"), "font/ttf")}).json()["error"]["code"] == "font_exists"
        assert client.post("/api/fonts/upload", files={"file": ("x.woff", b"nope", "font/woff")}).json()["error"]["code"] == "font_type"
    finally:
        for fam in ("VS Test Sans", "VS Test Var"):
            client.delete(f"/api/fonts/user/{fam}")
    assert "VS Test Sans" not in reg.FONTS and not list(FONTS_DIR.glob("user-VS-Test*"))

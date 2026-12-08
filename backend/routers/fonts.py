"""Import your own caption fonts (.ttf / .otf).

The uploaded file is checked with fontTools, its real family name and weight
are read from the file, variable fonts are frozen to one bold static weight
(so libass and the browser render the same outlines), and the result is saved
in backend/fonts next to the built-in fonts, so exports find it too.
"""
from __future__ import annotations

import io
import re
import uuid

from fastapi import APIRouter, File, HTTPException, UploadFile

from config import FONTS_DIR
from jobs import FriendlyError
from services import fonts as font_registry
from services import system_fonts
from fastapi.responses import FileResponse

router = APIRouter(prefix="/api/fonts", tags=["fonts"])

MAX_FONT_BYTES = 20 * 1024 * 1024


def _family_and_weight(font) -> tuple[str, int]:
    name = font["name"]
    family = (name.getDebugName(16) or name.getDebugName(1) or "").strip()
    weight = int(getattr(font.get("OS/2"), "usWeightClass", 400) or 400)
    return family, weight


@router.get("/system")
def list_system_fonts():
    """System fonts present on this computer (never bundled). keys match shared/systemFonts.ts."""
    return {"fonts": sorted(system_fonts.found())}


@router.get("/system/file/{key}")
def system_font_file(key: str):
    path = system_fonts.found().get(key)
    if not path:
        raise HTTPException(404, "Font not installed on this computer")
    return FileResponse(path)


@router.get("/user")
def list_user_fonts():
    return font_registry.load_user_fonts()


@router.post("/upload")
async def upload_font(file: UploadFile = File(...)):
    try:
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
    except ImportError as e:  # pragma: no cover
        raise FriendlyError("fonttools_missing", "Font import needs fontTools. Run npm run setup again.") from e

    name = file.filename or "font.ttf"
    ext = name.rsplit(".", 1)[-1].lower()
    if ext not in ("ttf", "otf"):
        raise FriendlyError("font_type", "Please choose a .ttf or .otf font file (not .woff or .zip).")
    data = await file.read(MAX_FONT_BYTES + 1)
    if len(data) > MAX_FONT_BYTES:
        raise FriendlyError("font_size", "This font file is over 20 MB.")
    try:
        font = TTFont(io.BytesIO(data))
        family, weight = _family_and_weight(font)
        cmap = font.getBestCmap() or {}
    except Exception as e:  # noqa: BLE001
        raise FriendlyError("font_invalid", "We could not read this font file. Is it a real .ttf/.otf?") from e
    if not family:
        raise FriendlyError("font_invalid", "This font file has no name inside it.")
    if not any(ord(c) in cmap for c in "aAeE"):
        raise FriendlyError("font_latin", f"“{family}” has no English letters, so it can't show Tanglish captions.")
    if family in font_registry.BUILTIN:
        raise FriendlyError("font_exists", f"“{family}” is already one of the built-in fonts.")

    # Variable font: freeze one bold-ish weight so preview and export match.
    if "fvar" in font:
        axes = {}
        for a in font["fvar"].axes:
            if a.axisTag == "wght":
                axes["wght"] = max(a.minValue, min(a.maxValue, 700))
            else:
                axes[a.axisTag] = a.defaultValue
        font = instancer.instantiateVariableFont(font, axes, updateFontNames=True)
        weight = int(axes.get("wght", weight))
        font["OS/2"].usWeightClass = weight

    safe = re.sub(r"[^A-Za-z0-9]+", "-", family).strip("-") or "font"
    fname = f"user-{safe}-{uuid.uuid4().hex[:6]}.{ 'otf' if font.sfntVersion == 'OTTO' else 'ttf'}"
    font.save(FONTS_DIR / fname)

    items = [i for i in font_registry.load_user_fonts() if i["family"] != family]
    for old in font_registry.load_user_fonts():
        if old["family"] == family:
            (FONTS_DIR / old["file"]).unlink(missing_ok=True)  # replace an earlier import of the same font
    item = {"family": family, "file": fname, "weight": weight, "tamil": 0x0B95 in cmap}
    font_registry.save_user_fonts(items + [item])
    return item


@router.delete("/user/{family}")
def delete_user_font(family: str):
    items = font_registry.load_user_fonts()
    hit = next((i for i in items if i["family"] == family), None)
    if not hit:
        raise HTTPException(404, "Font not found")
    (FONTS_DIR / hit["file"]).unlink(missing_ok=True)
    font_registry.save_user_fonts([i for i in items if i["family"] != family])
    return {"ok": True}

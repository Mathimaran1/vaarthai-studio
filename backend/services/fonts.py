"""Caption font registry + metrics (shared by the ASS builder).

Every caption font is one static file in backend/fonts (variable fonts are
frozen to a heavy instance by scripts/fetch_fonts.py), so the browser preview
and libass render the exact same outlines. Keep in sync with
frontend/src/lib/fonts.ts.
"""
from __future__ import annotations

import re
import struct
from functools import lru_cache
from typing import Optional

from config import FONTS_DIR

# family -> (file, weight of that file, has Tamil glyphs)
FONTS: dict[str, tuple[str, int, bool]] = {
    "Poppins": ("Poppins-ExtraBold.ttf", 800, False),
    "Montserrat": ("Montserrat-ExtraBold.ttf", 800, False),
    "Inter": ("Inter-ExtraBold.ttf", 800, False),
    "Rubik": ("Rubik-ExtraBold.ttf", 800, False),
    "Archivo Black": ("ArchivoBlack-Regular.ttf", 400, False),
    "Montserrat Black Italic": ("MontserratBlackItalic.ttf", 400, False),
    "Poppins Black Italic": ("PoppinsBlackItalic.ttf", 400, False),
    "Anton": ("Anton-Regular.ttf", 400, False),
    "Bebas Neue": ("BebasNeue-Regular.ttf", 400, False),
    "Oswald": ("Oswald-Bold.ttf", 700, False),
    "Bangers": ("Bangers-Regular.ttf", 400, False),
    "Luckiest Guy": ("LuckiestGuy-Regular.ttf", 400, False),
    "Lilita One": ("LilitaOne-Regular.ttf", 400, False),
    "Righteous": ("Righteous-Regular.ttf", 400, False),
    "Permanent Marker": ("PermanentMarker-Regular.ttf", 400, False),
    "Pacifico": ("Pacifico-Regular.ttf", 400, False),
    "Kaushan Script": ("KaushanScript-Regular.ttf", 400, False),
    "Mukta Malar": ("MuktaMalar-ExtraBold.ttf", 800, True),
    "Hind Madurai": ("HindMadurai-Bold.ttf", 700, True),
    "Baloo Thambi 2": ("BalooThambi2-ExtraBold.ttf", 800, True),
    "Catamaran": ("Catamaran-ExtraBold.ttf", 800, True),
    "Tinos": ("Tinos-Regular.ttf", 400, False),
    "Tinos Italic": ("Tinos-Italic.ttf", 400, False),
    "Gelasio": ("Gelasio-Regular.ttf", 400, False),
}


def _add_system_fonts() -> None:
    """Times New Roman / Impact when installed (absolute path, read in place, never copied)."""
    from services.system_fonts import found

    sys_files = found()
    for key, fam in (("Times New Roman 400", "Times New Roman"), ("Impact 400", "Impact")):
        if key in sys_files:
            FONTS[fam] = (sys_files[key], 400, False)


_add_system_fonts()
BUILTIN = set(FONTS)
USER_REGISTRY = FONTS_DIR / "user-fonts.json"


def load_user_fonts() -> list[dict]:
    """Fonts the user imported: [{family, file, weight, tamil}] (also merged into FONTS)."""
    import json

    if not USER_REGISTRY.exists():
        return []
    try:
        items = json.loads(USER_REGISTRY.read_text())
    except ValueError:
        return []
    for it in items:
        if (FONTS_DIR / it["file"]).exists():
            FONTS[it["family"]] = (it["file"], int(it["weight"]), bool(it["tamil"]))
    return [it for it in items if (FONTS_DIR / it["file"]).exists()]


def save_user_fonts(items: list[dict]) -> None:
    import json

    USER_REGISTRY.write_text(json.dumps(items, indent=2, ensure_ascii=False))
    for fam in [f for f in FONTS if f not in BUILTIN]:
        if fam not in {i["family"] for i in items}:
            del FONTS[fam]
    load_user_fonts()
    libass_ratio.cache_clear()
    _advances.cache_clear()


TAMIL_FALLBACK = "Mukta Malar"
TAMIL_RE = re.compile(r"[஀-௿]")


def weight(font: str) -> int:
    return FONTS.get(font, ("", 700, False))[1]


def has_tamil(font: str) -> bool:
    return FONTS.get(font, ("", 0, False))[2]


@lru_cache(maxsize=None)
def libass_ratio(font: str) -> float:
    """(winAscent + winDescent) / unitsPerEm: libass Fontsize per CSS em."""
    try:
        b = (FONTS_DIR / FONTS[font][0]).read_bytes()
        n = struct.unpack(">H", b[4:6])[0]
        tables = {}
        for i in range(n):
            tag, _cs, off, _ln = struct.unpack(">4sIII", b[12 + 16 * i: 28 + 16 * i])
            tables[tag] = off
        upm = struct.unpack(">H", b[tables[b"head"] + 18: tables[b"head"] + 20])[0]
        win_asc, win_desc = struct.unpack(">HH", b[tables[b"OS/2"] + 74: tables[b"OS/2"] + 78])
        return (win_asc + win_desc) / upm
    except Exception:  # noqa: BLE001 - unknown font / file missing
        return 1.4


@lru_cache(maxsize=None)
def _advances(font: str) -> Optional[tuple[dict, dict, int]]:
    """(cmap, hmtx widths, unitsPerEm) via fontTools, or None if unavailable."""
    try:
        from fontTools.ttLib import TTFont

        f = TTFont(FONTS_DIR / FONTS[font][0], lazy=True)
        return f.getBestCmap(), {k: v[0] for k, v in f["hmtx"].metrics.items()}, f["head"].unitsPerEm
    except Exception:  # noqa: BLE001
        return None


def text_width_em(font: str, text: str) -> float:
    """Advance width of `text` in em (Tamil glyphs measured in the fallback font)."""
    data = _advances(font)
    if data is None:
        return len(text) * 0.55
    cmap, widths, upm = data
    total = 0.0
    for ch in text:
        g = cmap.get(ord(ch))
        if g is None and TAMIL_RE.match(ch) and font != TAMIL_FALLBACK:
            total += text_width_em(TAMIL_FALLBACK, ch)
        elif g is None:
            total += 0.55
        else:
            total += widths.get(g, upm * 0.55) / upm
    return total


# Register imported fonts at startup.
load_user_fonts()

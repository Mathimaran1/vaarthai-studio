"""Fonts for the premium canvas renderer (shared/captionRenderer.ts).

Each weight is ONE static file registered under its own family name
(e.g. "VSP Montserrat 900"), so the browser (FontFace) and Node
(@napi-rs/canvas GlobalFonts) can never pick a different weight or fake bold.
Writes assets/fonts/*.ttf + assets/fonts/manifest.json. Safe to re-run.
"""
import io
import json
import sys
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "fonts"
OUT.mkdir(parents=True, exist_ok=True)
G = "https://github.com/google/fonts/raw/main/"

# (family alias, source url, weight to freeze or None for static, italic)
FONTS = [
    ("VSP Montserrat 800", G + "ofl/montserrat/Montserrat%5Bwght%5D.ttf", 800, False),
    ("VSP Montserrat 900", G + "ofl/montserrat/Montserrat%5Bwght%5D.ttf", 900, False),
    ("VSP Poppins 600", G + "ofl/poppins/Poppins-SemiBold.ttf", None, False),
    ("VSP Poppins 700", G + "ofl/poppins/Poppins-Bold.ttf", None, False),
    ("VSP Poppins 800", G + "ofl/poppins/Poppins-ExtraBold.ttf", None, False),
    # Heavy italics for "viral reel" captions (closest free match to Gilroy / Proxima Black Italic)
    ("VSP Montserrat 800i", G + "ofl/montserrat/Montserrat-Italic%5Bwght%5D.ttf", 800, True),
    ("VSP Montserrat 900i", G + "ofl/montserrat/Montserrat-Italic%5Bwght%5D.ttf", 900, True),
    ("VSP Poppins 900i", G + "ofl/poppins/Poppins-BlackItalic.ttf", None, True),
    ("VSP Anton 400", G + "ofl/anton/Anton-Regular.ttf", None, False),
    ("VSP Bebas Neue 400", G + "ofl/bebasneue/BebasNeue-Regular.ttf", None, False),
    ("VSP Instrument Serif 400i", G + "ofl/instrumentserif/InstrumentSerif-Italic.ttf", None, True),
    ("VSP Archivo Black 400", G + "ofl/archivoblack/ArchivoBlack-Regular.ttf", None, False),
    ("VSP Inter 500", G + "ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf", 500, False),
    ("VSP Inter 600", G + "ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf", 600, False),
    ("VSP Inter 700", G + "ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf", 700, False),
    ("VSP Tinos 400", G + "ofl/tinos/Tinos-Regular.ttf", None, False),
    ("VSP Tinos 400i", G + "ofl/tinos/Tinos-Italic.ttf", None, True),
    ("VSP Tinos 700", G + "ofl/tinos/Tinos-Bold.ttf", None, False),
    ("VSP Tinos 700i", G + "ofl/tinos/Tinos-BoldItalic.ttf", None, True),
    ("VSP Gelasio 400", G + "ofl/gelasio/Gelasio%5Bwght%5D.ttf", 400, False),
    # Reel caption packs: typewriter, wide display, handwriting, dripping, marker
    ("VSP Special Elite 400", G + "apache/specialelite/SpecialElite-Regular.ttf", None, False),
    ("VSP Unbounded 900", G + "ofl/unbounded/Unbounded%5Bwght%5D.ttf", 900, False),
    ("VSP Caveat 700", G + "ofl/caveat/Caveat%5Bwght%5D.ttf", 700, False),
    ("VSP Nosifer 400", G + "ofl/nosifer/Nosifer-Regular.ttf", None, False),
    ("VSP Patrick Hand 400", G + "ofl/patrickhand/PatrickHand-Regular.ttf", None, False),
    ("VSP Great Vibes 400", G + "ofl/greatvibes/GreatVibes-Regular.ttf", None, False),
    ("VSP Playfair Display 700", G + "ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf", 700, False),
    ("VSP Playfair Display 700i", G + "ofl/playfairdisplay/PlayfairDisplay-Italic%5Bwght%5D.ttf", 700, True),
    ("VSP Russo One 400", G + "ofl/russoone/RussoOne-Regular.ttf", None, False),
    ("VSP Noto Sans Tamil 700", G + "ofl/notosanstamil/NotoSansTamil%5Bwdth%2Cwght%5D.ttf", 700, False),
]

_cache: dict[str, bytes] = {}


def fetch(url: str) -> bytes:
    if url not in _cache:
        with urllib.request.urlopen(url, timeout=120) as r:
            _cache[url] = r.read()
    return _cache[url]


manifest = []
ok = True
for family, url, wght, italic in FONTS:
    fname = family.replace("VSP ", "").replace(" ", "-") + ".ttf"
    dst = OUT / fname
    if not dst.exists():
        try:
            font = TTFont(io.BytesIO(fetch(url)))
            if wght is not None and "fvar" in font:
                axes = {a.axisTag: (wght if a.axisTag == "wght" else a.defaultValue) for a in font["fvar"].axes}
                font = instancer.instantiateVariableFont(font, axes, updateFontNames=True)
            # Rename so each file is its own family (no weight matching needed anywhere).
            for rec in font["name"].names:
                if rec.nameID in (1, 4, 16):
                    rec.string = family
                elif rec.nameID == 2:
                    rec.string = "Regular"
                elif rec.nameID == 17:
                    rec.string = "Regular"
                elif rec.nameID == 6:
                    rec.string = family.replace(" ", "")
            font["OS/2"].usWeightClass = 400
            font["OS/2"].fsSelection = (font["OS/2"].fsSelection & ~0b1100001) | 0b1000000  # REGULAR, not italic/bold
            font["head"].macStyle = 0
            font.save(dst)
            print("made ", fname)
        except Exception as e:  # noqa: BLE001
            ok = False
            print("fail ", fname, e, file=sys.stderr)
            continue
    manifest.append({"family": family, "file": fname, "italic": italic})

(OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
print(f"{len(manifest)} fonts in {OUT}")
sys.exit(0 if ok else 1)

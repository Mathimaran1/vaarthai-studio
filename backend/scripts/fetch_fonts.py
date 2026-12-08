"""Download the free Google Fonts used for captions (OFL licensed) into
backend/fonts so libass (export) and the browser preview use the same files.
Run once: `python scripts/fetch_fonts.py`. Safe to re-run."""
import sys
import urllib.request
from pathlib import Path

FONTS = {
    "Poppins-ExtraBold.ttf": "https://github.com/google/fonts/raw/main/ofl/poppins/Poppins-ExtraBold.ttf",
    "Anton-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/anton/Anton-Regular.ttf",
    "Montserrat.ttf": "https://github.com/google/fonts/raw/main/ofl/montserrat/Montserrat%5Bwght%5D.ttf",
    "Inter.ttf": "https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf",
    # Display fonts (single weight, so preview and export render identically)
    "BebasNeue-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/bebasneue/BebasNeue-Regular.ttf",
    "ArchivoBlack-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/archivoblack/ArchivoBlack-Regular.ttf",
    "Bangers-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/bangers/Bangers-Regular.ttf",
    "LuckiestGuy-Regular.ttf": "https://github.com/google/fonts/raw/main/apache/luckiestguy/LuckiestGuy-Regular.ttf",
    "PermanentMarker-Regular.ttf": "https://github.com/google/fonts/raw/main/apache/permanentmarker/PermanentMarker-Regular.ttf",
    "LilitaOne-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/lilitaone/LilitaOne-Regular.ttf",
    "Righteous-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/righteous/Righteous-Regular.ttf",
    "Pacifico-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/pacifico/Pacifico-Regular.ttf",
    "KaushanScript-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/kaushanscript/KaushanScript-Regular.ttf",
    "Oswald.ttf": "https://github.com/google/fonts/raw/main/ofl/oswald/Oswald%5Bwght%5D.ttf",
    "Rubik.ttf": "https://github.com/google/fonts/raw/main/ofl/rubik/Rubik%5Bwght%5D.ttf",
    # Tamil script fonts (also contain Latin, so Tanglish works too)
    "MuktaMalar-ExtraBold.ttf": "https://github.com/google/fonts/raw/main/ofl/muktamalar/MuktaMalar-ExtraBold.ttf",
    "HindMadurai-Bold.ttf": "https://github.com/google/fonts/raw/main/ofl/hindmadurai/HindMadurai-Bold.ttf",
    "BalooThambi2.ttf": "https://github.com/google/fonts/raw/main/ofl/baloothambi2/BalooThambi2%5Bwght%5D.ttf",
    "Catamaran.ttf": "https://github.com/google/fonts/raw/main/ofl/catamaran/Catamaran%5Bwght%5D.ttf",
    # Serif fonts for "Story" stacked captions
    "Tinos-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/tinos/Tinos-Regular.ttf",
    "Gelasio.ttf": "https://github.com/google/fonts/raw/main/ofl/gelasio/Gelasio%5Bwght%5D.ttf",
}

# Licence texts saved next to the fonts as LICENSE-<Family>.txt.
# Tinos has no OFL.txt in google/fonts: the standard OFL text + its METADATA copyright line is written.
G = "https://github.com/google/fonts/raw/main/"
LICENCES = {
    "Gelasio": (G + "ofl/gelasio/OFL.txt", None),
    "Tinos": (G + "ofl/gelasio/OFL.txt", G + "ofl/tinos/METADATA.pb"),
}
dst = Path(__file__).resolve().parent.parent / "fonts"
dst.mkdir(exist_ok=True)


def fetch_licences() -> bool:
    good = True
    for fam, (ofl_url, meta_url) in LICENCES.items():
        out = dst / f"LICENSE-{fam}.txt"
        if out.exists():
            continue
        try:
            text = urllib.request.urlopen(ofl_url, timeout=60).read().decode("utf-8")
            if meta_url:
                meta = urllib.request.urlopen(meta_url, timeout=60).read().decode("utf-8")
                cr = next((ln.split('"')[1] for ln in meta.splitlines() if "copyright:" in ln), f"Copyright The {fam} Project Authors")
                body = text[text.find("This Font Software"):]
                text = cr + "\n\n" + body
            out.write_text(text, encoding="utf-8")
            print("lic  ", out.name)
        except Exception as e:  # noqa: BLE001
            good = False
            print("fail ", out.name, e, file=sys.stderr)
    return good

ok = True
for name, url in FONTS.items():
    f = dst / name
    if f.exists() and f.stat().st_size > 10000:
        print("ok   ", name)
        continue
    try:
        urllib.request.urlretrieve(url, f)
        print("got  ", name)
    except Exception as e:  # noqa: BLE001
        ok = False
        print("fail ", name, e, file=sys.stderr)

# Variable fonts: libass renders their default instance (often Thin/Light) and
# fakes bold. Freeze a heavy static instance so preview and export match.
STATIC = {  # variable file -> (static file, weight)
    "Montserrat.ttf": ("Montserrat-ExtraBold.ttf", 800),
    "Inter.ttf": ("Inter-ExtraBold.ttf", 800),
    "Oswald.ttf": ("Oswald-Bold.ttf", 700),
    "Rubik.ttf": ("Rubik-ExtraBold.ttf", 800),
    "BalooThambi2.ttf": ("BalooThambi2-ExtraBold.ttf", 800),
    "Catamaran.ttf": ("Catamaran-ExtraBold.ttf", 800),
    "Gelasio.ttf": ("Gelasio-Regular.ttf", 400),
}
try:
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
except ImportError:
    print("fonttools not installed: variable fonts stay variable (export may differ slightly)", file=sys.stderr)
else:
    for var, (static, wght) in STATIC.items():
        src, dst_f = dst / var, dst / static
        if dst_f.exists() or not src.exists():
            continue
        font = TTFont(src)
        if "fvar" in font:
            axes = {a.axisTag: (wght if a.axisTag == "wght" else a.defaultValue) for a in font["fvar"].axes}
            inst = instancer.instantiateVariableFont(font, axes, updateFontNames=True)
            inst.save(dst_f)
            print("made ", static)
        src.unlink()  # keep only the static file so libass can't pick the Thin default

# Heavy italics ("viral reel" captions). Each becomes its own family with a Regular style,
# so libass never fakes italic/bold and picks exactly this file by name.
RENAMED = {  # file -> (source url, weight or None, family name)
    "MontserratBlackItalic.ttf": ("https://github.com/google/fonts/raw/main/ofl/montserrat/Montserrat-Italic%5Bwght%5D.ttf", 900, "Montserrat Black Italic"),
    "PoppinsBlackItalic.ttf": ("https://github.com/google/fonts/raw/main/ofl/poppins/Poppins-BlackItalic.ttf", None, "Poppins Black Italic"),
    "Tinos-Italic.ttf": ("https://github.com/google/fonts/raw/main/ofl/tinos/Tinos-Italic.ttf", None, "Tinos Italic"),
}
try:
    import io
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
except ImportError:
    print("fonttools not installed: skipping italic caption fonts", file=sys.stderr)
else:
    for fname, (url, wght, family) in RENAMED.items():
        out = dst / fname
        if out.exists():
            print("ok   ", fname)
            continue
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                font = TTFont(io.BytesIO(r.read()))
            if wght is not None and "fvar" in font:
                axes = {a.axisTag: (wght if a.axisTag == "wght" else a.defaultValue) for a in font["fvar"].axes}
                font = instancer.instantiateVariableFont(font, axes, updateFontNames=True)
            for rec in font["name"].names:
                if rec.nameID in (1, 4, 16):
                    rec.string = family
                elif rec.nameID in (2, 17):
                    rec.string = "Regular"
                elif rec.nameID == 6:
                    rec.string = family.replace(" ", "")
            font["OS/2"].usWeightClass = 400
            font["OS/2"].fsSelection = (font["OS/2"].fsSelection & ~0b1100001) | 0b1000000
            font["head"].macStyle = 0
            font.save(out)
            print("made ", fname)
        except Exception as e:  # noqa: BLE001
            ok = False
            print("fail ", fname, e, file=sys.stderr)

ok = fetch_licences() and ok
sys.exit(0 if ok else 1)

"""Optional system fonts (Times New Roman, Impact): listed only when fontconfig finds them on
this computer. They are read in place for local preview/export, never copied or redistributed.
Keep SYSTEM_FONTS in sync with shared/systemFonts.ts."""
from __future__ import annotations

import shutil
import subprocess
from functools import lru_cache

# key -> (fontconfig family, style)
SYSTEM_FONTS = {
    "Times New Roman 400": ("Times New Roman", "Regular"),
    "Times New Roman 400i": ("Times New Roman", "Italic"),
    "Times New Roman 700": ("Times New Roman", "Bold"),
    "Impact 400": ("Impact", "Regular"),
}


@lru_cache(maxsize=1)
def found() -> dict[str, str]:
    """key -> font file path, for the system fonts installed here."""
    if not shutil.which("fc-list"):
        return {}
    try:
        out = subprocess.run(["fc-list", "--format", "%{family[0]}|%{style[0]}|%{file}\n"],
                             capture_output=True, text=True, timeout=20).stdout
    except Exception:  # noqa: BLE001
        return {}
    res: dict[str, str] = {}
    for line in out.splitlines():
        parts = line.split("|")
        if len(parts) != 3:
            continue
        fam, style, path = parts
        for key, (f, s) in SYSTEM_FONTS.items():
            if fam == f and style == s and key not in res:
                res[key] = path
    return res

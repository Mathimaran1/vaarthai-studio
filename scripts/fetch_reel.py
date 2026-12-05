"""Save a public Instagram reel (or YouTube Short / TikTok) into reference/ for studying its edit. Free, local.

    backend/.venv/bin/python scripts/fetch_reel.py <link> [<link> ...]
    backend/.venv/bin/python scripts/fetch_reel.py --info <link>     # show details only, no download

Uses yt-dlp (open source). Works for public posts without logging in; private posts are skipped.
Files are for private reference only (reference/ is not committed). Don't re-upload other people's videos.
"""
from __future__ import annotations

import sys
from pathlib import Path

from yt_dlp import YoutubeDL

OUT = Path(__file__).resolve().parents[1] / "reference"


def main(argv: list[str]) -> int:
    info_only = "--info" in argv
    links = [a for a in argv if not a.startswith("--")]
    if not links:
        print(__doc__)
        return 1
    OUT.mkdir(exist_ok=True)
    opts = {
        "quiet": True, "no_warnings": True, "noplaylist": True,
        "outtmpl": str(OUT / "%(uploader_id,uploader)s-%(id)s.%(ext)s"),
        # Best single MP4 with sound, else best video+audio merged by FFmpeg.
        "format": "best[ext=mp4][vcodec!=none][acodec!=none]/bv*+ba/b",
        "merge_output_format": "mp4",
    }
    failed = 0
    with YoutubeDL(opts) as y:
        for link in links:
            try:
                info = y.extract_info(link, download=not info_only)
                path = y.prepare_filename(info) if not info_only else "(not downloaded)"
                size = Path(path).stat().st_size if not info_only and Path(path).exists() else info.get("filesize") or info.get("filesize_approx")
                print(f"{info.get('uploader')} | {info.get('id')} | {info.get('width')}x{info.get('height')} | "
                      f"{size or '?'} bytes | {path}")
            except Exception as e:  # noqa: BLE001
                failed += 1
                print(f"FAILED {link}: {str(e).splitlines()[0][:200]}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

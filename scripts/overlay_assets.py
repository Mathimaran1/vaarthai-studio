"""Synthetic overlay test media (no real people or brands), used by tests and the overlay sample.

    make_all(dir) -> dict of paths:
      logo.png        transparent PNG badge
      sticker.gif     animated GIF with transparency (12 frames, loops)
      sticker.webp    animated WebP with transparency
      greenscreen.mp4 green screen with a moving figure (H.264)
      alpha.webm      VP9 with alpha (round, moving pattern)
      alpha.mov       ProRes 4444 with alpha
      product.jpg     a photo of an object on a plain background (for Remove background)
"""
from __future__ import annotations

import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / "backend" / "fonts" / "Inter-ExtraBold.ttf"


def ff(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-v", "error", *args], check=True)


def logo(p: Path) -> None:
    im = Image.new("RGBA", (600, 600), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((20, 20, 580, 580), fill=(255, 255, 255, 255))
    d.ellipse((50, 50, 550, 550), fill=(227, 25, 27, 255))
    f = ImageFont.truetype(str(FONT), 230)
    d.text((300, 300), "VS", font=f, fill="white", anchor="mm")
    im.save(p)


def star(size: int, angle: float, color) -> Image.Image:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = size / 2
    pts = []
    for i in range(10):
        r = (0.46 if i % 2 == 0 else 0.2) * size
        a = angle + i * math.pi / 5 - math.pi / 2
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    d.polygon(pts, fill=color, outline=(0, 0, 0, 255), width=6)
    return im


def sticker(gif: Path, webp: Path) -> None:
    frames = [star(320, i * (2 * math.pi / 5) / 12, (255, 214, 10, 255)) for i in range(12)]
    # GIF transparency is 1-bit: quantise with a reserved transparent index.
    pal = []
    for f in frames:
        alpha = f.getchannel("A")
        p = f.convert("RGB").convert("P", palette=Image.Palette.ADAPTIVE, colors=255)
        mask = Image.eval(alpha, lambda a: 255 if a < 128 else 0)
        p.paste(255, mask)
        pal.append(p)
    pal[0].save(gif, save_all=True, append_images=pal[1:], duration=80, loop=0, transparency=255, disposal=2)
    frames[0].save(webp, save_all=True, append_images=frames[1:], duration=80, loop=0, lossless=True)


def greenscreen(p: Path, seconds: int = 10) -> None:
    font = str(FONT).replace(":", r"\:")
    # A simple figure (head + body) that sways left and right on a slightly noisy green screen.
    ff("-f", "lavfi", "-i", f"color=c=0x00b140:s=720x1280:r=30:d={seconds}",
       "-f", "lavfi", "-i", f"color=c=0xf2a65a:s=320x320:r=30:d={seconds}",
       "-f", "lavfi", "-i", f"color=c=0x2a4d8f:s=400x520:r=30:d={seconds}",
       "-filter_complex",
       "[0:v][2:v]overlay=x='160+120*sin(t*1.3)':y=760[a];[a][1:v]overlay=x='200+120*sin(t*1.3)':y=420,"
       f"drawtext=fontfile='{font}':text='GREEN SCREEN':x=(w-tw)/2:y=120:fontsize=56:fontcolor=white,"
       "noise=alls=6:allf=t",
       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-t", str(seconds), str(p))


def alpha_videos(webm: Path, mov: Path, seconds: int = 10) -> None:
    src = (f"testsrc2=s=480x480:r=30:d={seconds},format=rgba,"
           "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-240,Y-240),225),255,if(lt(hypot(X-240,Y-240),235),128,0))'")
    ff("-f", "lavfi", "-i", src, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "24",
       "-deadline", "realtime", "-cpu-used", "8", str(webm))
    ff("-f", "lavfi", "-i", src.replace(f"d={seconds}", "d=3"), "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", str(mov))


def product(p: Path) -> None:
    w, h = 1200, 900
    im = Image.new("RGB", (w, h), (232, 228, 220))
    d = ImageDraw.Draw(im)
    for y in range(h):  # soft studio gradient
        v = int(236 - 30 * y / h)
        d.line([(0, y), (w, y)], fill=(v, v - 4, v - 10))
    sh = Image.new("L", (w, h), 0)
    ImageDraw.Draw(sh).ellipse((380, 700, 820, 780), fill=120)
    im.paste((90, 80, 70), mask=sh.filter(ImageFilter.GaussianBlur(25)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((440, 260, 760, 730), radius=40, fill=(214, 40, 40))   # mug body
    d.ellipse((440, 230, 760, 300), fill=(170, 25, 25))
    d.ellipse((470, 240, 730, 290), fill=(60, 30, 20))                        # coffee
    d.arc((700, 360, 880, 600), start=270, end=90, fill=(214, 40, 40), width=36)  # handle
    d.rounded_rectangle((470, 300, 510, 690), radius=20, fill=(240, 120, 110))  # highlight
    im.save(p, quality=92)


def make_all(out: Path) -> dict[str, Path]:
    out.mkdir(parents=True, exist_ok=True)
    p = {k: out / k for k in ("logo.png", "sticker.gif", "sticker.webp", "greenscreen.mp4", "alpha.webm", "alpha.mov", "product.jpg")}
    logo(p["logo.png"])
    sticker(p["sticker.gif"], p["sticker.webp"])
    greenscreen(p["greenscreen.mp4"])
    alpha_videos(p["alpha.webm"], p["alpha.mov"])
    product(p["product.jpg"])
    return p


if __name__ == "__main__":
    import sys
    print(make_all(Path(sys.argv[1] if len(sys.argv) > 1 else "overlay-assets")))

"""Animated images (GIF, animated WebP), background removal and person cut-outs, via Pillow / rembg.

FFmpeg 4.4 decodes GIF but not animated WebP, so animated WebP is converted to
a lossless PNG-in-MOV (RGBA) once at upload; the export decodes that file.
"""
from __future__ import annotations

import os
import queue
import threading
import subprocess
import tempfile
from pathlib import Path
from typing import Callable, Optional

from config import FFMPEG, FFPROBE, ROOT_DIR
from jobs import FriendlyError

REMBG_MODEL = os.environ.get("VAARTHAI_REMBG_MODEL", "u2net")
REMBG_HOME = ROOT_DIR / "backend" / "models" / "rembg"


def inspect(path: Path) -> Optional[dict]:
    """{'animated', 'frames', 'duration', 'width', 'height', 'alpha'} for GIF/WebP, None if Pillow can't read it."""
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(path) as im:
            n = getattr(im, "n_frames", 1)
            total = 0
            if n > 1:
                for i in range(n):
                    im.seek(i)
                    total += int(im.info.get("duration", 100) or 100)
                im.seek(0)
            alpha = im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info
            return {"animated": n > 1, "frames": n, "duration": max(0.1, total / 1000) if n > 1 else 0.0,
                    "width": im.width, "height": im.height, "alpha": bool(alpha)}
    except Exception:  # noqa: BLE001
        return None


def to_png(src: Path, dst: Path) -> None:
    """Single-frame GIF/WebP → PNG (keeps transparency)."""
    from PIL import Image
    with Image.open(src) as im:
        im.convert("RGBA").save(dst)


def animated_to_mov(src: Path, dst: Path) -> None:
    """Animated GIF/WebP → PNG-in-MOV with alpha, honouring per-frame durations."""
    from PIL import Image, ImageSequence
    with tempfile.TemporaryDirectory() as tmp, Image.open(src) as im:
        lines = []
        for i, frame in enumerate(ImageSequence.Iterator(im)):
            f = Path(tmp) / f"f{i:05d}.png"
            frame.convert("RGBA").save(f)
            dur = max(0.02, int(frame.info.get("duration", 100) or 100) / 1000)
            lines += [f"file '{f}'", f"duration {dur:.3f}"]
        lines.append(lines[-2])  # concat demuxer needs the last file repeated
        lst = Path(tmp) / "list.txt"
        lst.write_text("\n".join(lines))
        r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
                            "-vf", "fps=30", "-c:v", "png", "-pix_fmt", "rgba", str(dst)], capture_output=True, text=True)
        if r.returncode != 0:
            raise FriendlyError("unsupported", "We could not read this animated image.", detail=r.stderr[-300:])


def rembg_model_ready() -> bool:
    return any(REMBG_HOME.rglob(f"{REMBG_MODEL}.onnx"))


def remove_background(src: Path, dst: Path, on_step: Callable[[float, str], None]) -> None:
    """Cut out the subject with rembg (runs locally; the model downloads once)."""
    os.environ.setdefault("U2NET_HOME", str(REMBG_HOME))
    REMBG_HOME.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image
        from rembg import new_session, remove
    except ImportError as e:
        raise FriendlyError("rembg_missing", "Background removal is not installed. Run npm run setup "
                            "(it installs rembg), then try again.") from e
    if not rembg_model_ready():
        on_step(0.05, "Downloading the background remover (first time only, about 170 MB)")
    try:
        session = new_session(REMBG_MODEL)
    except Exception as e:  # noqa: BLE001
        raise FriendlyError("rembg_model", "Could not download the background-removal model. Check your internet "
                            "connection and try again (it is only needed once).", detail=str(e)[:300]) from e
    on_step(0.5, "Removing background")
    with Image.open(src) as im:
        out = remove(im.convert("RGBA"), session=session)
    out.save(dst)


def _rembg_session(on_step: Callable[[float, str], None]):
    os.environ.setdefault("U2NET_HOME", str(REMBG_HOME))
    REMBG_HOME.mkdir(parents=True, exist_ok=True)
    try:
        from rembg import new_session
    except ImportError as e:
        raise FriendlyError("rembg_missing", "Background removal is not installed. Run npm run setup "
                            "(it installs rembg), then try again.") from e
    if not rembg_model_ready():
        on_step(0.01, "Downloading the background remover (first time only, about 170 MB)")
    try:
        return new_session(REMBG_MODEL)
    except Exception as e:  # noqa: BLE001
        raise FriendlyError("rembg_model", "Could not download the background-removal model. Check your internet "
                            "connection and try again (it is only needed once).", detail=str(e)[:300]) from e


def find_subject(src: Path, duration: float, decode_args: Optional[list] = None, samples: int = 5) -> Optional[dict]:
    """Where the person is, from a few frames (median): {x, y, x0, x1, top, bottom} as 0..1 of the frame.
    x = centre of the person, y = about the eyes (a fifth of the way down the person), top / bottom = their extent."""
    import io
    import numpy as np
    from PIL import Image
    from rembg import remove
    session = _rembg_session(lambda *_: None)
    found: list[tuple[float, float, float, float, float]] = []
    for k in range(samples):
        t = max(0.0, duration * (k + 0.5) / samples) if duration > 0 else 0.0
        r = subprocess.run(["ffmpeg", "-v", "error", *(decode_args or []), "-ss", f"{t:.3f}", "-i", str(src), "-frames:v", "1",
                            "-vf", "scale=320:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
        if r.returncode != 0 or not r.stdout:
            continue
        with Image.open(io.BytesIO(r.stdout)) as im:
            m = np.asarray(remove(im.convert("RGB"), session=session, only_mask=True)).astype(float) / 255.0
        if m.ndim == 3:
            m = m[..., 0]
        h, w = m.shape
        cols, rows = m.sum(axis=0), m.sum(axis=1)
        if m.sum() < 0.02 * w * h:  # nobody (or a sliver) in this frame
            continue
        ys = np.nonzero(rows > 0.04 * rows.max())[0]
        xs = np.nonzero(cols > 0.04 * cols.max())[0]
        cx = float((cols * np.arange(w)).sum() / cols.sum()) / w
        top, bottom = float(ys[0]) / h, float(ys[-1] + 1) / h
        found.append((cx, top, bottom, float(xs[0]) / w, float(xs[-1] + 1) / w))
    if not found:
        return None
    cx, top, bottom, x0, x1 = (float(np.median([f[i] for f in found])) for i in range(5))
    return {"x": round(cx, 4), "y": round(top + min(0.2 * (bottom - top), 0.25), 4), "top": round(top, 4), "bottom": round(bottom, 4),
            "x0": round(x0, 4), "x1": round(x1, 4), "frames": len(found)}


def video_fps(src: Path) -> float:
    """Frame rate of the first video stream (30 if unknown)."""
    r = subprocess.run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,r_frame_rate",
                        "-of", "csv=p=0", str(src)], capture_output=True, text=True, timeout=60)
    for part in r.stdout.replace("\n", ",").split(","):
        if "/" in part:
            n, d = part.split("/")
            if float(d or 0) > 0 and 1 <= float(n) / float(d) <= 120:
                return round(float(n) / float(d), 3)
    return 30.0


MaskFn = Callable[["object"], "object"]  # PIL RGB image -> PIL L mask (same size)


RVM_URL = "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx"
RVM_PATH = ROOT_DIR / "backend" / "models" / "rvm" / "rvm_mobilenetv3_fp32.onnx"
RVM_INPUT_LONG_SIDE = 1280  # the model sees at most this many pixels on the long side; the mask is scaled back up


def rvm_ready() -> bool:
    return RVM_PATH.exists() and RVM_PATH.stat().st_size > 10_000_000


RVM_FAST_SIDE, RVM_DETAIL_SIDE = 448, 720  # internal working size (long side); detailed keeps thin parts like a white sleeve cuff, at about 2x the time


def rvm_ratio(w: int, h: int, side: int = RVM_FAST_SIDE) -> float:
    """RVM's downsample_ratio: its internal working size is about `side` px on the long side."""
    return float(min(1.0, max(0.1, side / max(w, h))))


class VideoMatter:
    """Robust Video Matting (mobilenetv3, ONNX, CPU): a person mask per frame that uses the previous frame,
    so edges and hair stay steady. About 10x faster than a still-image model. One instance per clip (it keeps state)."""

    def __init__(self, on_step: Callable[[float, str], None] | None = None, detailed: bool = True):
        import numpy as np
        import onnxruntime as ort

        if not rvm_ready():
            on_step and on_step(0.0, "Downloading the video cut-out model (15 MB, once)")
            try:
                import urllib.request
                RVM_PATH.parent.mkdir(parents=True, exist_ok=True)
                tmp = RVM_PATH.with_suffix(".part")
                urllib.request.urlretrieve(RVM_URL, tmp)
                tmp.replace(RVM_PATH)
            except Exception as e:  # noqa: BLE001
                raise FriendlyError("rvm_model", "Could not download the video cut-out model.", detail=str(e)[:300]) from e
        self.np = np
        self.side = RVM_DETAIL_SIDE if detailed else RVM_FAST_SIDE
        so = ort.SessionOptions()
        so.intra_op_num_threads = int(os.environ.get("VAARTHAI_RVM_THREADS", "0")) or max(2, (os.cpu_count() or 4) // 2)
        so.add_session_config_entry("session.intra_op.allow_spinning", "0")  # idle model threads must not steal CPU from ffmpeg
        self.sess = ort.InferenceSession(str(RVM_PATH), so, providers=["CPUExecutionProvider"])
        self.rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4

    def __call__(self, im):
        from PIL import Image

        np = self.np
        w, h = im.size
        k = min(1.0, RVM_INPUT_LONG_SIDE / max(w, h))
        small = im.resize((max(2, int(w * k) // 2 * 2), max(2, int(h * k) // 2 * 2)), Image.BILINEAR) if k < 1 else im
        x = (np.asarray(small, dtype=np.float32) / 255.0).transpose(2, 0, 1)[None]
        out = self.sess.run(None, {"src": x, "r1i": self.rec[0], "r2i": self.rec[1], "r3i": self.rec[2], "r4i": self.rec[3],
                                   "downsample_ratio": np.array([rvm_ratio(*small.size, self.side)], np.float32)})
        self.rec = out[2:]
        mask = Image.fromarray((np.clip(out[1][0, 0], 0, 1) * 255).astype(np.uint8), "L")
        return mask if mask.size == (w, h) else mask.resize((w, h), Image.BICUBIC)


_LEVELS = [0 if i < 0.2 * 255 else 255 if i > 0.85 * 255 else round((i - 0.2 * 255) / (0.65 * 255) * 255) for i in range(256)]


def clean_mask(mask):
    """Drop faint wisps (motion blur, shadows) and firm up the person: alpha below 20% goes, above 85% is solid."""
    return mask.convert("L").point(_LEVELS)


def despill(rgb, mask):
    """Pull green spill (from a green screen) out of a ~4 px band around the person's edge; the rest is untouched."""
    import numpy as np
    from PIL import Image, ImageFilter

    blur = np.asarray(mask.filter(ImageFilter.BoxBlur(4)))  # 0 far outside, 255 far inside, in between at the edge
    ys, xs = np.nonzero((blur > 6) & (blur < 249))
    if not len(ys):
        return rgb
    arr = np.array(rgb)  # writable copy
    px = arr[ys, xs].astype(np.int16)  # only the edge pixels (a few % of the frame)
    lim = (px[:, 0] + px[:, 2]) // 2
    g = px[:, 1]
    px[:, 1] = np.where(g > lim, lim + (g - lim) // 5, g)
    arr[ys, xs] = px.astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def cut_out_person(src: Path, dst: Path, start: float, duration: float, width: int, height: int,
                   decode_args: list[str] | None, job, on_step: Callable[[float, str], None],
                   mask_fn: Optional[MaskFn] = None, every: int = 1, clean: bool = True) -> int:
    """Person cut-out of src[start, start+duration) as WebM VP9 with alpha, at full resolution and frame rate.

    Frames stream through pipes (decode -> mask -> encode), so even 4K clips need no temporary frame files.
    `every` > 1 runs the (slow) model on every Nth frame only and blends the masks of the frames in between,
    which is about `every` times faster; 1 masks every frame.
    Returns the number of frames written.
    """
    from PIL import Image

    if mask_fn is None:
        from rembg import remove
        session = _rembg_session(on_step)
        mask_fn = lambda im: remove(im, session=session, only_mask=True)  # noqa: E731
    fps = video_fps(src)
    w, h = int(width) // 2 * 2, int(height) // 2 * 2
    total = max(1, round(duration * fps))
    dec = subprocess.Popen([FFMPEG, "-v", "error", "-ss", f"{start:.3f}", *(decode_args or []), "-i", str(src),
                            "-t", f"{duration + 2 / fps:.3f}", "-an", "-vf", f"scale={w}:{h}", "-r", str(fps),
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    enc = subprocess.Popen([FFMPEG, "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", str(fps),
                            "-i", "-", "-c:v", "libvpx", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-threads", "4",
                            "-crf", "10", "-b:v", "20M", "-deadline", "good", "-cpu-used", "4", str(dst)],  # VP8 + alpha: ~4x faster to encode than VP9, same look
                           stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    frame_bytes = w * h * 3
    n = 0          # frames written
    read = 0       # frames read
    last = None    # mask of the last frame the model ran on
    waiting: list = []  # frames after `last` that wait for the next model mask

    # Decoding and encoding run in their own threads, so the model never waits on ffmpeg (and the reverse).
    stop = threading.Event()
    frames_q: queue.Queue = queue.Queue(maxsize=6)
    out_q: queue.Queue = queue.Queue(maxsize=6)

    def put(q: queue.Queue, item) -> bool:
        while not stop.is_set():
            try:
                q.put(item, timeout=0.2)
                return True
            except queue.Full:
                continue
        return False

    def reader() -> None:
        try:
            while not stop.is_set():
                buf = dec.stdout.read(frame_bytes)  # type: ignore[union-attr]
                if len(buf) < frame_bytes or not put(frames_q, buf):
                    break
        finally:
            put(frames_q, None)

    def writer() -> None:
        try:
            while True:
                try:
                    item = out_q.get(timeout=0.2)
                except queue.Empty:
                    if stop.is_set():
                        return
                    continue
                if item is None:
                    return
                enc.stdin.write(item)  # type: ignore[union-attr]
        except (BrokenPipeError, ValueError, OSError):
            stop.set()

    threads = [threading.Thread(target=reader, daemon=True), threading.Thread(target=writer, daemon=True)]
    for t in threads:
        t.start()

    def emit(rgb, mask) -> None:
        nonlocal n
        if mask.size != (w, h):
            mask = mask.resize((w, h))
        mask = mask.convert("L")
        rgba = despill(rgb, mask).convert("RGBA")
        rgba.putalpha(mask)
        if not put(out_q, rgba.tobytes()):
            raise FriendlyError("cutout_failed", "Could not make the person cut-out.")
        n += 1
        on_step(min(0.99, n / total), f"Cutting out the person: frame {n} of {total}")

    try:
        while read < total:  # decode runs a little long; stop at exactly duration × fps frames
            buf = frames_q.get()
            if buf is None:
                break
            if job is not None:
                job.check_cancelled()
            rgb = Image.frombytes("RGB", (w, h), buf)
            if read % every == 0:
                mask = mask_fn(rgb)
                if mask.size != (w, h):
                    mask = mask.resize((w, h))
                mask = clean_mask(mask) if clean else mask.convert("L")
                for i, f in enumerate(waiting, 1):  # in-between frames: blend the masks on both sides
                    emit(f, Image.blend(last, mask, i / (len(waiting) + 1)) if last is not None else mask)
                waiting = []
                emit(rgb, mask)
                last = mask
            else:
                waiting.append(rgb)
            read += 1
        for f in waiting:  # clip ended between model frames: hold the last mask
            emit(f, last if last is not None else Image.new("L", (w, h), 255))
        put(out_q, None)
        threads[1].join()
        enc.stdin.close()  # type: ignore[union-attr]
        err = enc.stderr.read().decode(errors="replace") if enc.stderr else ""  # type: ignore[union-attr]
        if enc.wait(timeout=600) != 0 or n == 0:
            raise FriendlyError("cutout_failed", "Could not make the person cut-out.", detail=err[-300:])
    finally:
        stop.set()
        for p in (dec, enc):
            if p.poll() is None:
                p.kill()
    return n

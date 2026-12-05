"""FFmpeg / ffprobe helpers: probing, proxies, audio extraction, waveform,
speech-region fallback and the final export render."""
from __future__ import annotations

import array
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Callable, Optional

from config import FFMPEG, FFPROBE, FONTS_DIR
from jobs import FriendlyError, Job

# ---------------------------------------------------------------------------
# Availability / probing
# ---------------------------------------------------------------------------

def available() -> bool:
    return shutil.which(FFMPEG) is not None and shutil.which(FFPROBE) is not None


def probe(path: Path) -> dict:
    """Return duration/size/stream info for a media file."""
    cmd = [FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=True).stdout
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
        raise FriendlyError("unsupported", "We could not read this file. Please use an MP4, MOV or MKV video.") from e
    data = json.loads(out or "{}")
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    duration = float(data.get("format", {}).get("duration") or 0)
    width = height = None
    if v:
        width, height = int(v.get("width") or 0), int(v.get("height") or 0)
        # Respect rotation metadata (phones record portrait as rotated landscape).
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(sd["rotation"])
        rot = int((v.get("tags") or {}).get("rotate", rot))
        if abs(rot) % 180 == 90:
            width, height = height, width
    pix = (v or {}).get("pix_fmt", "") or ""
    codec = (v or {}).get("codec_name", "") or ""
    tags = {k.lower(): str(val) for k, val in ((v or {}).get("tags") or {}).items()}
    # WebM VP9 stores alpha as side data: FFmpeg's own vp9 decoder reports yuv420p, libvpx keeps it.
    webm_alpha = codec in ("vp8", "vp9") and tags.get("alpha_mode") == "1"
    alpha = webm_alpha or pix.startswith(("yuva", "rgba", "argb", "bgra", "abgr", "gbrap", "ya"))
    return {
        "duration": duration,
        "width": width,
        "height": height,
        "codec": codec,
        "pixFmt": pix,
        "alpha": alpha,
        "decodeArgs": (["-c:v", "libvpx-vp9" if codec == "vp9" else "libvpx"] if webm_alpha else []),
        "hasVideo": v is not None,
        "hasAudio": a is not None,
        "format": data.get("format", {}).get("format_name", ""),
    }


# ---------------------------------------------------------------------------
# Running FFmpeg with progress + cancel
# ---------------------------------------------------------------------------

_TIME_RE = re.compile(r"out_time_(?:ms|us)=(\d+)")


def run_ffmpeg(
    args: list[str],
    job: Optional[Job] = None,
    duration: float = 0.0,
    on_progress: Optional[Callable[[float], None]] = None,
    env: Optional[dict] = None,
    feeder: Optional[subprocess.Popen] = None,
) -> None:
    """Run ffmpeg with `-progress pipe:1`, reporting 0..1 through `on_progress`.

    `feeder`: a process whose stdout is piped into ffmpeg's stdin (the Node
    caption renderer). The processes are attached to the job so
    `DELETE /api/jobs/{id}` kills them.
    """
    cmd = [FFMPEG, "-hide_banner", "-y", "-nostats", "-progress", "pipe:1", *args]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1, env=env,
                            stdin=feeder.stdout if feeder else None)
    if feeder is not None and feeder.stdout:
        feeder.stdout.close()  # ffmpeg owns the read end now (lets the feeder get SIGPIPE if ffmpeg dies)
        if job:
            job.attach(feeder)
    if job:
        job.attach(proc)
    stderr_tail: list[str] = []

    # Drain stderr on a thread so the pipe never fills up and blocks ffmpeg.
    import threading

    def _drain():
        assert proc.stderr
        for line in proc.stderr:
            stderr_tail.append(line)
            if len(stderr_tail) > 60:
                del stderr_tail[:20]

    t = threading.Thread(target=_drain, daemon=True)
    t.start()

    assert proc.stdout
    for line in proc.stdout:
        m = _TIME_RE.search(line)
        if m and duration > 0 and on_progress:
            seconds = int(m.group(1)) / 1_000_000
            on_progress(min(1.0, seconds / duration))
        if job and job.cancelled:
            proc.kill()
            break
    proc.wait()
    t.join(timeout=2)
    if feeder is not None:
        try:
            feeder.wait(timeout=30)
        except subprocess.TimeoutExpired:
            feeder.kill()
    if job:
        job.check_cancelled()
    if proc.returncode != 0:
        tail = "".join(stderr_tail[-12:]).strip()
        raise RuntimeError(f"FFmpeg failed (code {proc.returncode}): {tail}")


# ---------------------------------------------------------------------------
# Upload post-processing
# ---------------------------------------------------------------------------

def make_proxy(src: Path, dst: Path, height: int, duration: float, job: Job, on_progress) -> None:
    """Low-res H.264 copy for smooth scrubbing. Short side becomes `height`."""
    tmp = dst.with_suffix(".tmp.mp4")
    scale = f"scale='if(gt(iw,ih),-2,{height})':'if(gt(iw,ih),{height},-2)'"
    run_ffmpeg(
        [
            "-i", str(src), "-vf", scale, "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
            "-g", "30", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(tmp),
        ],
        job, duration, on_progress,
    )
    tmp.replace(dst)


def make_alpha_proxy(src: Path, dst: Path, height: int, duration: float, job: Job, on_progress,
                     decode_args: list[str] | None = None, has_audio: bool = False) -> None:
    """WebM VP9 copy that keeps transparency (browsers draw it with alpha). Never upscales."""
    tmp = dst.with_suffix(".tmp.webm")
    scale = (f"scale='if(gt(iw,ih),-2,min(ih,{height}))':'if(gt(iw,ih),min(ih,{height}),-2)'" if height > 0
             else "scale=trunc(iw/2)*2:trunc(ih/2)*2")
    args = [*(decode_args or []), "-i", str(src), "-vf", f"fps=30,{scale},format=yuva420p",
            "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "32",
            "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"]
    args += ["-c:a", "libopus", "-b:a", "96k"] if has_audio else ["-an"]
    run_ffmpeg([*args, str(tmp)], job, duration, on_progress)
    tmp.replace(dst)


def reverse_video(src: Path, dst: Path, duration: float, job: Job, on_progress, alpha: bool,
                  decode_args: list[str] | None, has_audio: bool) -> None:
    """Reversed copy (keeps alpha as PNG-in-MOV, else high-quality H.264); audio reversed too."""
    args = [*(decode_args or []), "-i", str(src), "-vf", "reverse"]
    if alpha:
        args += ["-c:v", "png", "-pix_fmt", "rgba"]
    else:
        args += ["-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-pix_fmt", "yuv420p"]
    args += ["-af", "areverse", "-c:a", "aac", "-b:a", "192k"] if has_audio else ["-an"]
    run_ffmpeg([*args, str(dst)], job, duration, on_progress)


def make_thumbnail(src: Path, dst: Path, at: float = 0.5, decode_args: list[str] | None = None) -> None:
    cmd = [FFMPEG, "-hide_banner", "-y", "-ss", f"{at:.2f}", *(decode_args or []), "-i", str(src), "-frames:v", "1",
           "-vf", "scale=480:-2", "-q:v", "4", str(dst)]
    subprocess.run(cmd, capture_output=True, timeout=60)


def make_filmstrip(src: Path, out_dir: Path, duration: float) -> tuple[float, list[str]]:
    """One small thumbnail every `interval` seconds (max ~120) for the timeline."""
    interval = max(1.0, round(duration / 120, 1)) if duration > 0 else 1.0
    out_dir.mkdir(parents=True, exist_ok=True)
    done = out_dir / ".done"
    if not done.exists():
        for f in out_dir.glob("*.jpg"):
            f.unlink()
        cmd = [FFMPEG, "-hide_banner", "-y", "-i", str(src), "-vf",
               f"fps=1/{interval},scale=-2:72", "-q:v", "6", str(out_dir / "t%04d.jpg")]
        subprocess.run(cmd, capture_output=True, timeout=900)
        done.write_text(str(interval))
    else:
        interval = float(done.read_text() or interval)
    return interval, sorted(f.name for f in out_dir.glob("*.jpg"))


def truncate(src: Path, dst: Path, seconds: float) -> None:
    """Keep the first `seconds` of a video (stream copy, fast)."""
    cmd = [FFMPEG, "-hide_banner", "-y", "-i", str(src), "-t", f"{seconds:.3f}", "-c", "copy", str(dst)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-500:])


def extract_audio(src: Path, dst: Path, job: Optional[Job] = None, duration: float = 0, on_progress=None) -> None:
    """16 kHz mono WAV (waveform peaks and speech detection)."""
    run_ffmpeg(["-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(dst)],
               job, duration, on_progress)


def waveform_peaks(wav: Path, per_second: int = 20) -> list[float]:
    """Peak amplitude (0..1) per 1/per_second slice of a 16 kHz mono wav."""
    data = wav.read_bytes()[44:]  # skip the canonical WAV header
    samples = array.array("h")
    samples.frombytes(data[: len(data) // 2 * 2])
    step = max(1, 16000 // per_second)
    peaks = []
    for i in range(0, len(samples), step):
        chunk = samples[i: i + step]
        peaks.append(round(max((abs(s) for s in chunk), default=0) / 32768, 3))
    return peaks


def build_timeline_audio(clips: list[dict], dst: Path, job: Optional[Job] = None, on_progress=None) -> float:
    """Concatenate the speech audio of the video track in timeline order.

    `clips` items: {path, kind, hasAudio, in, out}. Images and silent clips
    contribute silence so timestamps match the timeline. Music is excluded.
    Returns total duration in seconds.
    """
    if not clips:
        raise FriendlyError("no_media", "Add a video to the timeline first.")
    args: list[str] = []
    filters: list[str] = []
    labels: list[str] = []
    total = 0.0
    n_inputs = 0
    for i, c in enumerate(clips):
        span = max(0.05, c["out"] - c["in"])
        speed = c.get("speed") or 1.0
        dur = span / speed  # timeline duration
        total += dur
        if c["kind"] == "video" and c.get("hasAudio"):
            args += ["-ss", f"{c['in']:.3f}", "-t", f"{span:.3f}", "-i", str(c["path"])]
            filters.append(
                f"[{n_inputs}:a]aformat=sample_rates=16000:channel_layouts=mono,"
                f"atrim=duration={span:.3f},asetpts=PTS-STARTPTS{atempo_chain(speed)},apad=whole_dur={dur:.3f}[a{i}]"
            )
            n_inputs += 1
        else:
            filters.append(f"anullsrc=r=16000:cl=mono,atrim=duration={dur:.3f}[a{i}]")
        labels.append(f"[a{i}]")
    filters.append(f"{''.join(labels)}concat=n={len(clips)}:v=0:a=1[out]")
    if n_inputs == 0:
        # anullsrc-only graph still needs an input for ffmpeg to be happy.
        args += ["-f", "lavfi", "-t", "0.1", "-i", "anullsrc=r=16000:cl=mono"]
    args += ["-filter_complex", ";".join(filters), "-map", "[out]", "-ac", "1", "-ar", "16000",
             "-c:a", "pcm_s16le", str(dst)]
    run_ffmpeg(args, job, total, on_progress)
    return total


def atempo_chain(speed: float) -> str:
    """',atempo=…' filters for any speed 0.25–4 (each atempo step must be 0.5–2). Keeps pitch."""
    speed = max(0.25, min(4.0, speed or 1.0))
    if abs(speed - 1.0) < 1e-3:
        return ""
    parts = []
    while speed > 2.0:
        parts.append(2.0)
        speed /= 2.0
    while speed < 0.5:
        parts.append(0.5)
        speed /= 0.5
    parts.append(speed)
    return "".join(f",atempo={p:.5f}" for p in parts)


def detect_speech_regions_ffmpeg(wav: Path, noise_db: int = -32, min_silence: float = 0.35) -> list[tuple[float, float]]:
    """Fallback VAD using FFmpeg's silencedetect filter."""
    info = probe(wav)
    duration = info["duration"]
    cmd = [FFMPEG, "-hide_banner", "-i", str(wav), "-af", f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"]
    err = subprocess.run(cmd, capture_output=True, text=True, timeout=600).stderr
    silences: list[list[float]] = []
    for line in err.splitlines():
        if "silence_start:" in line:
            silences.append([float(line.split("silence_start:")[1].split()[0]), duration])
        elif "silence_end:" in line and silences:
            silences[-1][1] = float(line.split("silence_end:")[1].split()[0])
    regions = []
    cursor = 0.0
    for s, e in silences:
        if s - cursor > 0.15:
            regions.append((cursor, s))
        cursor = e
    if duration - cursor > 0.15:
        regions.append((cursor, duration))
    return regions


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

RES_TABLE = {
    "16:9": {"720p": (1280, 720), "1080p": (1920, 1080), "4K": (3840, 2160)},
    "9:16": {"720p": (720, 1280), "1080p": (1080, 1920), "4K": (2160, 3840)},
    "1:1": {"720p": (720, 720), "1080p": (1080, 1080), "4K": (2160, 2160)},
}


def output_size(ratio: str, resolution: str) -> tuple[int, int]:
    return RES_TABLE[ratio][resolution]


def escape_filter_path(p: Path) -> str:
    """Escape a path for use inside an FFmpeg filtergraph option value."""
    s = str(p).replace("\\", "/")
    s = s.replace(":", r"\:").replace("'", r"\'")
    return s


def fontconfig_env() -> dict:
    """Environment that makes libass find our bundled caption fonts.

    Some libass builds prefer system fonts via fontconfig over `fontsdir`
    fonts, so we also give fontconfig a config that includes backend/fonts.
    """
    import os

    from config import CACHE_DIR

    conf = CACHE_DIR / "fonts.conf"
    system = os.environ.get("FONTCONFIG_FILE", "/etc/fonts/fonts.conf")
    conf.write_text(
        '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
        f'<include ignore_missing="yes">{system}</include>'
        f"<dir>{FONTS_DIR.as_posix()}</dir>"
        "</fontconfig>"
    )
    return {**os.environ, "FONTCONFIG_FILE": str(conf)}


def render_export(
    video_clips: list[dict],
    music_clips: list[dict],
    size: tuple[int, int],
    fps: int,
    ass_file: Optional[Path],
    out: Path,
    job: Job,
    on_progress,
    background: str = "#000000",
    hide_video: bool = False,
    mute_video: bool = False,
    overlay: Optional[dict] = None,
) -> None:
    """One FFmpeg command: trim+concat clips -> scale/pad -> ass -> amix music -> x264.

    video_clips: {path, kind, hasAudio, in, out}; music_clips: {path, in, out, trackStart, volume}.
    """
    W, H = size
    pad = "0x" + (background.lstrip("#")[:6] if re.fullmatch(r"#?[0-9a-fA-F]{6}([0-9a-fA-F]{2})?", background or "") else "000000")
    if not video_clips:
        raise FriendlyError("no_media", "The video track is empty. Add a clip before exporting.")
    args: list[str] = []
    filters: list[str] = []
    pairs: list[str] = []
    total = 0.0
    idx = 0
    for i, c in enumerate(video_clips):
        dur = max(0.05, c["out"] - c["in"])
        total += dur
        if c["kind"] == "image":
            args += ["-loop", "1", "-framerate", str(fps), "-t", f"{dur:.3f}", "-i", str(c["path"])]
        else:
            args += ["-ss", f"{c['in']:.3f}", "-t", f"{dur:.3f}", "-i", str(c["path"])]
        filters.append(
            f"[{idx}:v]scale={W}:{H}:force_original_aspect_ratio=decrease,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color={pad},setsar=1,fps={fps},format=yuv420p,"
            + (f"drawbox=c={pad}:t=fill," if hide_video else "")
            + f"trim=duration={dur:.3f},setpts=PTS-STARTPTS[v{i}]"
        )
        if c["kind"] == "video" and c.get("hasAudio") and not mute_video:
            filters.append(
                f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration={dur:.3f},"
                f"asetpts=PTS-STARTPTS,apad=whole_dur={dur:.3f}[a{i}]"
            )
        else:
            filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur:.3f}[a{i}]")
        pairs.append(f"[v{i}][a{i}]")
        idx += 1
    filters.append(f"{''.join(pairs)}concat=n={len(video_clips)}:v=1:a=1[cv][ca]")

    vout = "[cv]"
    if ass_file is not None:
        fonts = f":fontsdir='{escape_filter_path(FONTS_DIR)}'" if FONTS_DIR.exists() else ""
        filters.append(f"[cv]ass='{escape_filter_path(ass_file)}'{fonts}[outv]")
        vout = "[outv]"

    # Premium captions: RGBA frames from the Node canvas renderer, overlaid last.
    # overlay = {"job": path to job json, "mask": bool (frame is W×2H: captions + frost mask)}
    feeder = None
    if overlay is not None:
        feeder = start_overlay_renderer(Path(overlay["job"]), Path(overlay["log"]))
    aout = "[ca]"
    music_labels = []
    for j, m in enumerate(music_clips):
        dur = max(0.05, m["out"] - m["in"])
        if m["trackStart"] >= total:
            continue
        args += ["-ss", f"{m['in']:.3f}", "-t", f"{dur:.3f}", "-i", str(m["path"])]
        delay = int(round(m["trackStart"] * 1000))
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration={dur:.3f},"
            f"asetpts=PTS-STARTPTS,volume={max(0.0, m.get('volume', 1.0)):.3f},adelay={delay}|{delay}[m{j}]"
        )
        music_labels.append(f"[m{j}]")
        idx += 1
    if music_labels:
        n = len(music_labels) + 1
        # amix divides each input by n; the trailing volume restores levels.
        filters.append(f"[ca]{''.join(music_labels)}amix=inputs={n}:duration=first:dropout_transition=0,volume={n}[outa]")
        aout = "[outa]"

    if feeder is not None:
        mask = bool(overlay["mask"])
        args += ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H * 2 if mask else H}", "-r", str(fps), "-i", "pipe:0"]
        filters.append(overlay_filter(vout, f"[{idx}:v]", W, H, mask, "premium"))
        vout = "[premium]"
        idx += 1

    args += [
        "-filter_complex", ";".join(filters),
        "-map", vout, "-map", aout,
        "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-r", str(fps), "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", f"{total:.3f}", str(out),
    ]
    run_ffmpeg(args, job, total, on_progress, env=fontconfig_env() if ass_file is not None else None, feeder=feeder)


# ---------------------------------------------------------------------------
# Premium captions (Node canvas renderer)
# ---------------------------------------------------------------------------

RENDER_DIR = Path(__file__).resolve().parents[2] / "render"


def node_available() -> bool:
    return shutil.which("node") is not None and (RENDER_DIR / "node_modules" / "@napi-rs" / "canvas").exists()


def start_overlay_renderer(job_file: Path, log_file: Path) -> subprocess.Popen:
    """Start `node render/overlay.ts job.json` streaming raw RGBA frames to stdout."""
    log = log_file.open("w")
    return subprocess.Popen(["node", str(RENDER_DIR / "overlay.ts"), str(job_file)], cwd=RENDER_DIR,
                            stdout=subprocess.PIPE, stderr=log)


def overlay_filter(base: str, ov: str, W: int, H: int, mask: bool, out_label: str) -> str:
    """Overlay the caption frames; with a mask, a blurred copy of the video shows
    through rounded 'frosted glass' boxes (same as render/samples.ts)."""
    if not mask:
        return f"{ov}format=rgba[ovr];{base}[ovr]overlay=0:0:format=auto[{out_label}]"
    sigma = max(4, round(W * 0.012))
    return ";".join([
        f"{ov}format=rgba,split[ova][ovb]",
        f"[ova]crop={W}:{H}:0:0[ovtop]",
        f"[ovb]crop={W}:{H}:0:{H},format=gray[mask]",
        f"{base}split[bg1][bg2]",
        f"[bg2]gblur=sigma={sigma}[blur]",
        "[blur][mask]alphamerge[frost]",
        "[bg1][frost]overlay=0:0:format=auto[frosted]",
        f"[frosted][ovtop]overlay=0:0:format=auto[{out_label}]",
    ])


# ---------------------------------------------------------------------------
# Storytelling export: full frames from the Node compositor + mixed audio
# ---------------------------------------------------------------------------

def start_compositor(job_file: Path, log_file: Path) -> subprocess.Popen:
    """`node render/compose.ts job.json` → raw RGBA frames on stdout."""
    log = log_file.open("w")
    return subprocess.Popen(["node", str(RENDER_DIR / "compose.ts"), str(job_file)], cwd=RENDER_DIR,
                            stdout=subprocess.PIPE, stderr=log)


def render_composite(
    job_file: Path,
    log_file: Path,
    size: tuple[int, int],
    fps: int,
    total: float,
    main_audio: list[dict],
    extra_audio: list[dict],
    ass_file: Optional[Path],
    out: Path,
    job: Job,
    on_progress,
) -> None:
    """Video = compositor frames (pipe:0) [+ libass captions]; audio = main voice
    (concatenated in timeline order, time-stretched for speed) + extra sources
    (overlay audio, music, sound effects) placed with adelay and mixed.

    main_audio: [{path|None, in, out, speed}] in timeline order (None = silence)
    extra_audio: [{path, in, out, speed, start, volume}]
    """
    W, H = size
    feeder = start_compositor(job_file, log_file)
    args = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(fps), "-i", "pipe:0"]
    filters: list[str] = []
    idx = 1

    # Main track voice.
    labels = []
    for i, a in enumerate(main_audio):
        span = max(0.05, a["out"] - a["in"])
        speed = a.get("speed") or 1.0
        dur = span / speed
        if a.get("path"):
            args += ["-ss", f"{a['in']:.3f}", "-t", f"{span:.3f}", "-i", str(a["path"])]
            filters.append(f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration={span:.3f},"
                           f"asetpts=PTS-STARTPTS{atempo_chain(speed)},apad=whole_dur={dur:.3f}[m{i}]")
            idx += 1
        else:
            filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur:.3f}[m{i}]")
        labels.append(f"[m{i}]")
    if labels:
        filters.append(f"{''.join(labels)}concat=n={len(labels)}:v=0:a=1,apad=whole_dur={total:.3f}[main]")
    else:
        filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={total:.3f}[main]")

    # Overlays, music, sound effects.
    mix = ["[main]"]
    for j, a in enumerate(extra_audio):
        if a["start"] >= total or a.get("volume", 1.0) <= 0:
            continue
        span = max(0.05, a["out"] - a["in"])
        speed = a.get("speed") or 1.0
        args += ["-ss", f"{a['in']:.3f}", "-t", f"{span:.3f}", "-i", str(a["path"])]
        delay = int(round(a["start"] * 1000))
        filters.append(f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration={span:.3f},"
                       f"asetpts=PTS-STARTPTS{atempo_chain(speed)},volume={a.get('volume', 1.0):.3f},adelay={delay}|{delay}[x{j}]")
        mix.append(f"[x{j}]")
        idx += 1
    if len(mix) > 1:
        filters.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:dropout_transition=0,volume={len(mix)}[aout]")
    else:
        filters.append("[main]anull[aout]")

    vout = "[0:v]format=yuv420p"
    if ass_file is not None:
        fonts = f":fontsdir='{escape_filter_path(FONTS_DIR)}'" if FONTS_DIR.exists() else ""
        vout += f",ass='{escape_filter_path(ass_file)}'{fonts}"
    filters.append(vout + "[vout]")

    args += ["-filter_complex", ";".join(filters), "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-r", str(fps), "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", f"{total:.3f}", str(out)]
    run_ffmpeg(args, job, total, on_progress, env=fontconfig_env() if ass_file is not None else None, feeder=feeder)

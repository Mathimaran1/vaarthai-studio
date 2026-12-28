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
    # The Node renderer failing must not leave an MP4 with missing frames (signals = killed by us: ignored).
    if feeder is not None and (feeder.returncode or 0) > 0:
        raise RuntimeError(f"The frame renderer failed (code {feeder.returncode}); see the .log file next to the export.")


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
    """WebM (VP8) copy that keeps transparency (browsers draw it with alpha). Never upscales."""
    tmp = dst.with_suffix(".tmp.webm")
    scale = (f"scale='if(gt(iw,ih),-2,min(ih,{height}))':'if(gt(iw,ih),min(ih,{height}),-2)'" if height > 0
             else "scale=trunc(iw/2)*2:trunc(ih/2)*2")
    args = [*(decode_args or []), "-i", str(src), "-vf", f"fps=30,{scale},format=yuva420p",
            "-c:v", "libvpx", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-threads", "4", "-crf", "12", "-b:v", "6M",
            "-deadline", "realtime", "-cpu-used", "8"]  # VP8 + alpha: about 4x faster than VP9 alpha, plays with transparency in Chromium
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


def gain_filter(clip: dict) -> str:
    """',volume=…' for a main clip whose sound level was changed; '' at 100 %."""
    v = clip.get("volume")
    return "" if v is None or abs(v - 1) < 1e-3 else f",volume={max(0.0, float(v)):.3f}"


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
# Audio finishing at export: voice cleanup, ducking, two-pass loudnorm
# ---------------------------------------------------------------------------

CLEANUP_FILTER = "highpass=f=80,afftdn=nr=12:nf=-40:tn=1"
# Noisy phone / room recordings: narrower band and a stronger denoise that keeps tracking the noise as it changes
# (no compressor: its make-up gain would lift the hiss between words again).
CLEANUP_STRONG = "highpass=f=100,lowpass=f=12000,afftdn=nr=24:nf=-40:tn=1"
LOUDNORM_TARGET = "I=-14:TP=-1:LRA=11"
DUCK_MAX_SEGMENTS = 300
LOUDNESS_WARNING = "Loudness not normalised: could not measure"


def voice_chain(label: str, cleanup, out: str) -> str:
    """Filter for the main voice: cleanup (True = light: 80 Hz high-pass + gentle afftdn; "strong" = CLEANUP_STRONG) or a passthrough."""
    flt = CLEANUP_STRONG if cleanup == "strong" else CLEANUP_FILTER if cleanup else "anull"
    return f"{label}{flt}{out}"


def merge_duck_segments(segments: list[tuple[float, float]], attack: float = 0.2, release: float = 0.4,
                        limit: int = DUCK_MAX_SEGMENTS) -> list[tuple[float, float]]:
    """Merge segments closer than attack + release (the music stays down through short pauses);
    if more than `limit` remain, merge with a 1 s gap until at most `limit` are left."""
    segs = sorted((float(s), float(e)) for s, e in segments if e > s)

    def merge(gap: float) -> list[tuple[float, float]]:
        out: list[tuple[float, float]] = []
        for s, e in segs:
            if out and s - out[-1][1] < gap:
                out[-1] = (out[-1][0], max(out[-1][1], e))
            else:
                out.append((s, e))
        return out

    gap = attack + release
    merged = merge(gap)
    gap = max(gap, 1.0)
    while len(merged) > limit:
        segs = merged
        merged = merge(gap)
        gap += 1.0
    return merged


def duck_db_expr(segments: list[tuple[float, float]], depth_db: float = -12.0, attack: float = 0.2,
                 release: float = 0.4) -> str:
    """Duck gain in dB as an FFmpeg expression of `t` (same math as shared/audioDuck.ts duckGainDb).
    After merging, the segments' [s, e + release] ranges never overlap, so a sum equals duckGainDb's min.
    Empty → '0'."""
    segs = merge_duck_segments(segments, attack, release)
    if not segs:
        return "0"
    d, a, r = depth_db, attack, release
    terms = [
        f"if(between(t,{s:.3f},{e + r:.3f}),if(lt(t,{s + a:.3f}),{d}*(t-{s:.3f})/{a},"
        f"if(lte(t,{e:.3f}),{d},{d}*(1-(t-{e:.3f})/{r}))),0)"
        for s, e in segs
    ]
    return "+".join(terms)


def fade_filters(dur: float, fade_in: float = 0.0, fade_out: float = 0.0) -> str:
    """',afade=…' filters for a clip whose stream starts at 0 (after atrim/asetpts, before adelay); `dur` is the
    clip's length in that stream. Fades are clamped to the clip length."""
    out = ""
    fi = min(max(0.0, float(fade_in or 0.0)), dur)
    fo = min(max(0.0, float(fade_out or 0.0)), dur)
    if fi > 0.001:
        out += f",afade=t=in:st=0:d={fi:.3f}"
    if fo > 0.001:
        out += f",afade=t=out:st={max(0.0, dur - fo):.3f}:d={fo:.3f}"
    return out


def duck_expr(segments: list[tuple[float, float]], depth_db: float = -12.0, attack: float = 0.2,
              release: float = 0.4) -> str:
    """',volume=…:eval=frame' filter that ducks music under the voice; '' when there are no segments (0 dB)."""
    if not merge_duck_segments(segments, attack, release):
        return ""
    return f",volume='pow(10,({duck_db_expr(segments, depth_db, attack, release)})/20)':eval=frame"


_LOUDNORM_KEYS = ("input_i", "input_tp", "input_lra", "input_thresh", "target_offset")


def parse_loudnorm_json(stderr: str) -> Optional[dict]:
    """Last JSON block printed by `loudnorm=print_format=json` → floats; None when missing or not finite."""
    import math

    start = stderr.rfind("{")
    end = stderr.rfind("}")
    if start < 0 or end < start:
        return None
    try:
        data = json.loads(stderr[start:end + 1])
        out = {k: float(data[k]) for k in _LOUDNORM_KEYS}
    except (ValueError, KeyError, TypeError):
        return None
    return out if all(math.isfinite(v) for v in out.values()) else None


def measure_loudness(path: Path) -> Optional[dict]:
    """loudnorm measuring pass: {input_i, input_tp, input_lra, input_thresh, target_offset} or None."""
    try:
        err = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", str(path), "-vn",
                              "-af", f"loudnorm={LOUDNORM_TARGET}:print_format=json", "-f", "null", "-"],
                             capture_output=True, text=True, timeout=1800).stderr
    except (subprocess.TimeoutExpired, OSError):
        return None
    return parse_loudnorm_json(err)


def _lufs(m: dict) -> dict:
    return {"I": round(m["input_i"], 1), "TP": round(m["input_tp"], 1), "LRA": round(m["input_lra"], 1)}


def loudnorm_two_pass(src: Path, dst: Path, job: Optional[Job], on_progress, duration: float) -> dict:
    """`src` (video + PCM audio) → `dst` mp4 at -14 LUFS / -1 dBTP / LRA 11 (two-pass, linear).
    Returns {before, after}; when pass 1 cannot be measured the audio is only encoded and
    {"warning": LOUDNESS_WARNING} is returned."""
    before = measure_loudness(src)
    tail = ["-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(dst)]
    if before is None:
        run_ffmpeg(["-i", str(src), "-map", "0:v?", "-map", "0:a?", "-af", "aresample=48000,aformat=channel_layouts=stereo", *tail],
                   job, duration, on_progress)
        return {"warning": LOUDNESS_WARNING}
    ln = (f"loudnorm={LOUDNORM_TARGET}:measured_I={before['input_i']}:measured_TP={before['input_tp']}"
          f":measured_LRA={before['input_lra']}:measured_thresh={before['input_thresh']}"
          f":offset={before['target_offset']}:linear=true,aresample=48000,aformat=channel_layouts=stereo")
    run_ffmpeg(["-i", str(src), "-map", "0:v?", "-map", "0:a?", "-af", ln, *tail], job, duration, on_progress)
    after = measure_loudness(dst)
    return {"before": _lufs(before), "after": _lufs(after) if after else None}


def _audio_out(out: Path, normalize: bool) -> tuple[list[str], Path]:
    """Audio codec args + render target: PCM into `_mix.mkv` before loudnorm, else AAC straight into the mp4."""
    if normalize:
        return ["-c:a", "pcm_s16le"], out.with_name("_mix.mkv")
    return ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"], out


def _finish_audio(mix: Path, out: Path, normalize: bool, job: Job, on_progress, total: float) -> Optional[dict]:
    """Second stage of a normalised export (render took 0–90 % of the progress)."""
    if not normalize:
        return None
    try:
        return loudnorm_two_pass(mix, out, job, (lambda p: on_progress(0.9 + 0.1 * p)) if on_progress else None, total)
    finally:
        mix.unlink(missing_ok=True)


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
    normalize: bool = False,
    cleanup: bool = False,
    duck_segments: Optional[list[tuple[float, float]]] = None,
) -> Optional[dict]:
    """One FFmpeg command: trim+concat clips -> scale/pad -> ass -> voice cleanup -> amix (ducked) music -> x264,
    then two-pass loudnorm when `normalize` (returns its {before, after} or {warning}).

    video_clips: {path, kind, hasAudio, in, out}; music_clips: {path, in, out, trackStart, volume, duck}.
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
                f"asetpts=PTS-STARTPTS{gain_filter(c)},apad=whole_dur={dur:.3f}[a{i}]"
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
    filters.append(voice_chain("[ca]", cleanup, "[voice]"))
    aout = "[voice]"
    duck = duck_expr(duck_segments or [])
    music_labels = []
    for j, m in enumerate(music_clips):
        dur = max(0.05, m["out"] - m["in"])
        if m["trackStart"] >= total:
            continue
        args += ["-ss", f"{m['in']:.3f}", "-t", f"{dur:.3f}", "-i", str(m["path"])]
        delay = int(round(m["trackStart"] * 1000))
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration={dur:.3f},"
            f"asetpts=PTS-STARTPTS,volume={max(0.0, m.get('volume', 1.0)):.3f}"
            f"{fade_filters(dur, m.get('fadeIn', 0.0), m.get('fadeOut', 0.0))},adelay={delay}|{delay}"
            f"{duck if m.get('duck') else ''}[m{j}]"
        )
        music_labels.append(f"[m{j}]")
        idx += 1
    if music_labels:
        n = len(music_labels) + 1
        # normalize=0: plain sum. (amix's default divides by the inputs still playing, so a fixed make-up gain
        # boosted the voice once shorter inputs ended.)
        filters.append(f"[voice]{''.join(music_labels)}amix=inputs={n}:duration=first:dropout_transition=0:normalize=0[outa]")
        aout = "[outa]"

    if feeder is not None:
        mask = bool(overlay["mask"])
        args += ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H * 2 if mask else H}", "-r", str(fps), "-i", "pipe:0"]
        filters.append(overlay_filter(vout, f"[{idx}:v]", W, H, mask, "premium"))
        vout = "[premium]"
        idx += 1

    audio_args, target = _audio_out(out, normalize)
    args += [
        "-filter_complex", ";".join(filters),
        "-map", vout, "-map", aout,
        "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-r", str(fps), "-pix_fmt", "yuv420p",
        *audio_args, "-t", f"{total:.3f}", str(target),
    ]
    render_progress = (lambda p: on_progress(0.9 * p)) if (normalize and on_progress) else on_progress
    run_ffmpeg(args, job, total, render_progress, env=fontconfig_env() if ass_file is not None else None, feeder=feeder)
    return _finish_audio(target, out, normalize, job, on_progress, total)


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
    normalize: bool = False,
    cleanup: bool = False,
    duck_segments: Optional[list[tuple[float, float]]] = None,
) -> Optional[dict]:
    """Video = compositor frames (pipe:0) [+ libass captions]; audio = main voice
    (concatenated in timeline order, time-stretched for speed, optional cleanup) + extra sources
    (overlay audio, music, sound effects) placed with adelay and mixed; ducked music follows
    `duck_segments`. With `normalize`, a two-pass loudnorm follows (returns {before, after} or {warning}).

    main_audio: [{path|None, in, out, speed}] in timeline order (None = silence)
    extra_audio: [{path, in, out, speed, start, volume, duck?}]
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
                           f"asetpts=PTS-STARTPTS{atempo_chain(speed)}{gain_filter(a)},apad=whole_dur={dur:.3f}[m{i}]")
            idx += 1
        else:
            filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur:.3f}[m{i}]")
        labels.append(f"[m{i}]")
    if labels:
        filters.append(f"{''.join(labels)}concat=n={len(labels)}:v=0:a=1,apad=whole_dur={total:.3f}[mainraw]")
    else:
        filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={total:.3f}[mainraw]")
    filters.append(voice_chain("[mainraw]", cleanup, "[main]"))
    duck = duck_expr(duck_segments or [])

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
                       f"asetpts=PTS-STARTPTS{atempo_chain(speed)},volume={a.get('volume', 1.0):.3f}"
                       f"{fade_filters(span / speed, a.get('fadeIn', 0.0), a.get('fadeOut', 0.0))},adelay={delay}|{delay}"
                       f"{duck if a.get('duck') else ''}[x{j}]")
        mix.append(f"[x{j}]")
        idx += 1
    if len(mix) > 1:
        filters.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:dropout_transition=0:normalize=0[aout]")  # plain sum, see above
    else:
        filters.append("[main]anull[aout]")

    vout = "[0:v]format=yuv420p"
    if ass_file is not None:
        fonts = f":fontsdir='{escape_filter_path(FONTS_DIR)}'" if FONTS_DIR.exists() else ""
        vout += f",ass='{escape_filter_path(ass_file)}'{fonts}"
    filters.append(vout + "[vout]")

    audio_args, target = _audio_out(out, normalize)
    args += ["-filter_complex", ";".join(filters), "-map", "[vout]", "-map", "[aout]",
             "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-r", str(fps), "-pix_fmt", "yuv420p",
             *audio_args, "-t", f"{total:.3f}", str(target)]
    render_progress = (lambda p: on_progress(0.9 * p)) if (normalize and on_progress) else on_progress
    run_ffmpeg(args, job, total, render_progress, env=fontconfig_env() if ass_file is not None else None, feeder=feeder)
    return _finish_audio(target, out, normalize, job, on_progress, total)

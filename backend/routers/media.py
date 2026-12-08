"""Upload, validate, probe and post-process media (proxy, thumbnail, waveform)."""
from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from config import (AUDIO_EXTS, CACHE_DIR, IMAGE_EXTS, MAX_UPLOAD_BYTES, MAX_VIDEO_SECONDS, PREVIEWS_DIR, SUPPORTED_TEXT,
                    UPLOADS_DIR, VIDEO_EXTS)
from jobs import FriendlyError, Job, create_job, run_job
from services import anim, ffmpeg_service, media_store

router = APIRouter(prefix="/api/media", tags=["media"])

IMAGE_DURATION = 5.0


def _kind_for(ext: str) -> str:
    if ext in VIDEO_EXTS:
        return "video"
    if ext in IMAGE_EXTS:
        return "image"
    if ext in AUDIO_EXTS:
        return "audio"
    raise FriendlyError("unsupported", f'"{ext or "This"}" files are not supported. {SUPPORTED_TEXT}', ext=ext)


@router.post("/upload")
async def upload(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    previewHeight: int = Form(540),
):
    name = Path(file.filename or "video.mp4").name
    ext = Path(name).suffix.lower()
    kind = _kind_for(ext)
    media_id = uuid.uuid4().hex[:12]
    dst = UPLOADS_DIR / f"{media_id}{ext}"

    # Stream to disk while enforcing the size limit.
    size = 0
    with dst.open("wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                out.close()
                dst.unlink(missing_ok=True)
                raise FriendlyError("too_big", f"This file is over {MAX_UPLOAD_BYTES // (1024 * 1024)} MB. "
                                    "Please export a smaller copy and try again.")
            out.write(chunk)

    meta = describe(dst, kind, name, media_id, size, previewHeight)
    media_store.save_meta(media_id, meta)
    kind, duration = meta["kind"], meta["duration"]

    if kind == "video" and duration > MAX_VIDEO_SECONDS + 0.5:
        raise FriendlyError("too_long", f"This video is {duration / 60:.0f} minutes long. The limit is "
                            f"{MAX_VIDEO_SECONDS / 60:.0f} minutes so captions and export stay fast on your computer.",
                            mediaId=media_id, duration=duration)

    return _start_processing(media_id, background)


@router.post("/{media_id}/truncate")
def truncate_first(media_id: str, background: BackgroundTasks):
    """'Use first 10 minutes' action for too-long uploads."""
    meta = media_store.load_meta(media_id)
    src = media_store.source_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    tmp = src.with_name(f"{media_id}.cut{src.suffix}")
    ffmpeg_service.truncate(src, tmp, MAX_VIDEO_SECONDS)
    tmp.replace(src)
    info = ffmpeg_service.probe(src)
    meta["duration"] = round(min(info["duration"], MAX_VIDEO_SECONDS), 3)
    media_store.save_meta(media_id, meta)
    return _start_processing(media_id, background)


@router.get("/{media_id}")
def get_media(media_id: str):
    info = media_store.public_info(media_id)
    if not info:
        raise HTTPException(404, "Media not found")
    return info


@router.get("/{media_id}/thumbs")
def get_thumbs(media_id: str):
    """Filmstrip thumbnails for the timeline: {interval, urls}. Generated once."""
    meta = media_store.load_meta(media_id)
    src = media_store.source_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    if meta["kind"] == "image":
        return {"interval": 0, "urls": [f"/data/previews/{media_id}.jpg"]}
    if meta["kind"] != "video":
        return {"interval": 0, "urls": []}
    interval, files = ffmpeg_service.make_filmstrip(
        media_store.preview_path(media_id) if meta.get("previewReady") else src,
        PREVIEWS_DIR / f"{media_id}_thumbs", meta["duration"])
    return {"interval": interval, "urls": [f"/data/previews/{media_id}_thumbs/{f}" for f in files]}


def describe(dst: Path, kind: str, name: str, media_id: str, size: int, preview_height: int) -> dict:
    """Probe an uploaded file into media meta. GIF/WebP: animated → looping video, else a PNG-able photo."""
    extra: dict = {}
    if dst.suffix.lower() in (".gif", ".webp"):
        a = anim.inspect(dst)
        if a is None:
            dst.unlink(missing_ok=True)
            raise FriendlyError("unsupported", f'We could not read "{name}". {SUPPORTED_TEXT}')
        if a["animated"]:
            kind = "video"
            extra = {"animated": True, "alpha": a["alpha"], "frames": a["frames"]}
            if dst.suffix.lower() == ".webp":  # FFmpeg can't decode animated WebP: convert once.
                mov = dst.with_name(f"{media_id}.anim.mov")
                anim.animated_to_mov(dst, mov)
                extra["decodeFile"] = mov.name
            return {"id": media_id, "kind": kind, "name": name, "file": dst.name, "size": size,
                    "duration": round(a["duration"], 3), "width": a["width"], "height": a["height"], "hasAudio": False,
                    "previewReady": False, "previewHeight": preview_height, **extra}
        if dst.suffix.lower() == ".gif":  # single-frame GIF → PNG (everything reads PNG)
            png = dst.with_suffix(".png")
            anim.to_png(dst, png)
            dst.unlink(missing_ok=True)
            dst = png
        extra = {"alpha": a["alpha"]}
    try:
        info = ffmpeg_service.probe(dst)
    except FriendlyError:
        dst.unlink(missing_ok=True)
        raise FriendlyError("unsupported", f'We could not read "{name}". It may be damaged or use an unusual codec. {SUPPORTED_TEXT}')
    if kind == "video" and not info["hasVideo"]:
        dst.unlink(missing_ok=True)
        raise FriendlyError("unsupported", f'We could not find a video picture in "{name}". {SUPPORTED_TEXT}')
    if kind == "image" and dst.suffix.lower() == ".png":
        extra.setdefault("alpha", info["alpha"])
    if kind == "video":
        extra.update({"alpha": info["alpha"], "codec": info["codec"]})
        if info["decodeArgs"]:
            extra["decodeArgs"] = info["decodeArgs"]
    return {
        "id": media_id, "kind": kind, "name": name, "file": dst.name, "size": size,
        "duration": round(IMAGE_DURATION if kind == "image" else info["duration"], 3),
        "width": info["width"], "height": info["height"],
        "hasAudio": info["hasAudio"] if kind != "image" else False,
        "previewReady": False, "previewHeight": preview_height, **extra,
    }


BROWSER_CODECS = {"h264", "vp8", "vp9", "av1"}


def _start_processing(media_id: str, background: BackgroundTasks) -> dict:
    meta = media_store.load_meta(media_id)
    assert meta
    job = create_job("media")
    background.add_task(run_job, job, _process, media_id)
    return {
        "mediaId": media_id, "duration": meta["duration"], "width": meta["width"], "height": meta["height"],
        "kind": meta["kind"], "jobId": job.id, "media": media_store.public_info(media_id),
    }


def _process(job: Job, media_id: str) -> dict:
    """Background: proxy (video) -> thumbnail -> audio/waveform/speech check."""
    meta = media_store.load_meta(media_id)
    src = media_store.source_path(media_id)
    assert meta and src
    kind, duration = meta["kind"], meta["duration"]

    dec = media_store.decode_path(media_id) or src
    dec_args = meta.get("decodeArgs") or []
    if kind == "video":
        h = int(meta.get("previewHeight") or 540)
        if meta.get("alpha") or meta.get("animated"):
            # Transparent / animated: WebM VP9 with alpha, which browsers draw with transparency.
            job.update(0.0, "Making transparent preview copy")
            meta["previewExt"] = "webm"
            media_store.save_meta(media_id, meta)
            ffmpeg_service.make_alpha_proxy(dec, media_store.preview_path(media_id), h, duration, job,
                                            lambda p: job.update(p * 0.7), dec_args, bool(meta.get("hasAudio")))
            meta["previewReady"] = True
        elif (h > 0 and min(meta.get("width") or h, meta.get("height") or h) > h) or meta.get("codec", "h264") not in BROWSER_CODECS:
            job.update(0.0, f"Making smooth preview copy ({h or 720}p)")
            meta["previewExt"] = "mp4"
            ffmpeg_service.make_proxy(src, media_store.preview_path(media_id), h or 720, duration, job,
                                      lambda p: job.update(p * 0.7))
            meta["previewReady"] = True
        media_store.save_meta(media_id, meta)

    if kind == "video":
        job.update(0.7, "Making timeline thumbnails")
        ffmpeg_service.make_filmstrip(media_store.preview_path(media_id) if meta.get("previewReady") else src,
                                      PREVIEWS_DIR / f"{media_id}_thumbs", duration)
    if kind in ("video", "image"):
        ffmpeg_service.make_thumbnail(dec, media_store.thumb_path(media_id), 0.0 if kind == "image" else min(1.0, duration / 3), dec_args)

    if kind in ("video", "audio") and meta.get("hasAudio"):
        job.update(0.72, "Reading audio")
        wav = CACHE_DIR / f"{media_id}.wav"
        ffmpeg_service.extract_audio(src, wav, job, duration, lambda p: job.update(0.72 + p * 0.18))
        peaks = ffmpeg_service.waveform_peaks(wav, 20)
        media_store.peaks_path(media_id).write_text(__import__("json").dumps(peaks))
        if kind == "video":
            job.update(0.92, "Checking for speech")
            regions = ffmpeg_service.detect_speech_regions_ffmpeg(wav)
            meta["hasSpeech"] = sum(e - s for s, e in regions) > 0.5
            meta["speechRegions"] = [[round(s, 2), round(e, 2)] for s, e in regions]
    elif kind == "video":
        meta["hasSpeech"] = False
    meta["ready"] = True
    media_store.save_meta(media_id, meta)
    job.update(1.0, "Ready")
    return media_store.public_info(media_id)


# ---------------------------------------------------------------------------
# Derived media: background removed (photos) and reversed (videos)
# ---------------------------------------------------------------------------

def _derived(src_meta: dict, path: Path, name: str, kind: str, job: Job, base: float, **extra) -> dict:
    """Register a new media file made from another one, process it, return its public info."""
    info = ffmpeg_service.probe(path)
    media_id = path.name.split(".")[0]
    meta = {"id": media_id, "kind": kind, "name": name, "file": path.name, "size": path.stat().st_size,
            "duration": IMAGE_DURATION if kind == "image" else round(info["duration"], 3),
            "width": info["width"], "height": info["height"], "hasAudio": kind == "video" and info["hasAudio"],
            "previewReady": False, "previewHeight": src_meta.get("previewHeight", 540), "alpha": info["alpha"] or kind == "image",
            "codec": info["codec"], "derivedFrom": src_meta["id"], **extra}
    if info.get("decodeArgs"):  # e.g. VP9 WebM keeps its alpha only with the libvpx decoder (preview copy + export)
        meta["decodeArgs"] = info["decodeArgs"]
    media_store.save_meta(media_id, meta)

    class Sub:  # scales progress into [base, 1]; everything else goes to the real job (cancel, ffmpeg process)
        def update(self, p=None, step=None):  # noqa: E301
            job.update(None if p is None else base + (1 - base) * p, step)
        def __getattr__(self, k):  # noqa: E301
            return getattr(job, k)
        def __setattr__(self, k, v):  # noqa: E301
            setattr(job, k, v)
    return _process(Sub(), media_id)  # type: ignore[arg-type]


@router.post("/{media_id}/remove-bg")
def remove_bg(media_id: str, background: BackgroundTasks):
    meta = media_store.load_meta(media_id)
    src = media_store.source_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    if meta["kind"] != "image":
        raise FriendlyError("not_photo", "Remove background works on photos only.")

    def work(job: Job) -> dict:
        new_id = uuid.uuid4().hex[:12]
        dst = UPLOADS_DIR / f"{new_id}.png"
        anim.remove_background(src, dst, lambda p, step: job.update(p * 0.85, step))
        stem = Path(meta["name"]).stem
        return _derived(meta, dst, f"{stem} (no background).png", "image", job, 0.85)

    job = create_job("remove-bg")
    background.add_task(run_job, job, work)
    return {"jobId": job.id}


class CutoutRequest(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    engine: str = "rvm"  # "rvm" = video matting (fast, steady edges); "u2net" = still-image model (slow, used if rvm is missing)
    detailed: bool = True  # rvm: work at a higher internal size (keeps thin parts like a sleeve cuff; about 2x the time)
    fast: bool = False   # u2net only: model on every 2nd frame (about 2x faster); masks in between are blended


CUTOUT_MAX_SECONDS = 120


@router.get("/{media_id}/subject")
def subject(media_id: str):
    """Where the person is in a video or photo (for auto-reframe): {x, y, top, bottom, x0, x1} as 0..1, or {"subject": null}."""
    meta = media_store.load_meta(media_id)
    src = media_store.decode_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    if meta["kind"] == "audio":
        raise FriendlyError("not_visual", "This file has no picture.")
    found = anim.find_subject(src, float(meta.get("duration") or 0) if meta["kind"] == "video" else 0.0, meta.get("decodeArgs"))
    return {"subject": found}


@router.post("/{media_id}/cutout")
def cutout(media_id: str, req: CutoutRequest, background: BackgroundTasks):
    """Person cut-out (transparent video) of [start, end) of a video, at its full resolution and frame rate."""
    meta = media_store.load_meta(media_id)
    src = media_store.decode_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    if meta["kind"] != "video":
        raise FriendlyError("not_video", "Text behind person works on videos only.")
    end = min(req.end, float(meta.get("duration") or req.end))
    if end - req.start < 0.1:
        raise FriendlyError("bad_range", "Pick a time range inside the video.")
    if end - req.start > CUTOUT_MAX_SECONDS:
        raise FriendlyError("too_long", f"Cut out at most {CUTOUT_MAX_SECONDS // 60} minutes at a time. Pick a shorter range.")

    def work(job: Job) -> dict:
        new_id = uuid.uuid4().hex[:12]
        dst = UPLOADS_DIR / f"{new_id}.webm"
        job.update(0.0, "Starting")
        step = lambda p, step: job.update(p * 0.85, step)  # noqa: E731
        matter = None
        if req.engine == "rvm":
            try:
                matter = anim.VideoMatter(step, detailed=req.detailed)
            except (FriendlyError, ImportError):
                matter = None  # offline and no model yet: fall back to the slower model below
        if matter is not None:
            anim.cut_out_person(src, dst, req.start, end - req.start, meta["width"], meta["height"], meta.get("decodeArgs"),
                                job, step, mask_fn=matter, clean=False)
        else:
            anim.cut_out_person(src, dst, req.start, end - req.start, meta["width"], meta["height"], meta.get("decodeArgs"),
                                job, step, every=2 if req.fast else 1)
        stem = Path(meta["name"]).stem
        return _derived(meta, dst, f"{stem} (person {req.start:.1f}-{end:.1f}s).webm", "video", job, 0.85,
                        cutoutOf=media_id, cutoutStart=round(req.start, 3))

    job = create_job("cutout")
    background.add_task(run_job, job, work)
    return {"jobId": job.id}


@router.post("/{media_id}/reverse")
def reverse(media_id: str, background: BackgroundTasks):
    meta = media_store.load_meta(media_id)
    src = media_store.decode_path(media_id)
    if not meta or not src:
        raise HTTPException(404, "Media not found")
    if meta["kind"] != "video":
        raise FriendlyError("not_video", "Reverse works on videos only.")
    if meta["duration"] > 120:
        raise FriendlyError("too_long", "Reverse works on clips up to 2 minutes. Trim or split the video first.")

    def work(job: Job) -> dict:
        new_id = uuid.uuid4().hex[:12]
        alpha = bool(meta.get("alpha") or meta.get("animated"))
        dst = UPLOADS_DIR / f"{new_id}.{'mov' if alpha else 'mp4'}"
        job.update(0.0, "Reversing")
        ffmpeg_service.reverse_video(src, dst, meta["duration"], job, lambda p: job.update(p * 0.6), alpha,
                                     meta.get("decodeArgs"), bool(meta.get("hasAudio")))
        stem = Path(meta["name"]).stem
        return _derived(meta, dst, f"{stem} (reversed){dst.suffix}", "video", job, 0.6,
                        animated=bool(meta.get("animated")))

    job = create_job("reverse")
    background.add_task(run_job, job, work)
    return {"jobId": job.id}

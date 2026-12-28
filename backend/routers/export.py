"""Render the final MP4 (captions burned in with libass) + optional .srt/.txt."""
from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks

from config import EXPORTS_DIR
from jobs import FriendlyError, Job, create_job, run_job
from models import Caption, CaptionStyle, ExportRequest
from services import ass_builder, ffmpeg_service, media_store, speech_timing
from services.timeline import resolve_music_clips, resolve_video_clips

router = APIRouter(prefix="/api", tags=["export"])


def safe_name(name: str) -> str:
    name = re.sub(r"[^\w\-. ]+", "", name).strip().replace(" ", "-")
    return (name or "vaarthai-export")[:80].rsplit(".mp4", 1)[0]


@router.post("/export")
def export(req: ExportRequest, background: BackgroundTasks):
    video = resolve_video_clips(req.project.videoTrack)  # validates early (friendly error)
    music = [] if req.project.tracks.music.muted else resolve_music_clips(req.project.musicTrack)
    job = create_job("export")
    background.add_task(run_job, job, _export, req, video, music)
    return {"jobId": job.id}


def _export(job: Job, req: ExportRequest, video: list[dict], music: list[dict]) -> dict:
    W, H = ffmpeg_service.output_size(req.project.ratio, req.resolution)
    out_dir = EXPORTS_DIR / job.id
    out_dir.mkdir(parents=True, exist_ok=True)
    base = safe_name(req.fileName)
    total = sum((c["out"] - c["in"]) / (c.get("speed") or 1.0) for c in video)
    pj = req.project
    compose = needs_compositor(pj)
    if compose:
        if not ffmpeg_service.node_available():
            raise FriendlyError("node_missing", "Overlays, text layers, transitions and effects need Node.js for export. "
                                "Run npm run setup, then export again.")
        # Visual layers may run past the end of the main video (e.g. an end card).
        total = max(total, max((float(l.get("end", 0)) for l in pj.layers if l.get("kind") != "sfx"), default=0.0))
    captions = [c for c in req.project.captions if c.start < total]

    burn = req.burnIn and captions and not req.project.tracks.captions.hidden
    use_canvas = req.mode == "quality" and ffmpeg_service.node_available()
    if req.mode == "quality" and not use_canvas and any(is_canvas(c) for c in captions):
        job.warnings.append("Premium and stacked styles need Node.js (npm run setup). They were exported as simple styles.")
    premium = [c for c in captions if is_canvas(c)] if (burn and (use_canvas or compose)) else []
    simple = [premium_to_simple(c) if c.style.premium else c for c in captions if c not in premium] if burn else []

    ass_file = None
    if simple:
        job.update(0.0, "Preparing captions")
        ass_file = out_dir / "captions.ass"
        ass_file.write_text(ass_builder.build_ass(simple, W, H), encoding="utf-8")

    if compose:
        job.update(0.01, f"Rendering {W}×{H}")
        out = out_dir / f"{base}.mp4"
        job_file = out_dir / "compose.json"
        job_file.write_text(json.dumps(compose_job(pj, video, premium, W, H, req.fps, total)), encoding="utf-8")
        main_audio, extra_audio = gather_audio(pj, video, music)
        ducks = duck_segments(job, pj, video, any(a.get("duck") for a in extra_audio))
        loud = ffmpeg_service.render_composite(job_file, out_dir / "compose.log", (W, H), req.fps, total, main_audio,
                                               extra_audio, ass_file, out, job, lambda p: job.update(0.01 + p * 0.98),
                                               normalize=req.audio.normalize, cleanup=("strong" if req.audio.strong else True) if req.audio.cleanup else False,
                                               duck_segments=ducks)
        return finish(job, req, out, out_dir, base, captions, W, H, loud)

    overlay = None
    if premium:
        job_file = out_dir / "overlay.json"
        job_file.write_text(json.dumps({
            "width": W, "height": H, "fps": req.fps, "duration": total,
            "captions": [render_caption(c) for c in premium],
        }), encoding="utf-8")
        overlay = {"job": job_file, "log": out_dir / "overlay.log",
                   "mask": any((c.style.premium or {}).get("box", {}).get("frost") for c in premium)}

    ducks = duck_segments(job, pj, video, any(m.get("duck") for m in music))
    job.update(0.01, f"Rendering {W}×{H}")
    out = out_dir / f"{base}.mp4"
    loud = ffmpeg_service.render_export(video, music, (W, H), req.fps, ass_file, out, job,
                                        lambda p: job.update(0.01 + p * 0.98), background=req.project.background,
                                        hide_video=req.project.tracks.video.hidden, mute_video=req.project.tracks.video.muted,
                                        overlay=overlay, normalize=req.audio.normalize, cleanup=("strong" if req.audio.strong else True) if req.audio.cleanup else False,
                                        duck_segments=ducks)

    return finish(job, req, out, out_dir, base, captions, W, H, loud)


def duck_segments(job: Job, pj, video: list[dict], any_duck: bool) -> list[tuple[float, float]]:
    """Speech_Segments of the main voice (timeline audio, Adaptive_Threshold) when a music clip ducks."""
    if not any_duck or pj.tracks.video.muted:
        return []
    job.update(0.005, "Finding the voice")
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "voice.wav"
        ffmpeg_service.build_timeline_audio(video, wav, job)
        return speech_timing.voice_segments(wav)


def finish(job: Job, req: ExportRequest, out, out_dir, base, captions, W, H, loud: dict | None = None) -> dict:
    result = {"video": f"/data/exports/{job.id}/{out.name}", "width": W, "height": H,
              "sizeBytes": out.stat().st_size}
    if loud:
        if loud.get("warning"):
            job.warnings.append(loud["warning"])
        elif loud.get("before") and loud.get("after"):
            result["loudness"] = {"before": loud["before"], "after": loud["after"]}
    if req.extras.srt:
        (out_dir / f"{base}.srt").write_text(ass_builder.build_srt(captions), encoding="utf-8")
        result["srt"] = f"/data/exports/{job.id}/{base}.srt"
    if req.extras.txt:
        (out_dir / f"{base}.txt").write_text(ass_builder.build_txt(captions), encoding="utf-8")
        result["txt"] = f"/data/exports/{job.id}/{base}.txt"
    job.update(1.0, "Done")
    return result


def is_canvas(c: Caption) -> bool:
    """Drawn by the canvas renderer: premium style or stacked lines (frontend isCanvasCaption)."""
    return bool(c.style.premium) or (c.stacked and bool(c.lines))


def render_caption(c: Caption) -> dict:
    """Caption in the shape shared/captionRenderer.ts expects (same as frontend toRenderCaption)."""
    out = {"id": c.id, "text": c.text, "start": c.start, "end": c.end, "x": c.x, "y": c.y, "maxWidth": c.maxWidth,
           "align": c.style.align,
           "words": [w.model_dump(exclude_none=True) for w in (c.words or [])] or None, "preset": c.style.premium or {}}
    if c.stacked and c.lines:
        out["lines"] = c.lines
        out["lineTiming"] = c.lineTiming
        if c.lineIn:
            out["lineIn"] = c.lineIn
        if c.numberPop:
            out["numberPop"] = c.numberPop
    if c.followVideo:
        out["followVideo"] = True
    return out


# Premium font -> closest libass caption font (fast export).
_FAST_FONT = {"Montserrat": "Montserrat", "Poppins": "Poppins", "Anton": "Anton", "Bebas Neue": "Bebas Neue",
              "Archivo Black": "Archivo Black", "Inter": "Inter", "Instrument Serif": "Inter"}


def premium_to_simple(c: Caption) -> Caption:
    """Approximate a premium preset with the simple (libass) style for fast export."""
    p = c.style.premium or {}
    fill = p.get("fill", {})
    color = fill.get("color") if fill.get("type") == "solid" else (fill.get("stops") or [[0, "#ffffff"]])[len(fill.get("stops") or [1]) // 2][1]
    active = p.get("active", {})
    pill = active.get("pill")
    box = p.get("box")
    stroke = p.get("stroke")
    style = CaptionStyle(
        font=_FAST_FONT.get(p.get("font", ""), "Poppins"),
        size=round(p.get("sizePctOfWidth", 7) / 100 * 1080),
        color=color if isinstance(color, str) and color.startswith("#") else "#ffffff",
        highlightColor=(pill or {}).get("color") or active.get("color") or "#3ee0b5",
        stroke=(stroke or {}).get("color", "#000000"),
        strokeWidth=round((stroke or {}).get("widthEm", 0.06) * 64, 1),
        bg="#0e0e128c" if box else None,
        animation="pop" if (p.get("entrance") or {}).get("type") == "spring-pop" else "fade",
        wordHighlight=bool(pill or active.get("color")),
    )
    text = c.text.upper() if p.get("case") == "upper" else c.text
    return c.model_copy(update={"style": style, "text": text})


# ---------------------------------------------------------------------------
# Storytelling (compositor) export helpers
# ---------------------------------------------------------------------------

SFX_DIR = Path(__file__).resolve().parents[2] / "assets" / "sfx"


def frame_active(f) -> bool:
    """A main-clip frame that differs from the plain fit (zoom / pan / offset)."""
    if not f:
        return False
    opacity = f.get("opacity")
    return (abs((f.get("scale") or 1) - 1) > 1e-3 or (opacity is not None and opacity < 0.999)
            or any(abs(f.get(k) or 0) > 1e-3 for k in ("panX", "panY", "x", "y", "rotation", "cropL", "cropT", "cropR", "cropB")))


def needs_compositor(pj) -> bool:
    """Layers, transitions, effects, speed changes or a framed clip need the full canvas compositor."""
    return bool(pj.layers) or any(
        (c.speed or 1.0) != 1.0 or c.effects or c.transitionIn or frame_active(c.frame)
        or any(frame_active(r.get("frame")) for r in (c.frames or [])) for c in pj.videoTrack)


def _media_file(mid: str) -> dict:
    meta = media_store.load_meta(mid)
    path = media_store.source_path(mid)
    if not meta or not path:
        raise FriendlyError("missing_media", "A layer points to a file that no longer exists. Remove it and import it again.")
    return {"path": str(media_store.decode_path(mid) or path), "audioPath": str(path), "kind": meta["kind"],
            "width": meta.get("width"), "height": meta.get("height"), "hasAudio": meta.get("hasAudio", False),
            "inputArgs": meta.get("decodeArgs") or [], "duration": meta.get("duration")}


def compose_job(pj, video: list[dict], premium: list[Caption], W: int, H: int, fps: int, total: float) -> dict:
    """Scene in the shape shared/compositor.ts expects + media files on disk."""
    files: dict[str, dict] = {}
    for c in pj.videoTrack:
        files[c.mediaId] = _media_file(c.mediaId)
    visual = [l for l in pj.layers if l.get("kind") in ("media", "text", "adjust")]
    for l in visual:
        if l.get("kind") == "media":
            files[l["mediaId"]] = _media_file(l["mediaId"])
        for key in ("logo", "image"):  # images used by text templates
            mid = (l.get("data") or {}).get(key)
            if mid and media_store.valid_id(mid) and media_store.load_meta(mid):
                files[mid] = _media_file(mid)
    clips, t = [], 0.0
    for c in sorted(pj.videoTrack, key=lambda c: c.trackStart):
        clips.append({"id": c.id, "mediaId": c.mediaId, "trackStart": t, "in": c.in_, "out": c.out,
                      "speed": c.speed or 1.0, "effects": c.effects, "transitionIn": c.transitionIn, "frame": c.frame,
                      # ranges are timeline seconds: follow the clip when the track is packed
                      "frames": [{**r, "start": r.get("start", 0) + t - c.trackStart, "end": r.get("end", 0) + t - c.trackStart}
                                 for r in (c.frames or [])] or None})
        t += c.duration
    return {
        "width": W, "height": H, "fps": fps, "duration": total, "files": files,
        "scene": {
            "background": pj.background,
            "media": [{"id": k, "kind": v["kind"], "width": v["width"], "height": v["height"]} for k, v in files.items()],
            "videoTrack": clips,
            "layers": visual,
            "tracks": pj.layerTracks,
            "captions": [render_caption(c) for c in premium],
            "hideVideo": pj.tracks.video.hidden,
            "hideCaptions": pj.tracks.captions.hidden,
        },
    }


def gather_audio(pj, video: list[dict], music: list[dict]) -> tuple[list[dict], list[dict]]:
    """Main voice (timeline order) + overlays / music / sound effects."""
    muted_main = pj.tracks.video.muted
    main = [{"path": (c["path"] if c["kind"] == "video" and c.get("hasAudio") and not muted_main else None),
             "in": c["in"], "out": c["out"], "speed": c.get("speed", 1.0), "volume": c.get("volume", 1.0)} for c in video]
    extra: list[dict] = []
    hidden_tracks = {tr["id"] for tr in pj.layerTracks if tr.get("muted") or tr.get("hidden")}
    for l in pj.layers:
        if l.get("trackId") in hidden_tracks:
            continue
        if l.get("kind") == "media" and float(l.get("volume", 0)) > 0 and not l.get("muted") and l.get("freeze") is None:
            f = _media_file(l["mediaId"])
            if f["hasAudio"]:
                extra.append({"path": f["audioPath"], "in": float(l["in"]), "out": float(l["out"]), "speed": float(l.get("speed", 1)),
                              "start": float(l["start"]), "volume": float(l["volume"])})
        elif l.get("kind") == "sfx":
            p = SFX_DIR / f"{l.get('sfx')}.mp3"
            if p.exists():
                extra.append({"path": str(p), "in": 0.0, "out": float(l["end"]) - float(l["start"]), "speed": 1.0,
                              "start": float(l["start"]), "volume": float(l.get("volume", 1))})
    for m in music:
        extra.append({"path": str(m["path"]), "in": m["in"], "out": m["out"], "speed": 1.0, "start": m["trackStart"], "volume": m["volume"],
                      "duck": m.get("duck", False), "fadeIn": m.get("fadeIn", 0.0), "fadeOut": m.get("fadeOut", 0.0)})
    return main, extra

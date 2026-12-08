"""Caption timing estimated from the audio (services/speech_timing.py)."""
from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

from jobs import FriendlyError, Job, JobCancelled, create_job, run_job
from models import Project
from routers import storytelling
from services import ffmpeg_service, google_transcribe, speech_timing, word_align
from services.timeline import resolve_video_clips

router = APIRouter(prefix="/api/timing", tags=["timing"])


class EstimateReq(BaseModel):
    project: Project
    texts: list[str]


class AlignBlock(BaseModel):
    text: str
    start: float
    end: float


class AlignReq(BaseModel):
    project: Project
    blocks: list[AlignBlock]


@router.post("/align")
def align(req: AlignReq):
    """Time blocks: pasted times are rough anchors, moved to the real pauses in the audio."""
    clips = resolve_video_clips(req.project.videoTrack)
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "speech.wav"
        ffmpeg_service.build_timeline_audio(clips, wav)
        return speech_timing.align(wav, [b.model_dump() for b in req.blocks])


class GoogleCaption(BaseModel):
    id: str
    text: str


class GoogleReq(BaseModel):
    project: Project
    captions: list[GoogleCaption]


def _mask(text: str, keys: list[dict]) -> str:
    for k in keys:
        text = google_transcribe.mask(text, k["key"])
    return google_transcribe.mask(text, "")


def _google_work(job: Job, clips: list[dict], captions: list[dict], keys: list[dict], model: str) -> dict:
    pool = google_transcribe.KeyPool(keys, on_status=storytelling.mark_google_key)
    try:
        with tempfile.TemporaryDirectory() as d:
            wav = Path(d) / "speech.wav"
            job.update(progress=0.02, step="Reading the audio…")
            duration = ffmpeg_service.build_timeline_audio(clips, wav, job)
            heard = google_transcribe.transcribe(wav, duration, None, model, job, pool=pool)
        if not heard:
            raise FriendlyError("google_error", "Google did not hear any words in this video.")
        job.update(progress=0.95, step="Matching your words…")
        out = word_align.time_captions(captions, heard, duration)
        return {**out, "warnings": pool.warnings + list(out.get("warnings") or []), "model": model, "keysUsed": pool.used}
    except FriendlyError as e:
        e.message = _mask(e.message, keys)
        raise
    except JobCancelled:
        raise
    except Exception as e:  # never let a key reach the job error / logs
        raise FriendlyError("google_error", _mask(str(e) or e.__class__.__name__, keys)) from None


@router.post("/google")
def google(req: GoogleReq, background: BackgroundTasks):
    """Time with Google: exact word times from Gemini 3.5 Transcribe, matched to the user's own caption words.
    The user's keys are tried in order; a key at its limit or rejected is skipped (google_transcribe.KeyPool)."""
    g = storytelling.google_settings()
    if not g["keys"]:
        raise FriendlyError("no_key", "Add a Google AI key in Settings.")
    if not req.captions:
        raise FriendlyError("no_captions", "Add captions first.")
    clips = resolve_video_clips(req.project.videoTrack)
    job = create_job("google-timing")
    background.add_task(run_job, job, _google_work, clips, [c.model_dump() for c in req.captions], g["keys"], g["model"])
    return {"jobId": job.id}


@router.post("/estimate")
def estimate(req: EstimateReq):
    clips = resolve_video_clips(req.project.videoTrack)
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "speech.wav"
        ffmpeg_service.build_timeline_audio(clips, wav)
        return speech_timing.estimate(wav, req.texts)


class SegmentsReq(BaseModel):
    project: Project


@router.post("/segments")
def segments(req: SegmentsReq):
    """Speech_Segments of the main voice, for the preview's approximate music ducking."""
    clips = resolve_video_clips(req.project.videoTrack)
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "speech.wav"
        ffmpeg_service.build_timeline_audio(clips, wav)
        return {"segments": [{"start": round(s, 3), "end": round(e, 3)} for s, e in speech_timing.voice_segments(wav)]}

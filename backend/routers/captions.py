"""Caption generation (Whisper + Tanglish), timing sync and script conversion."""
from __future__ import annotations

import json

from fastapi import APIRouter, BackgroundTasks

from config import CACHE_DIR
from jobs import FriendlyError, Job, create_job, run_job
from models import ConvertRequest, GenerateRequest, SyncRequest
from services import transcript_filter
from services import ffmpeg_service, media_store, tanglish_service, timing_service, whisper_service
from services.timeline import resolve_video_clips, timeline_key

router = APIRouter(prefix="/api/captions", tags=["captions"])


def _timeline_audio(clips: list[dict], job: Job | None, on_progress=None):
    """Build (or reuse) the speech-audio wav for a video track."""
    key = timeline_key(clips)
    wav = CACHE_DIR / f"tl_{key}.wav"
    total = sum((c["out"] - c["in"]) / (c.get("speed") or 1.0) for c in clips)
    if not wav.exists():
        tmp = wav.with_suffix(".tmp.wav")
        ffmpeg_service.build_timeline_audio(clips, tmp, job, on_progress)
        tmp.replace(wav)
    return key, wav, total


@router.post("/generate")
def generate(req: GenerateRequest, background: BackgroundTasks):
    clips = resolve_video_clips(req.projectTimeline.videoTrack)
    if not clips:
        raise FriendlyError("no_media", "Add a video to the timeline first.")
    job = create_job("captions")
    background.add_task(run_job, job, _generate, req, clips)
    return {"jobId": job.id}


def _generate(job: Job, req: GenerateRequest, clips: list[dict]) -> dict:
    opts = req.options
    job.update(0.01, "Extracting audio")
    key, wav, total = _timeline_audio(clips, job, lambda p: job.update(0.01 + p * 0.07))

    if not whisper_service.MOCK_WHISPER:
        job.update(0.08, "Checking speech model")
        whisper_service.ensure_model(job, lambda p: job.update(0.08 + p * 0.0))
        job.update(0.08, "Loading speech model")
        whisper_service._get_model()
    job.update(0.08, "Listening to speech (this can take a few minutes)")
    # Stream rough captions to the UI while Whisper works (offline spelling;
    # replaced by the final LLM-written captions at the end).
    preview: list[dict] = []

    def on_segment(seg: dict) -> None:
        text = seg["text"]
        if opts.language == "tanglish":
            text = tanglish_service.transliterate(text, req.spellingStyle)
        words = timing_service.map_words(seg["words"], text, seg["start"], seg["end"])
        preview.extend(timing_service.chunk_captions([words], opts, opts.style))
        job.partial = {"captions": list(preview)}

    segments = whisper_service.transcribe(wav, opts.language, total, job, lambda p: job.update(0.08 + p * 0.55),
                                          on_segment)
    segments, removed = transcript_filter.clean_segments(segments)
    if removed:
        job.warnings.append(f"{removed} words removed (other scripts or repeated loops).")
    if not segments:
        raise FriendlyError("no_speech", "We could not hear anyone speaking in this video. "
                            "You can still import or paste captions yourself.")

    # Convert text (timings never go through the LLM).
    if opts.language == "tanglish":
        job.update(0.64, "Writing Tanglish")
        converted = tanglish_service.to_tanglish(
            [{"id": s["id"], "text": s["text"]} for s in segments], req.spellingStyle, req.wordList,
            job, lambda p: job.update(0.64 + p * 0.24), job.warnings,
        )
    else:
        converted = {s["id"]: tanglish_service.apply_word_list(s["text"], req.wordList) for s in segments}

    segments_words: list[list[dict]] = []
    for s in segments:
        text = converted.get(s["id"]) or s["text"]
        segments_words.append(timing_service.map_words(s["words"], text, s["start"], s["end"]))

    # Cache the transcript so "Sync timing to audio" can align pasted text later.
    (CACHE_DIR / f"tr_{key}.json").write_text(json.dumps(
        [w for ws in segments_words for w in ws], ensure_ascii=False))

    if opts.mode == "keyphrases":
        job.update(0.9, "Picking key phrases")
        words = [w for ws in segments_words for w in ws]
        phrases = tanglish_service.pick_key_phrases(words, total)
        if not tanglish_service.ollama_status()["running"]:
            job.warnings.append("Ollama is not running, so key phrases were picked automatically (numbers and questions first).")
        job.update(1.0, "Done")
        return {"captions": [], "phrases": phrases, "warnings": job.warnings}

    captions = timing_service.chunk_captions(segments_words, opts, opts.style)

    if opts.autoKeywords or opts.autoEmoji:
        job.update(0.9, "Adding highlights and emoji")
        items = [{"id": c["id"], "text": c["text"].replace("\n", " ")} for c in captions]
        if opts.autoKeywords:
            kws = tanglish_service.pick_keywords(items)
            for c in captions:
                kw = kws.get(c["id"], "").lower().strip(".,!?")
                for w in c["words"]:
                    if kw and w["text"].lower().strip(".,!?") == kw:
                        w["emphasis"] = True
                        break
        if opts.autoEmoji:
            emojis = tanglish_service.pick_emojis(items)
            for c in captions:
                if emojis.get(c["id"]):
                    c["text"] = c["text"] + " " + emojis[c["id"]]
        if not tanglish_service.ollama_status()["running"]:
            job.warnings.append("Keyword highlight and emoji need Ollama, so they were skipped.")

    job.update(1.0, "Done")
    return {"captions": captions, "warnings": job.warnings, "wordsRemoved": removed}


@router.post("/sync")
def sync(req: SyncRequest):
    """Time plain text lines to speech. Uses the Whisper transcript when one
    exists for this timeline (difflib alignment), else VAD speech regions."""
    lines = [l for l in req.lines if l.strip()]
    if not lines:
        return {"captions": []}
    clips: list[dict] = []
    if req.projectTimeline and req.projectTimeline.videoTrack:
        clips = resolve_video_clips(req.projectTimeline.videoTrack)
    elif req.mediaId:
        meta = media_store.load_meta(req.mediaId)
        path = media_store.source_path(req.mediaId)
        if not meta or not path:
            raise FriendlyError("missing_media", "Video not found.")
        clips = [{"path": path, "kind": meta["kind"], "hasAudio": meta.get("hasAudio"), "in": 0.0,
                  "out": meta["duration"], "trackStart": 0.0}]
    if not clips:
        raise FriendlyError("no_media", "Add a video to the timeline first.")

    key, wav, total = _timeline_audio(clips, None)
    tr_file = CACHE_DIR / f"tr_{key}.json"
    transcript = json.loads(tr_file.read_text()) if tr_file.exists() else None
    regions_file = CACHE_DIR / f"vad_{key}.json"
    if regions_file.exists():
        regions = [tuple(r) for r in json.loads(regions_file.read_text())]
    else:
        regions = whisper_service.speech_regions(wav)
        regions_file.write_text(json.dumps(regions))

    timed = timing_service.sync_lines(lines, regions, total, transcript)
    return {
        "captions": [{"text": text, "start": s, "end": e, "words": ws}
                     for text, (s, e, ws) in zip(lines, timed)],
        "usedTranscript": bool(transcript),
    }


@router.post("/convert")
def convert(req: ConvertRequest):
    """Convert caption texts to Tanglish or Tamil script (line breaks kept)."""
    flat: list[str] = []
    shape: list[int] = []
    for t in req.texts:
        parts = t.split("\n")
        shape.append(len(parts))
        flat += parts
    out = tanglish_service.convert(flat, req.to, req.spellingStyle, req.wordList)
    texts, i = [], 0
    for n in shape:
        texts.append("\n".join(out[i:i + n]))
        i += n
    return {"texts": texts}

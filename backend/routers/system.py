"""Setup check, job polling/cancel, and project backups."""
from __future__ import annotations

import json

from fastapi import APIRouter, Body, HTTPException

from config import MAX_UPLOAD_BYTES, MAX_VIDEO_SECONDS, MOCK_WHISPER, OLLAMA_MODEL, PROJECTS_DIR, WHISPER_MODEL
from jobs import get_job
from services import ffmpeg_service, media_store, tanglish_service, whisper_service

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/system/check")
def check():
    ollama = tanglish_service.ollama_status()
    return {
        "ffmpeg": ffmpeg_service.available(),
        "whisper": whisper_service.available(),
        "ollama": ollama["running"],
        "ollamaModelReady": ollama["modelReady"],
        "premium": ffmpeg_service.node_available(),
        "models": {"whisper": WHISPER_MODEL + (" (demo mode)" if MOCK_WHISPER else ""), "llm": OLLAMA_MODEL},
        "limits": {"maxSeconds": MAX_VIDEO_SECONDS, "maxBytes": MAX_UPLOAD_BYTES},
    }


@router.get("/jobs/{job_id}")
def job_status(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return job.to_dict()


@router.delete("/jobs/{job_id}")
def job_cancel(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    job.cancel()
    return job.to_dict()


# Projects live in the browser (IndexedDB); this is a best-effort backup copy
# on disk in data/projects so nothing is lost if the browser data is cleared.
@router.put("/projects/{project_id}")
def save_project(project_id: str, project: dict = Body(...)):
    if not media_store.valid_id(project_id):
        raise HTTPException(400, "Bad id")
    (PROJECTS_DIR / f"{project_id}.json").write_text(json.dumps(project, ensure_ascii=False))
    return {"ok": True}


@router.get("/projects")
def list_projects():
    out = []
    for p in sorted(PROJECTS_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            out.append(json.loads(p.read_text()))
        except json.JSONDecodeError:
            continue
    return out

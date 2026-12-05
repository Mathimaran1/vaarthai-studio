"""Tiny in-memory job registry for long-running background work.

Jobs are created by routers, executed via FastAPI BackgroundTasks (in a worker
thread) and polled by the frontend through `GET /api/jobs/{id}`.
Cancellation is cooperative: workers call `job.check_cancelled()` and any
FFmpeg subprocess registered on the job is killed by `cancel()`.
"""
from __future__ import annotations

import subprocess
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Optional


class JobCancelled(Exception):
    """Raised inside a worker when the user cancelled its job."""


class FriendlyError(Exception):
    """An error with a code the frontend maps to a friendly message + action."""

    def __init__(self, code: str, message: str, **extra: Any):
        super().__init__(message)
        self.code = code
        self.message = message
        self.extra = extra


@dataclass
class Job:
    id: str
    kind: str
    status: str = "queued"  # queued | running | done | error | cancelled
    progress: float = 0.0   # 0..1
    step: str = ""
    result: Any = None
    partial: Any = None  # streamed preview data (e.g. captions while transcribing)
    error: Optional[dict] = None
    warnings: list[str] = field(default_factory=list)
    started_at: float = field(default_factory=time.time)
    eta: Optional[float] = None
    _cancel: threading.Event = field(default_factory=threading.Event, repr=False)
    _procs: list[subprocess.Popen] = field(default_factory=list, repr=False)

    # ---- worker helpers ----
    def update(self, progress: Optional[float] = None, step: Optional[str] = None) -> None:
        self.check_cancelled()
        if step is not None:
            self.step = step
        if progress is not None:
            self.progress = max(0.0, min(1.0, progress))
            elapsed = time.time() - self.started_at
            if self.progress > 0.02:
                self.eta = max(0.0, elapsed / self.progress - elapsed)

    def check_cancelled(self) -> None:
        if self._cancel.is_set():
            raise JobCancelled()

    @property
    def cancelled(self) -> bool:
        return self._cancel.is_set()

    def attach(self, proc: subprocess.Popen) -> None:
        self._procs.append(proc)

    def cancel(self) -> None:
        self._cancel.set()
        for p in self._procs:
            if p.poll() is None:
                try:
                    p.kill()
                except OSError:
                    pass
        if self.status in ("queued", "running"):
            self.status = "cancelled"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "kind": self.kind,
            "status": self.status,
            "progress": round(self.progress, 4),
            "step": self.step,
            "result": self.result,
            "partial": self.partial if self.status == "running" else None,
            "error": self.error,
            "warnings": self.warnings,
            "eta": None if self.eta is None else round(self.eta, 1),
        }


_jobs: dict[str, Job] = {}
_lock = threading.Lock()


def create_job(kind: str) -> Job:
    job = Job(id=uuid.uuid4().hex[:12], kind=kind)
    with _lock:
        _jobs[job.id] = job
    return job


def get_job(job_id: str) -> Optional[Job]:
    return _jobs.get(job_id)


def run_job(job: Job, fn, *args, **kwargs) -> None:
    """Execute `fn(job, *args)` and record the outcome on the job."""
    if job.cancelled:
        return
    job.status = "running"
    job.started_at = time.time()
    try:
        job.result = fn(job, *args, **kwargs)
        if not job.cancelled:
            job.progress = 1.0
            job.status = "done"
            job.eta = 0
    except JobCancelled:
        job.status = "cancelled"
    except FriendlyError as e:
        job.status = "cancelled" if job.cancelled else "error"
        job.error = {"code": e.code, "message": e.message, **e.extra}
    except Exception as e:  # noqa: BLE001 - surface any failure to the UI
        if job.cancelled:
            job.status = "cancelled"
        else:
            job.status = "error"
            job.error = {"code": "internal", "message": str(e) or e.__class__.__name__}
            import traceback

            traceback.print_exc()

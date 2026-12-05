"""Vaarthai Studio backend (FastAPI).

Run: `uvicorn main:app --reload --port 8000` from the backend folder
(or `npm run dev` at the repo root to start backend + frontend together).
"""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from config import DATA_DIR, FONTS_DIR
from jobs import FriendlyError
from routers import captions, export, fonts, media, storytelling, system

app = FastAPI(title="Vaarthai Studio", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(FriendlyError)
async def friendly_error_handler(_request: Request, exc: FriendlyError):
    """Errors the UI can show with a clear next action."""
    return JSONResponse(status_code=400, content={"error": {"code": exc.code, "message": exc.message, **exc.extra}})


app.include_router(system.router)
app.include_router(media.router)
app.include_router(captions.router)
app.include_router(export.router)
app.include_router(fonts.router)
app.include_router(storytelling.router)

app.mount("/data", StaticFiles(directory=DATA_DIR), name="data")
app.mount("/fonts", StaticFiles(directory=FONTS_DIR), name="fonts")
# Premium canvas renderer fonts (shared by the browser preview and the Node export).
_PREMIUM_FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"
_PREMIUM_FONTS.mkdir(parents=True, exist_ok=True)
app.mount("/assets-fonts", StaticFiles(directory=_PREMIUM_FONTS), name="assets-fonts")
_SFX = Path(__file__).resolve().parent.parent / "assets" / "sfx"
_SFX.mkdir(parents=True, exist_ok=True)
app.mount("/assets-sfx", StaticFiles(directory=_SFX), name="assets-sfx")

# Serve the built frontend when present (`npm run build` -> frontend/dist).
_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST.exists():
    app.mount("/assets", StaticFiles(directory=_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        f = _DIST / full_path
        if full_path and f.is_file():
            return FileResponse(f)
        return FileResponse(_DIST / "index.html")

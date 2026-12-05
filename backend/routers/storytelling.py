"""Storytelling helpers: sound-effect pack, B-roll suggestions, free stock search.

Stock search is optional: it only works after the user enters their own free
Pexels / Pixabay API keys in Settings. Keys are stored locally in
data/settings.json and never sent back to the browser. Imports only download
from the providers' own media hosts.
"""
from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Literal, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from config import DATA_DIR, MAX_UPLOAD_BYTES, UPLOADS_DIR
from jobs import FriendlyError
from routers.media import _start_processing
from services import ffmpeg_service, media_store, tanglish_service

router = APIRouter(prefix="/api", tags=["storytelling"])

SFX_DIR = Path(__file__).resolve().parents[2] / "assets" / "sfx"
SETTINGS_FILE = DATA_DIR / "settings.json"
ALLOWED_HOSTS = {"images.pexels.com", "videos.pexels.com", "pixabay.com", "cdn.pixabay.com"}


# ---- Sound effects -----------------------------------------------------------

@router.get("/sfx")
def list_sfx():
    f = SFX_DIR / "manifest.json"
    items = json.loads(f.read_text()) if f.exists() else []
    return [{**it, "url": f"/assets-sfx/{it['file']}"} for it in items]


# ---- B-roll suggestions --------------------------------------------------------

class SuggestReq(BaseModel):
    captions: list[dict]


@router.post("/broll/suggest")
def broll_suggest(req: SuggestReq):
    caps = [{"start": float(c.get("start", 0)), "text": str(c.get("text", ""))} for c in req.captions if c.get("text")]
    return {"markers": tanglish_service.suggest_broll(caps), "ai": tanglish_service.ollama_status()["running"]}


# ---- Stock keys ----------------------------------------------------------------

def _keys() -> dict:
    if SETTINGS_FILE.exists():
        try:
            return json.loads(SETTINGS_FILE.read_text()).get("stock", {})
        except ValueError:
            return {}
    return {}


class KeysReq(BaseModel):
    pexels: Optional[str] = None
    pixabay: Optional[str] = None


@router.get("/settings/stock")
def stock_status():
    k = _keys()
    return {"pexels": bool(k.get("pexels")), "pixabay": bool(k.get("pixabay"))}


@router.put("/settings/stock")
def save_stock_keys(req: KeysReq):
    data = json.loads(SETTINGS_FILE.read_text()) if SETTINGS_FILE.exists() else {}
    stock = data.get("stock", {})
    for name in ("pexels", "pixabay"):
        v = getattr(req, name)
        if v is not None:
            if v.strip():
                stock[name] = v.strip()
            else:
                stock.pop(name, None)
    data["stock"] = stock
    SETTINGS_FILE.write_text(json.dumps(data, indent=2))
    try:
        os.chmod(SETTINGS_FILE, 0o600)
    except OSError:
        pass
    return stock_status()


# ---- Stock search + import ---------------------------------------------------------

@router.get("/stock/search")
def stock_search(provider: Literal["pexels", "pixabay"], q: str, type: Literal["photo", "video"] = "photo"):
    key = _keys().get(provider)
    if not key:
        raise FriendlyError("stock_key", f"Add your free {provider.title()} API key in Settings to search stock {type}s.")
    q = q.strip()[:80]
    try:
        if provider == "pexels":
            url = "https://api.pexels.com/v1/search" if type == "photo" else "https://api.pexels.com/videos/search"
            r = httpx.get(url, params={"query": q, "per_page": 24}, headers={"Authorization": key}, timeout=20)
        else:
            url = "https://pixabay.com/api/" if type == "photo" else "https://pixabay.com/api/videos/"
            r = httpx.get(url, params={"key": key, "q": q, "per_page": 24, "safesearch": "true"}, timeout=20)
    except httpx.HTTPError as e:
        raise FriendlyError("stock_offline", "Could not reach the stock site. Check your internet connection.") from e
    if r.status_code in (401, 403):
        raise FriendlyError("stock_key", f"{provider.title()} did not accept the API key. Check it in Settings.")
    r.raise_for_status()
    return {"results": normalise(provider, type, r.json())}


def normalise(provider: str, type: str, data: dict) -> list[dict]:
    out = []
    if provider == "pexels" and type == "photo":
        for p in data.get("photos", []):
            out.append({"id": str(p["id"]), "kind": "image", "thumb": p["src"].get("medium"), "url": p["src"].get("large2x") or p["src"].get("original"),
                        "width": p.get("width"), "height": p.get("height"), "author": p.get("photographer"), "page": p.get("url")})
    elif provider == "pexels":
        for v in data.get("videos", []):
            files = sorted((f for f in v.get("video_files", []) if f.get("file_type") == "video/mp4" and (f.get("height") or 0) <= 1920),
                           key=lambda f: f.get("height") or 0, reverse=True)
            if files:
                out.append({"id": str(v["id"]), "kind": "video", "thumb": v.get("image"), "url": files[0]["link"], "width": files[0].get("width"),
                            "height": files[0].get("height"), "duration": v.get("duration"), "author": (v.get("user") or {}).get("name"), "page": v.get("url")})
    elif type == "photo":
        for h in data.get("hits", []):
            out.append({"id": str(h["id"]), "kind": "image", "thumb": h.get("webformatURL"), "url": h.get("largeImageURL"),
                        "width": h.get("imageWidth"), "height": h.get("imageHeight"), "author": h.get("user"), "page": h.get("pageURL")})
    else:
        for h in data.get("hits", []):
            vids = h.get("videos", {})
            best = vids.get("large") if (vids.get("large") or {}).get("url") else vids.get("medium")
            if best and best.get("url"):
                out.append({"id": str(h["id"]), "kind": "video", "thumb": (vids.get("tiny") or {}).get("thumbnail") or best.get("thumbnail"),
                            "url": best["url"], "width": best.get("width"), "height": best.get("height"), "duration": h.get("duration"),
                            "author": h.get("user"), "page": h.get("pageURL")})
    return out


class ImportReq(BaseModel):
    url: str
    kind: Literal["image", "video"]
    name: str = "stock"


@router.post("/stock/import")
def stock_import(req: ImportReq, background: BackgroundTasks):
    host = (urlparse(req.url).hostname or "").lower()
    if urlparse(req.url).scheme != "https" or host not in ALLOWED_HOSTS:
        raise HTTPException(400, "Only Pexels / Pixabay media links can be imported.")
    ext = ".mp4" if req.kind == "video" else (".png" if req.url.lower().split("?")[0].endswith(".png") else ".jpg")
    media_id = uuid.uuid4().hex[:12]
    dst = UPLOADS_DIR / f"{media_id}{ext}"
    size = 0
    try:
        with httpx.stream("GET", req.url, timeout=60, follow_redirects=True) as r:
            r.raise_for_status()
            final = (urlparse(str(r.url)).hostname or "").lower()
            if final not in ALLOWED_HOSTS and not final.endswith(".pexels.com") and not final.endswith(".pixabay.com"):
                raise HTTPException(400, "The download was redirected to an unexpected site.")
            with dst.open("wb") as f:
                for chunk in r.iter_bytes(1 << 20):
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        raise FriendlyError("too_big", "This stock file is over the size limit.")
                    f.write(chunk)
    except (httpx.HTTPError, FriendlyError, HTTPException):
        dst.unlink(missing_ok=True)
        raise
    info = ffmpeg_service.probe(dst)
    kind = "image" if req.kind == "image" else "video"
    name = f"{req.name[:40]}{ext}"
    media_store.save_meta(media_id, {
        "id": media_id, "kind": kind, "name": name, "file": dst.name, "size": size,
        "duration": 5.0 if kind == "image" else round(info["duration"], 3), "width": info["width"], "height": info["height"],
        "hasAudio": info["hasAudio"] if kind == "video" else False, "previewReady": False, "previewHeight": 540,
    })
    return _start_processing(media_id, background)

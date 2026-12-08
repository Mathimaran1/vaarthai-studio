"""Storytelling helpers: sound-effect pack, B-roll suggestions, free stock search.

Stock search is optional: it only works after the user enters their own free
Pexels / Pixabay API keys in Settings. Keys are stored locally in
data/settings.json and never sent back to the browser. Imports only download
from the providers' own media hosts.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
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
from services import ffmpeg_service, media_store, storytelling_hints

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
    return {"markers": storytelling_hints.suggest_broll(caps)}


# ---- Stock keys ----------------------------------------------------------------

STOCK_ENV = {"pexels": "PEXELS_API_KEY", "pixabay": "PIXABAY_API_KEY"}


def _env_stock_keys() -> dict:
    """Stock keys from the environment (e.g. Space secrets); read-only in Settings."""
    return {p: v.strip() for p, env in STOCK_ENV.items() if (v := os.environ.get(env, "")).strip()}


def _file_stock_keys() -> dict:
    if SETTINGS_FILE.exists():
        try:
            return json.loads(SETTINGS_FILE.read_text()).get("stock", {})
        except ValueError:
            return {}
    return {}


def _keys() -> dict:
    """Saved keys win; environment keys fill the gaps."""
    return {**_env_stock_keys(), **{k: v for k, v in _file_stock_keys().items() if v}}


class KeysReq(BaseModel):
    pexels: Optional[str] = None
    pixabay: Optional[str] = None


@router.get("/settings/stock")
def stock_status():
    k, env = _file_stock_keys(), _env_stock_keys()
    return {"pexels": bool(k.get("pexels")), "pixabay": bool(k.get("pixabay")),
            "env": {p: _hint(v) for p, v in env.items()}}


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


# ---- Google AI key (optional "Time with Google"; off until the user adds a key) ---------

GOOGLE_DEFAULT_MODEL = "gemini-3.5-transcribe"


def _settings() -> dict:
    if SETTINGS_FILE.exists():
        try:
            return json.loads(SETTINGS_FILE.read_text())
        except ValueError:
            return {}
    return {}


_KEY_STATUS: dict[str, dict] = {}  # id -> {status, until}; in memory too, so a failed file write still skips the key
_LOCK = threading.Lock()


def _write_settings(data: dict) -> None:
    SETTINGS_FILE.write_text(json.dumps(data, indent=2))
    try:
        os.chmod(SETTINGS_FILE, 0o600)
    except OSError:
        pass


def _google_data() -> tuple[dict, dict]:
    """(whole settings, google section) with the old single `key` moved into the `keys` list (saved once)."""
    data = _settings()
    g = data.get("google", {}) or {}
    old = (g.pop("key", None) or "").strip() if "key" in g else None
    keys = [k for k in (g.get("keys") or []) if isinstance(k, dict) and (k.get("key") or "").strip()]
    if old is not None:
        if old and all(k["key"] != old for k in keys):
            keys.insert(0, {"id": uuid.uuid4().hex[:8], "label": "Key 1", "key": old, "addedAt": time.time()})
        g["keys"] = keys
        data["google"] = g
        _write_settings(data)
    g["keys"] = keys
    return data, g


def _key_state(k: dict, now: Optional[float] = None) -> dict:
    """{status: ready|limited|invalid, until} with the in-memory status taking priority; expired limits are ready."""
    s = _KEY_STATUS.get(k["id"]) or {"status": k.get("status") or "ready", "until": k.get("until")}
    now = time.time() if now is None else now
    if s["status"] == "limited" and float(s.get("until") or 0) <= now:
        return {"status": "ready", "until": None}
    if s["status"] not in ("limited", "invalid"):
        return {"status": "ready", "until": None}
    return {"status": s["status"], "until": s.get("until") if s["status"] == "limited" else None}


ENV_KEY_PREFIX = "env-"


def env_google_keys() -> list[dict]:
    """Keys from GOOGLE_API_KEYS (comma-separated, each "key" or "label:key"), e.g. a Space secret.
    Read-only: never written to the settings file and can't be removed from the UI."""
    out: list[dict] = []
    seen: set[str] = set()
    for n, part in enumerate(os.environ.get("GOOGLE_API_KEYS", "").split(","), 1):
        part = part.strip()
        label, _, key = part.rpartition(":") if ":" in part else ("", "", part)
        key, label = key.strip(), label.strip()[:40]
        if not key or key in seen:
            continue
        seen.add(key)
        kid = ENV_KEY_PREFIX + hashlib.sha256(key.encode()).hexdigest()[:8]
        out.append({"id": kid, "label": label or f"Space secret {len(out) + 1}", "key": key, "source": "env"})
    return out


def google_settings() -> dict:
    """{keys: [{id, label, key, status, until, source}], key (first), model} for the backend only. Never sent to the browser.
    Saved keys come first (in the user's order), then keys from GOOGLE_API_KEYS."""
    _, g = _google_data()
    saved = {k["key"].strip() for k in g["keys"]}
    keys = [{"id": k["id"], "label": k.get("label") or "Key", "key": k["key"].strip(), "source": "settings", **_key_state(k)}
            for k in g["keys"]]
    keys += [{**k, **_key_state(k)} for k in env_google_keys() if k["key"] not in saved]
    return {"keys": keys, "key": keys[0]["key"] if keys else "", "model": (g.get("model") or GOOGLE_DEFAULT_MODEL).strip()}


def mark_google_key(key_id: str, status: str, until: Optional[float]) -> None:
    """Remember that a key is at its limit (until a time) or invalid: in memory and in the settings file."""
    with _LOCK:
        _KEY_STATUS[key_id] = {"status": status, "until": until}
        try:
            data, g = _google_data()
            for k in g["keys"]:
                if k["id"] == key_id:
                    k["status"], k["until"] = status, until
            data["google"] = g
            _write_settings(data)
        except (OSError, ValueError):
            pass


def _hint(key: str) -> str:
    return "…" + key.strip()[-4:]


class GoogleKeyReq(BaseModel):
    key: Optional[str] = None  # old single-key form: adds the key ("" = remove all keys)
    model: Optional[str] = None


class GoogleAddReq(BaseModel):
    key: str
    label: Optional[str] = None


class GoogleOrderReq(BaseModel):
    ids: list[str]


@router.get("/settings/google")
def google_status():
    g = google_settings()
    keys = [{"id": k["id"], "label": k["label"], "hint": _hint(k["key"]), "status": k["status"], "until": k["until"],
             "readonly": k["source"] == "env"}
            for k in g["keys"]]
    return {"hasKey": any(k["status"] != "invalid" for k in keys), "model": g["model"], "keys": keys}


def _add_key(g: dict, key: str, label: Optional[str]) -> None:
    key = key.strip()
    label = (label or "").strip()[:40]
    for k in g["keys"]:
        if k["key"] == key:  # re-added: clear its limit / invalid mark
            k.pop("status", None)
            k.pop("until", None)
            _KEY_STATUS.pop(k["id"], None)
            if label:
                k["label"] = label
            return
    used = {k.get("label") for k in g["keys"]}
    n = len(g["keys"]) + 1
    while not label and f"Key {n}" in used:
        n += 1
    g["keys"].append({"id": uuid.uuid4().hex[:8], "label": label or f"Key {n}", "key": key, "addedAt": time.time()})


@router.put("/settings/google")
def save_google_key(req: GoogleKeyReq):
    with _LOCK:
        data, g = _google_data()
        if req.key is not None:
            if req.key.strip():
                _add_key(g, req.key, None)
            else:
                for k in g["keys"]:
                    _KEY_STATUS.pop(k["id"], None)
                g["keys"] = []
        if req.model is not None:
            if req.model.strip():
                g["model"] = req.model.strip()
            else:
                g.pop("model", None)
        data["google"] = g
        _write_settings(data)
    return google_status()


@router.post("/settings/google/keys")
def add_google_key(req: GoogleAddReq):
    if not req.key.strip():
        raise HTTPException(400, "Paste a key first.")
    with _LOCK:
        data, g = _google_data()
        _add_key(g, req.key, req.label)
        data["google"] = g
        _write_settings(data)
    return google_status()


@router.delete("/settings/google/keys/{key_id}")
def remove_google_key(key_id: str):
    if key_id.startswith(ENV_KEY_PREFIX):
        raise HTTPException(400, "This key comes from a Space secret. Change it in the Space settings.")
    with _LOCK:
        data, g = _google_data()
        g["keys"] = [k for k in g["keys"] if k["id"] != key_id]
        _KEY_STATUS.pop(key_id, None)
        data["google"] = g
        _write_settings(data)
    return google_status()


@router.put("/settings/google/keys/order")
def order_google_keys(req: GoogleOrderReq):
    with _LOCK:
        data, g = _google_data()
        pos = {i: n for n, i in enumerate(req.ids)}
        g["keys"] = sorted(g["keys"], key=lambda k: pos.get(k["id"], len(pos)))  # stable: unlisted keys keep order
        data["google"] = g
        _write_settings(data)
    return google_status()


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

"""Time with Google (mocked HTTP; Google is never called): parse, chunks, alignment, settings, errors."""
import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from jobs import FriendlyError
from main import app
from routers import storytelling, timing
from services import ffmpeg_service, google_transcribe as gt, word_align as wa

client = TestClient(app)
KEY = "AIzaTESTKEY_abcdefghijklmnopqrstuvwxyz"


def resp(words):
    return {"candidates": [{"content": {"parts": [{"audioTranscription": {"speakerLabel": "spk_1", "words": [
        {"word": w, "startOffset": s, "endOffset": e} for w, s, e in words]}}], "role": "model"}, "finishReason": "STOP"}]}


def heard(*items):
    return [{"text": t, "start": s, "end": e} for t, s, e in items]


class R:
    def __init__(self, status, body):
        self.status_code, self._body, self.text = status, body, str(body)

    def json(self):
        return self._body


# ---- parse + chunks ---------------------------------------------------------------

def test_parse_seconds_and_clock_forms_with_offset():
    w = gt.parse_words(resp([("Hello", "0.100s", "0.400s"), ("world", "00:00.500", "00:00.800"), ("x", 1.25, 1.5)]), 270)
    assert [x["text"] for x in w] == ["Hello", "world", "x"]
    assert w[0]["start"] == 270.1 and w[0]["end"] == 270.4
    assert w[1]["start"] == 270.5 and w[1]["end"] == 270.8
    assert w[2]["start"] == 271.25
    assert gt.parse_offset("01:02.345") == pytest.approx(62.345)
    assert gt.parse_offset({"seconds": 3, "nanos": 500000000}) == 3.5
    assert gt.parse_words({"candidates": []}) == []


def test_chunks_and_offsets_added(tmp_path):
    assert gt.plan_chunks(600) == [(0.0, 270.0), (270.0, 270.0), (540.0, 60.0)]
    assert gt.plan_chunks(10) == [(0.0, 10.0)]
    calls = []

    def post(url, headers, json, timeout):
        calls.append((url, headers, json))
        return R(200, resp([("vanakkam", "1.000s", "1.500s")]))

    wav = tmp_path / "a.wav"
    wav.write_bytes(b"x")
    cut = lambda src, off, length, dst, job: dst.write_bytes(b"flac")
    clock = [0.0]
    win = gt.RateWindow(clock=lambda: clock[0], sleep=lambda s: clock.__setitem__(0, clock[0] + s))
    words = gt.transcribe(wav, 600, KEY, "gemini-3.5-transcribe", post=post, cut=cut, window=win)
    assert [w["start"] for w in words] == [1.0, 271.0, 541.0]
    url, headers, body = calls[0]
    assert url.endswith("/v1beta/models/gemini-3.5-transcribe:generateContent")
    assert headers["x-goog-api-key"] == KEY and KEY not in url
    assert body["generationConfig"]["audioTranscriptionConfig"]["wordTimestamp"] is True
    assert body["contents"][0]["parts"][0]["inlineData"]["mimeType"] == "audio/flac"
    assert clock[0] >= 60  # 4.5 min chunks: waited for the 10K tokens/min window


def test_429_is_rate_limited_and_errors_hide_the_key():
    with pytest.raises(FriendlyError) as e:
        gt.call_google(b"x", "audio/flac", KEY, "m", post=lambda *a, **k: R(429, {}))
    assert e.value.code == "rate_limited" and "3 per minute" in e.value.message
    with pytest.raises(FriendlyError) as e:
        gt.call_google(b"x", "audio/flac", KEY, "m", post=lambda *a, **k: R(500, {"error": {"message": f"bad {KEY}"}}))
    assert e.value.code == "google_error" and KEY not in e.value.message

    def boom(*a, **k):
        raise httpx.ConnectTimeout(f"timeout for {KEY}")
    with pytest.raises(FriendlyError) as e:
        gt.call_google(b"x", "audio/flac", KEY, "m", post=boom)
    assert e.value.code == "google_error" and KEY not in e.value.message


# ---- alignment --------------------------------------------------------------------

def test_exact_match_keeps_text_and_lines():
    caps = [{"id": "a", "text": "Hello there\nmy friend"}, {"id": "b", "text": "good morning"}]
    h = heard(("hello", 0.5, 0.9), ("there", 1.0, 1.4), ("my", 1.5, 1.7), ("friend", 1.8, 2.2), ("good", 3.0, 3.3), ("morning", 3.4, 4.0))
    r = wa.time_captions(caps, h, 10)
    a, b = r["captions"]
    assert r["matchRate"] == 1 and not r["warnings"]
    assert [w["text"] for w in a["words"]] == ["Hello", "there", "my", "friend"]
    assert (a["start"], a["end"], b["start"], b["end"]) == (0.5, 2.2, 3.0, 4.0)
    assert a["words"][2]["start"] == 1.5  # line 2 appears when "my" is spoken


def test_tanglish_spelling_and_tamil_script():
    caps = [{"id": "a", "text": "Neenga enna pannreenga"}, {"id": "b", "text": "Vaanga machi"}]
    latin = heard(("neengaa", 0.2, 0.6), ("ennaa", 0.7, 1.0), ("panreenga", 1.1, 1.8), ("vaangaa", 2.5, 2.9), ("machii", 3.0, 3.5))
    tamil = heard(("நீங்க", 0.2, 0.6), ("என்ன", 0.7, 1.0), ("பண்றீங்க", 1.1, 1.8), ("வாங்க", 2.5, 2.9), ("மச்சி", 3.0, 3.5))
    for h in (latin, tamil):
        r = wa.time_captions(caps, h, 10)
        assert r["matchRate"] == 1, (h, r)
        assert r["captions"][0]["start"] == 0.2 and r["captions"][1]["start"] == 2.5


def test_missing_and_extra_words_interpolated():
    caps = [{"id": "a", "text": "one two three four five six"}]
    h = heard(("one", 0.0, 0.4), ("umm", 0.5, 0.7), ("two", 0.8, 1.1), ("four", 2.0, 2.4), ("five", 2.5, 2.8), ("six", 2.9, 3.2))
    r = wa.time_captions(caps, h, 10)
    ws = r["captions"][0]["words"]
    assert r["matchRate"] == pytest.approx(5 / 6, abs=0.001)
    assert ws[1]["start"] == 0.8 and ws[3]["start"] == 2.0
    assert 1.1 <= ws[2]["start"] <= ws[2]["end"] <= 2.0  # "three": between its neighbours


def test_low_match_falls_back_with_warning():
    caps = [{"id": "a", "text": "alpha beta gamma"}, {"id": "b", "text": "delta epsilon zeta"}]
    h = heard(("qqq", 1.0, 1.5), ("xxx", 2.0, 2.5), ("yyy", 3.0, 3.5), ("zzz", 4.0, 4.5))
    r = wa.time_captions(caps, h, 10)
    assert r["matchRate"] < 0.4 and r["warnings"]
    assert r["captions"][0]["start"] == 1.0 and r["captions"][1]["end"] <= 4.5


def test_caption_spans_ordered_no_overlap_clamped():
    caps = [{"id": str(i), "text": t} for i, t in enumerate(["a b", "c", "d e", "f"])]
    h = heard(("a", 0.0, 0.1), ("b", 0.1, 0.15), ("c", 0.16, 0.2), ("d", 0.25, 0.3), ("e", 5.0, 5.2), ("f", 9.9, 11.0))
    out = wa.time_captions(caps, h, 10)["captions"]
    for i, c in enumerate(out):
        assert 0 <= c["start"] < c["end"] <= 10
        assert c["end"] - c["start"] >= 0.3 - 1e-6
        if i:
            assert c["start"] >= out[i - 1]["end"] - 1e-6
        assert all(c["start"] <= w["start"] <= w["end"] <= c["end"] for w in c["words"])
    # gap < 0.15 s is closed
    caps2 = [{"id": "x", "text": "aa"}, {"id": "y", "text": "bb"}]
    o2 = wa.time_captions(caps2, heard(("aa", 0, 1.0), ("bb", 1.1, 2.0)), 10)["captions"]
    assert o2[0]["end"] == 1.1


def test_unmatched_last_word_gets_time_inside_caption():
    # "dhaan" is not heard and the next caption starts right after "thappa": it used to get 6.297-6.297.
    caps = [{"id": "a", "text": "Innaikki\nadhe thappa\ndhaan"}, {"id": "b", "text": "sollunga"}]
    h = heard(("innaikki", 4.752, 5.138), ("adhe", 5.138, 5.718), ("thappa", 5.718, 6.297), ("sollunga", 6.297, 7.0))
    a = wa.time_captions(caps, h, 10)["captions"][0]
    ws = a["words"]
    last = ws[-1]
    assert last["text"] == "dhaan"
    assert a["start"] <= last["start"] < last["end"] <= a["end"] and last["start"] < a["end"]
    assert all(w["end"] - w["start"] >= 0.08 - 1e-6 for w in ws)
    assert all(ws[i]["start"] >= ws[i - 1]["end"] - 1e-6 for i in range(1, len(ws)))


# ---- settings + endpoint ----------------------------------------------------------

def test_settings_never_return_key_and_endpoint(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(storytelling, "SETTINGS_FILE", tmp_path / "settings.json")
    project = {"id": "p", "name": "x", "videoTrack": []}
    body = {"project": project, "captions": [{"id": "c1", "text": "vanakkam nanba"}]}
    assert client.get("/api/settings/google").json() == {"hasKey": False, "model": "gemini-3.5-transcribe", "keys": []}
    assert client.post("/api/timing/google", json=body).json()["error"]["code"] == "no_key"
    r = client.put("/api/settings/google", json={"key": KEY})
    assert r.json()["hasKey"] is True and r.json()["model"] == "gemini-3.5-transcribe" and KEY not in r.text
    assert KEY not in client.get("/api/settings/google").text
    assert client.get("/api/settings/google").json()["hasKey"] is True  # Save persists: GET sees the key after PUT
    assert (tmp_path / "settings.json").exists()

    monkeypatch.setattr(timing, "resolve_video_clips", lambda track: [{"path": "x", "kind": "video", "hasAudio": True, "in": 0, "out": 5}])
    monkeypatch.setattr(ffmpeg_service, "build_timeline_audio", lambda clips, dst, job=None: (dst.write_bytes(b"w"), 5.0)[1])
    monkeypatch.setattr(gt, "chunk_audio", lambda src, off, length, dst, job: dst.write_bytes(b"f"))
    seen = {}

    def post(url, headers, json, timeout):
        seen["key"] = headers["x-goog-api-key"]
        return R(200, resp([("வணக்கம்", "0.500s", "1.000s"), ("nanba", "1.100s", "1.600s")]))
    monkeypatch.setattr(gt.httpx, "post", post)

    def run():
        j = client.post("/api/timing/google", json=body).json()
        t0 = time.time()
        while (s := client.get(f"/api/jobs/{j['jobId']}")).json()["status"] not in ("done", "error") and time.time() - t0 < 10:
            time.sleep(0.05)
        return s

    s = run()
    res = s.json()["result"]
    assert seen["key"] == KEY and KEY not in s.text
    assert res["model"] == "gemini-3.5-transcribe" and res["matchRate"] == 1
    assert res["captions"][0]["start"] == 0.5 and res["captions"][0]["end"] == 1.6

    monkeypatch.setattr(gt.httpx, "post", lambda *a, **k: R(429, {}))
    s = run()
    assert s.json()["error"]["code"] == "rate_limited" and KEY not in s.text
    assert client.get("/api/settings/google").json()["keys"][0]["status"] == "limited"
    client.put("/api/settings/google", json={"key": KEY})  # re-adding the key clears its limit
    monkeypatch.setattr(gt.httpx, "post", lambda *a, **k: R(400, {"error": {"message": f"oops {KEY}"}}))
    s = run()
    assert s.json()["error"]["code"] == "google_error" and KEY not in s.text
    out = capsys.readouterr()
    assert KEY not in out.out + out.err

    assert client.put("/api/settings/google", json={"key": ""}).json()["hasKey"] is False


# ---- several keys -----------------------------------------------------------------

KEY2 = "AIzaSECONDKEY_zyxwvutsrqponmlkjihgfedcba"
KEY3 = "AIzaTHIRDKEY__0123456789abcdefghijklmnop"


def _keys(*pairs):
    return [{"id": f"k{i}", "label": label, "key": key} for i, (label, key) in enumerate(pairs)]


def _run_pool(tmp_path, pool, post, duration=10):
    wav = tmp_path / "a.wav"
    wav.write_bytes(b"x")
    win = gt.RateWindow(clock=lambda: 0.0, sleep=lambda s: None)
    win.wait_for = lambda tokens, job=None: None
    return gt.transcribe(wav, duration, None, "m", post=post, cut=lambda s, o, l, d, j: d.write_bytes(b"f"), window=win, pool=pool)


def test_first_key_limited_second_used_for_same_chunk(tmp_path):
    calls, marks = [], []

    def post(url, headers, json, timeout):
        calls.append(headers["x-goog-api-key"])
        if headers["x-goog-api-key"] == KEY:
            return R(429, {"error": {"status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded for GenerateRequestsPerDay"}})
        return R(200, resp([("vanakkam", "1.000s", "1.500s")]))

    pool = gt.KeyPool(_keys(("Main", KEY), ("Backup", KEY2)), on_status=lambda *a: marks.append(a))
    words = _run_pool(tmp_path, pool, post, duration=300)  # 2 chunks
    assert [w["start"] for w in words] == [1.0, 271.0]
    assert calls == [KEY, KEY2, KEY2]  # chunk 1 retried with Backup, chunk 2 skips Main
    assert pool.used == ["Backup"] and pool.warnings == ["Key 'Main' hit its limit, used 'Backup'"]
    assert marks[0][:2] == ("k0", "limited") and marks[0][2] == gt.next_pacific_midnight()  # per-day quota
    assert all(KEY not in w and KEY2 not in w for w in pool.warnings)


def test_per_minute_limit_waits_60s_and_invalid_key_skipped(tmp_path):
    marks = []

    def post(url, headers, json, timeout):
        k = headers["x-goog-api-key"]
        if k == KEY:
            return R(400, {"error": {"status": "INVALID_ARGUMENT", "message": "API key not valid", "details": [{"reason": "API_KEY_INVALID"}]}})
        if k == KEY2:
            return R(429, {"error": {"message": "per minute"}})
        return R(200, resp([("x", "0.1s", "0.2s")]))

    pool = gt.KeyPool(_keys(("A", KEY), ("B", KEY2), ("C", KEY3)), on_status=lambda *a: marks.append(a), clock=lambda: 1000.0)
    assert _run_pool(tmp_path, pool, post)[0]["text"] == "x"
    assert marks == [("k0", "invalid", None), ("k1", "limited", 1060.0)]
    assert pool.used == ["C"] and pool.warnings == ["Key 'A' was not accepted by Google, used 'C'"]


def test_order_respected_and_marked_keys_skipped(tmp_path):
    calls = []

    def post(url, headers, json, timeout):
        calls.append(headers["x-goog-api-key"])
        return R(200, resp([("x", "0.1s", "0.2s")]))

    keys = _keys(("A", KEY), ("B", KEY2), ("C", KEY3))
    _run_pool(tmp_path, gt.KeyPool(keys), post)
    assert calls == [KEY]
    keys[0]["status"] = "invalid"
    keys[1].update(status="limited", until=time.time() + 600)
    calls.clear()
    _run_pool(tmp_path, gt.KeyPool(keys), post)
    assert calls == [KEY3]


def test_all_keys_limited_is_rate_limited(tmp_path):
    pool = gt.KeyPool(_keys(("A", KEY), ("B", KEY2)))
    with pytest.raises(FriendlyError) as e:
        _run_pool(tmp_path, pool, lambda *a, **k: R(429, {}))
    assert e.value.code == "rate_limited"
    assert e.value.message == "All 2 Google keys are at their limit. Try again later or add another key."
    with pytest.raises(FriendlyError) as e:
        _run_pool(tmp_path, gt.KeyPool(_keys(("A", KEY))), lambda *a, **k: R(401, {}))
    assert e.value.code == "google_error" and "did not accept" in e.value.message
    with pytest.raises(FriendlyError) as e:
        _run_pool(tmp_path, gt.KeyPool([]), lambda *a, **k: R(200, {}))
    assert e.value.code == "no_key"


def test_migration_and_key_endpoints_never_return_keys(monkeypatch, tmp_path):
    f = tmp_path / "settings.json"
    f.write_text(json.dumps({"google": {"key": KEY, "model": "m1"}, "stock": {"pexels": "p"}}))
    monkeypatch.setattr(storytelling, "SETTINGS_FILE", f)
    s = client.get("/api/settings/google")
    body = s.json()
    assert body["hasKey"] is True and body["model"] == "m1"
    assert [(k["label"], k["hint"], k["status"]) for k in body["keys"]] == [("Key 1", "…" + KEY[-4:], "ready")]
    saved = json.loads(f.read_text())
    assert "key" not in saved["google"] and saved["google"]["keys"][0]["key"] == KEY and saved["stock"] == {"pexels": "p"}
    assert set(saved["google"]["keys"][0]) >= {"id", "label", "key", "addedAt"}

    r = client.post("/api/settings/google/keys", json={"key": KEY2, "label": "Backup"})
    r2 = client.post("/api/settings/google/keys", json={"key": KEY3})
    ids = [k["id"] for k in r2.json()["keys"]]
    assert [k["label"] for k in r2.json()["keys"]] == ["Key 1", "Backup", "Key 3"]
    r3 = client.put("/api/settings/google/keys/order", json={"ids": [ids[2], ids[0]]})
    assert [k["id"] for k in r3.json()["keys"]] == [ids[2], ids[0], ids[1]]
    assert [k["key"] for k in storytelling.google_settings()["keys"]] == [KEY3, KEY, KEY2]

    storytelling.mark_google_key(ids[0], "invalid", None)
    assert client.get("/api/settings/google").json()["keys"][1]["status"] == "invalid"
    client.post("/api/settings/google/keys", json={"key": KEY})  # re-added: ready again, no duplicate
    assert [k["status"] for k in client.get("/api/settings/google").json()["keys"]] == ["ready"] * 3
    r4 = client.delete(f"/api/settings/google/keys/{ids[2]}")
    assert [k["label"] for k in r4.json()["keys"]] == ["Key 1", "Backup"]
    r5 = client.put("/api/settings/google", json={"model": "m2"})
    assert r5.json()["model"] == "m2" and len(r5.json()["keys"]) == 2
    for res in (s, r, r2, r3, r4, r5):
        assert all(k not in res.text for k in (KEY, KEY2, KEY3))
    for k in client.get("/api/settings/google").json()["keys"]:
        storytelling.mark_google_key(k["id"], "invalid", None)
    assert client.get("/api/settings/google").json()["hasKey"] is False


def test_env_google_keys_merged_read_only_and_never_returned(monkeypatch, tmp_path):
    f = tmp_path / "settings.json"
    f.write_text(json.dumps({"google": {"keys": [{"id": "a1", "label": "Mine", "key": KEY}]}}))
    monkeypatch.setattr(storytelling, "SETTINGS_FILE", f)
    monkeypatch.setenv("GOOGLE_API_KEYS", f" Team:{KEY2} , {KEY3},,{KEY}")  # KEY already saved: not duplicated
    body = client.get("/api/settings/google").json()
    assert [(k["label"], k["hint"], k["readonly"]) for k in body["keys"]] == [
        ("Mine", "…" + KEY[-4:], False), ("Team", "…" + KEY2[-4:], True), ("Space secret 2", "…" + KEY3[-4:], True)]
    assert [k["key"] for k in storytelling.google_settings()["keys"]] == [KEY, KEY2, KEY3]
    env_id = body["keys"][1]["id"]
    r = client.delete(f"/api/settings/google/keys/{env_id}")
    assert r.status_code == 400 and len(client.get("/api/settings/google").json()["keys"]) == 3
    storytelling.mark_google_key(env_id, "limited", time.time() + 60)  # in memory only
    assert client.get("/api/settings/google").json()["keys"][1]["status"] == "limited"
    assert KEY2 not in f.read_text() and KEY3 not in f.read_text()
    client.put("/api/settings/google", json={"key": ""})  # removes saved keys only
    left = client.get("/api/settings/google")
    # KEY is in GOOGLE_API_KEYS too, so it now shows as a Space secret
    assert [k["readonly"] for k in left.json()["keys"]] == [True, True, True] and left.json()["hasKey"] is True
    assert all(k not in left.text for k in (KEY, KEY2, KEY3))
    storytelling._KEY_STATUS.pop(env_id, None)


def test_env_stock_keys_fill_gaps(monkeypatch, tmp_path):
    monkeypatch.setattr(storytelling, "SETTINGS_FILE", tmp_path / "settings.json")
    monkeypatch.setenv("PEXELS_API_KEY", "pexels-secret-1234")
    monkeypatch.delenv("PIXABAY_API_KEY", raising=False)
    r = client.get("/api/settings/stock")
    assert r.json() == {"pexels": False, "pixabay": False, "env": {"pexels": "…1234"}}
    assert "pexels-secret" not in r.text and storytelling._keys() == {"pexels": "pexels-secret-1234"}
    client.put("/api/settings/stock", json={"pexels": "mine-5678"})
    assert storytelling._keys()["pexels"] == "mine-5678"


def test_system_reports_ephemeral(monkeypatch):
    import config
    monkeypatch.setattr(config, "EPHEMERAL", True)
    assert client.get("/api/system").json()["ephemeral"] is True
    monkeypatch.setattr(config, "EPHEMERAL", False)
    assert client.get("/api/system/check").json()["ephemeral"] is False

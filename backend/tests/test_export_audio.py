"""Export audio finishing (Req 13 / 14.8): ducking, two-pass loudnorm, voice cleanup."""
import array
import json
import re
import subprocess

import pytest

from jobs import Job
from services import ffmpeg_service as ff
from services import speech_timing
from services.ffmpeg_service import FFMPEG, available

BURSTS = [(0.5, 1.5), (3.0, 1.5), (5.5, 1.5)]  # voice "speaks" here; gaps of 1 s between
DUR = 8.0

pytestmark = pytest.mark.skipif(not available(), reason="ffmpeg missing")


def duck_gain_db(t, segs, depth=-12.0, attack=0.2, release=0.4):
    """Python port of shared/audioDuck.ts duckGainDb."""
    g = 0.0
    for s, e in segs:
        if t < s or t > e + release:
            v = 0.0
        elif t < s + attack:
            v = depth * (t - s) / attack
        elif t <= e:
            v = depth
        else:
            v = depth * (1 - (t - e) / release)
        g = min(g, v)
    return g


def _ffmpeg(*args):
    subprocess.run([FFMPEG, "-hide_banner", "-y", *args], check=True, capture_output=True)


@pytest.fixture(scope="module")
def media(tmp_path_factory):
    d = tmp_path_factory.mktemp("ea")
    voice = d / "voice.mp4"
    expr = "+".join(f"between(t,{s},{s + n})" for s, n in BURSTS)
    _ffmpeg("-f", "lavfi", "-i", f"color=c=gray:s=320x240:r=30:d={DUR}",
            "-f", "lavfi", "-i", f"sine=frequency=330:sample_rate=48000:duration={DUR}",
            "-af", f"volume='0.3*({expr})':eval=frame", "-c:v", "libx264", "-preset", "ultrafast",
            "-c:a", "aac", "-shortest", str(voice))
    music = d / "music.m4a"
    _ffmpeg("-f", "lavfi", "-i", f"sine=frequency=220:sample_rate=48000:duration={DUR}", "-af", "volume=0.2",
            "-c:a", "aac", str(music))
    silent = d / "silent.mp4"
    _ffmpeg("-f", "lavfi", "-i", f"color=c=gray:s=320x240:r=30:d=3", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
            "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-t", "3", str(silent))
    return {"dir": d, "voice": voice, "music": music, "silent": silent}


def _voice_segments(media):
    wav = media["dir"] / "voice.wav"
    ff.build_timeline_audio([{"path": media["voice"], "kind": "video", "hasAudio": True, "in": 0, "out": DUR}], wav)
    return speech_timing.voice_segments(wav)


def _export(media, out, video_path, dur, *, normalize, mute_video=False, duck=True, segs=None, music=True):
    video = [{"path": video_path, "kind": "video", "hasAudio": True, "in": 0.0, "out": dur}]
    mus = [{"path": media["music"], "in": 0.0, "out": dur, "trackStart": 0.0, "volume": 1.0, "duck": duck}] if music else []
    return ff.render_export(video, mus, (320, 240), 30, None, out, Job(id="t", kind="export"), None,
                            mute_video=mute_video, normalize=normalize, duck_segments=segs)


def _pcm(path, rate=8000):
    raw = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path), "-vn", "-ac", "1", "-ar", str(rate), "-f", "s16le", "-"],
                         check=True, capture_output=True).stdout
    a = array.array("h")
    a.frombytes(raw[: len(raw) // 2 * 2])
    return a


def _rms_db(samples, rate, a, b):
    chunk = samples[int(a * rate): int(b * rate)]
    import math
    ms = sum(s * s for s in chunk) / max(1, len(chunk))
    return 10 * math.log10(ms / 32768 ** 2 + 1e-12)


def test_duck_expr_matches_duck_gain_db():
    segs = [(0.5, 1.2), (1.5, 2.0), (3.0, 3.1), (5.0, 6.0)]  # 1.2→1.5 gap < attack+release gets merged
    merged = ff.merge_duck_segments(segs)
    assert merged == [(0.5, 2.0), (3.0, 3.1), (5.0, 6.0)]
    expr = ff.duck_db_expr(segs)
    rate = 100
    raw = subprocess.run([FFMPEG, "-hide_banner", "-f", "lavfi", "-i", f"aevalsrc=exprs='{expr}':s={rate}:d=7",
                          "-f", "f32le", "-"], check=True, capture_output=True).stdout
    vals = array.array("f")
    vals.frombytes(raw)
    assert len(vals) >= 690
    for i in range(0, 700, 3):
        t = i / rate
        assert abs(vals[i] - duck_gain_db(t, merged)) < 0.05, (t, vals[i], duck_gain_db(t, merged))
    assert ff.duck_expr([]) == "" and ff.duck_db_expr([]) == "0"


def test_duck_segments_capped_at_300():
    segs = [(i * 1.0, i * 1.0 + 0.3) for i in range(1000)]  # gaps of 0.7 s: not merged by attack+release
    merged = ff.merge_duck_segments(segs)
    assert len(merged) <= 300
    assert merged[0][0] == 0.0 and merged[-1][1] == pytest.approx(999.3)


def test_music_drops_while_voice_speaks(media, tmp_path):
    segs = _voice_segments(media)
    assert len(segs) == 3
    for (s, n), (a, b) in zip(BURSTS, segs):
        assert abs(a - s) < 0.2 and abs(b - (s + n)) < 0.2
    out = tmp_path / "duck.mp4"
    _export(media, out, media["voice"], DUR, normalize=False, mute_video=True, segs=segs)  # music only in the output
    pcm = _pcm(out)
    for s, n in BURSTS:
        during = _rms_db(pcm, 8000, s + 0.4, s + n - 0.1)
        gap = _rms_db(pcm, 8000, s + n + 0.5, s + n + 0.9)
        assert gap - during >= 10, (s, during, gap)


def test_normalised_export_hits_target(media, tmp_path):
    out = tmp_path / "loud.mp4"
    loud = _export(media, out, media["voice"], DUR, normalize=True, segs=_voice_segments(media))
    assert not (tmp_path / "_mix.mkv").exists()
    assert loud and loud["after"] and abs(loud["after"]["I"] + 14) <= 1
    err = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", str(out), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    summary = err[err.rfind("Summary:"):]
    i = float(re.search(r"I:\s*(-?[\d.]+) LUFS", summary).group(1))
    tp = float(re.search(r"True peak:\s*Peak:\s*(-?[\d.]+) dBFS", summary).group(1))
    print(f"before {loud['before']} after {loud['after']} ebur128 I={i} TP={tp}")
    assert abs(i + 14) <= 1, i
    assert tp <= -1.0, tp


def test_loudnorm_json_parse():
    stderr = ("[Parsed_loudnorm_0 @ 0x1] \n{\n\t\"input_i\" : \"-19.80\",\n\t\"input_tp\" : \"-6.10\",\n"
              "\t\"input_lra\" : \"3.20\",\n\t\"input_thresh\" : \"-30.10\",\n\t\"output_i\" : \"-14.0\",\n"
              "\t\"normalization_type\" : \"dynamic\",\n\t\"target_offset\" : \"0.30\"\n}\n")
    m = ff.parse_loudnorm_json(stderr)
    assert m == {"input_i": -19.8, "input_tp": -6.1, "input_lra": 3.2, "input_thresh": -30.1, "target_offset": 0.3}
    assert ff.parse_loudnorm_json("no json here") is None
    assert ff.parse_loudnorm_json(stderr.replace('"-19.80"', '"-inf"')) is None


def test_unmeasurable_audio_still_exports_with_warning(media, tmp_path):
    out = tmp_path / "silent.mp4"
    loud = _export(media, out, media["silent"], 3.0, normalize=True, music=False)
    assert loud == {"warning": ff.LOUDNESS_WARNING}
    assert out.exists() and out.stat().st_size > 0
    assert not (tmp_path / "_mix.mkv").exists()
    info = ff.probe(out)
    assert info["hasAudio"] and info["hasVideo"]


def test_cleanup_filter_only_when_on():
    on = ff.voice_chain("[ca]", True, "[voice]")
    off = ff.voice_chain("[ca]", False, "[voice]")
    assert "highpass=f=80" in on and "afftdn=nr=12:nf=-40" in on
    assert "highpass" not in off and "afftdn" not in off and off == "[ca]anull[voice]"


def test_strong_cleanup_uses_the_stronger_chain():
    strong = ff.voice_chain("[ca]", "strong", "[voice]")
    assert "afftdn=nr=24" in strong and "tn=1" in strong and "lowpass=f=12000" in strong
    assert ff.voice_chain("[ca]", True, "[voice]") == f"[ca]{ff.CLEANUP_FILTER}[voice]"


def test_strong_cleanup_removes_more_noise_than_light(tmp_path):
    """2 s of hiss, then a 300 Hz 'voice' over the same hiss: the hiss-only part gets quieter with Light, quieter still with Strong."""
    import subprocess
    import numpy as np
    sr = 22050
    rng = np.random.default_rng(1)
    noise = 0.006 * rng.standard_normal(sr * 4)  # about -44 dBFS: typical room / phone hiss
    voice = np.zeros(sr * 4)
    voice[sr * 2:] = 0.3 * np.sin(2 * np.pi * 300 * np.arange(sr * 2) / sr)
    src = tmp_path / "noisy.wav"
    import wave
    with wave.open(str(src), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(noise + voice, -1, 1) * 32767).astype(np.int16).tobytes())

    def hiss_rms(flt, a=1.0, b=1.9):
        out = tmp_path / "o.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", flt, "-ar", str(sr), "-ac", "1", str(out)], check=True)
        with wave.open(str(out), "rb") as w:
            d = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32767
        seg = d[int(sr * a):int(sr * b)]  # default: hiss only, after the filter has learnt it
        return float(np.sqrt(np.mean(seg ** 2)))

    raw, light, strong = hiss_rms("anull"), hiss_rms(ff.CLEANUP_FILTER), hiss_rms(ff.CLEANUP_STRONG)
    assert light < raw * 0.9
    assert strong < light * 0.5
    assert strong < raw * 0.3
    # ... and the voice itself stays about as loud (within 3 dB)
    v_raw, v_strong = hiss_rms("anull", 2.5, 3.5), hiss_rms(ff.CLEANUP_STRONG, 2.5, 3.5)
    assert 0.7 * v_raw < v_strong < 1.4 * v_raw


def test_fade_filters_clamped():
    assert ff.fade_filters(5.0) == ""
    assert ff.fade_filters(5.0, 1.5, 2.0) == ",afade=t=in:st=0:d=1.500,afade=t=out:st=3.000:d=2.000"
    assert ff.fade_filters(1.0, 0, 3.0) == ",afade=t=out:st=0.000:d=1.000"


def _graph(monkeypatch, fn, *args, **kw):
    seen = {}
    monkeypatch.setattr(ff, "run_ffmpeg", lambda a, *r, **k: seen.setdefault("args", a))
    monkeypatch.setattr(ff, "_finish_audio", lambda *a, **k: None)
    fn(*args, **kw)
    a = seen["args"]
    return a[a.index("-filter_complex") + 1]


def test_music_fades_in_both_export_graphs(media, tmp_path, monkeypatch):
    """Trimmed (in=2, out=7) and delayed (trackStart=1) clip: fades run in the clip's own stream time, before adelay."""
    video = [{"path": media["voice"], "kind": "video", "hasAudio": True, "in": 0.0, "out": DUR}]
    m = {"path": media["music"], "in": 2.0, "out": 7.0, "trackStart": 1.0, "volume": 0.5, "duck": False, "fadeIn": 2.0, "fadeOut": 1.0}
    want = "volume=0.500,afade=t=in:st=0:d=2.000,afade=t=out:st=4.000:d=1.000,adelay=1000|1000"
    g = _graph(monkeypatch, ff.render_export, video, [m], (320, 240), 30, None, tmp_path / "a.mp4", Job(id="t", kind="export"), None)
    assert want in g
    extra = [{**m, "start": m["trackStart"], "speed": 1.0}]
    main = [{"path": media["voice"], "in": 0.0, "out": DUR, "speed": 1.0}]
    monkeypatch.setattr(ff, "start_compositor", lambda *a, **k: None)
    g2 = _graph(monkeypatch, ff.render_composite, tmp_path / "j.json", tmp_path / "l.log", (320, 240), 30, DUR, main, extra,
                None, tmp_path / "b.mp4", Job(id="t", kind="export"), None)
    assert want in g2


def test_music_fade_in_is_audible(media, tmp_path):
    out = tmp_path / "fade.mp4"
    video = [{"path": media["voice"], "kind": "video", "hasAudio": True, "in": 0.0, "out": DUR}]
    m = {"path": media["music"], "in": 2.0, "out": 7.0, "trackStart": 1.0, "volume": 1.0, "duck": False, "fadeIn": 2.0, "fadeOut": 1.0}
    ff.render_export(video, [m], (320, 240), 30, None, out, Job(id="t", kind="export"), None, mute_video=True, normalize=False)
    pcm = _pcm(out)
    start = _rms_db(pcm, 8000, 1.02, 1.12)   # fade gain <= 0.06
    full = _rms_db(pcm, 8000, 3.5, 4.5)      # past the fade in
    end = _rms_db(pcm, 8000, 5.92, 5.99)     # last 0.08 s of the fade out
    assert full - start >= 20, (start, full)
    assert full - end >= 15, (end, full)

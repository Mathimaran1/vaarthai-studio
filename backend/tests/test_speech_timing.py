"""Estimate-from-audio on synthetic speech: tone bursts with known gaps and known caption boundaries."""
import subprocess

import pytest

from services import speech_timing
from services.ffmpeg_service import FFMPEG, available

BURSTS = [(0.3, 2.0), (2.9, 1.0), (4.4, 3.0), (7.8, 1.5)]  # (start, length) of each "spoken" caption; gaps 0.6 / 0.5 / 0.4 s
TEXTS = ["a" * 20, "b" * 10, "c" * 30, "d" * 15]  # letters in proportion to the burst lengths


@pytest.fixture(scope="module")
def speech(tmp_path_factory):
    if not available():
        pytest.skip("ffmpeg missing")
    out = tmp_path_factory.mktemp("st") / "speech.wav"
    expr = "+".join(f"between(t,{s},{s + d})" for s, d in BURSTS)
    subprocess.run([FFMPEG, "-y", "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=16000:duration=9.6",
                    "-af", f"volume='0.5*({expr})':eval=frame", "-ac", "1", str(out)], check=True, capture_output=True)
    return out


def test_estimate_matches_known_boundaries(speech):
    r = speech_timing.estimate(speech, TEXTS)
    times = r["times"]
    assert len(times) == 4
    for (s, _), t in zip(BURSTS, times):
        assert abs(t["start"] - s) <= 0.3, (s, t)
    assert abs(times[-1]["end"] - (BURSTS[-1][0] + BURSTS[-1][1])) <= 0.3
    # back to back: no gaps or overlaps, inside the audio
    for a, b in zip(times, times[1:]):
        assert a["end"] == b["start"]
    assert times[-1]["end"] <= r["duration"]
    assert len(r["segments"]) == 4


def test_weights_and_threshold():
    assert speech_timing.noise_floor(-20) == -23
    assert speech_timing.noise_floor(-40) == -35
    assert speech_timing.weight("vanakkam.") == 8 + speech_timing.PAUSE_WEIGHT
    assert speech_timing.weight("வணக்கம்") >= 6  # Tamil letters and vowel signs count


def test_lay_out_skips_silence():
    times = speech_timing.lay_out(["aaaa", "aaaa"], [(0, 2), (3, 5)], 5)
    assert times == [(0, 3), (3, 5)]  # the boundary falls on the pause: next caption starts with the next speech


# --- Match to audio: pasted time blocks (rough whole-second anchors) moved to the real pauses ---
A_BURSTS = [(0.4, 3.0), (3.9, 2.6), (7.1, 3.2), (10.7, 2.8), (14.0, 2.5)]  # gaps 3.4-3.9, 6.5-7.1, 10.3-10.7, 13.5-14.0
A_BLOCKS = [("one two three", 0, 4), ("four five", 4, 6), ("six seven eight", 6, 11), ("nine ten", 11, 13), ("eleven", 13, 17)]


@pytest.fixture(scope="module")
def blocks_audio(tmp_path_factory):
    if not available():
        pytest.skip("ffmpeg missing")
    out = tmp_path_factory.mktemp("al") / "speech.wav"
    expr = "+".join(f"between(t,{s},{s + d})" for s, d in A_BURSTS)
    subprocess.run([FFMPEG, "-y", "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=16000:duration=17.2",
                    "-af", f"volume='0.5*({expr})':eval=frame", "-ac", "1", str(out)], check=True, capture_output=True)
    return out


def test_align_moves_boundaries_to_real_pauses(blocks_audio):
    r = speech_timing.align(blocks_audio, [{"text": t, "start": s, "end": e} for t, s, e in A_BLOCKS])
    times = r["times"]
    assert len(times) == 5
    for (s, d), t in zip(A_BURSTS, times):  # each block = its burst (anchors were off by up to 0.8 s)
        assert abs(t["start"] - s) <= 0.15, (s, t["start"])
        assert abs(t["end"] - (s + d)) <= 0.15, (s + d, t["end"])
    for a, b in zip(times, times[1:]):
        assert a["start"] < a["end"] <= b["start"]
    assert times[-1]["end"] <= r["duration"]
    for (text, _, _), t in zip(A_BLOCKS, times):  # words inside the block, in order
        ws = t["words"]
        assert [w["text"] for w in ws] == text.split()
        assert ws[0]["start"] >= t["start"] and ws[-1]["end"] <= t["end"]
        assert all(w["start"] <= w["end"] for w in ws)


def test_align_no_pause_falls_back_to_weights():
    sil = [(0.0, 0.5), (5.0, 5.5), (10.0, 10.3)]
    blocks = [{"text": "aaaa", "start": 0, "end": 2.5}, {"text": "bbbb", "start": 2.5, "end": 5.2},
              {"text": "cccc", "start": 5.2, "end": 12}]
    t = speech_timing.align_times(blocks, sil, 12.0)
    assert (t[0]["start"], t[0]["end"], t[1]["start"]) == (0.5, 2.75, 2.75)  # no pause near 2.5: equal letters split 0.5-5.0
    assert (t[1]["end"], t[2]["start"], t[2]["end"]) == (5.0, 5.5, 12.0)  # the pause at 5.0-5.5
    # words skip the internal pause 10.0-10.3 of the last block
    assert all(not (10.0 < w["start"] < 10.3) for w in t[2]["words"])

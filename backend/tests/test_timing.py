from models import GenerateOptions
from services.timing_service import chunk_captions, distribute, map_words, sync_lines, wrap_lines


def W(text, s, e):
    return {"text": text, "start": s, "end": e}


def test_map_words_same_count_keeps_timings():
    orig = [W("நான்", 0, 0.5), W("வொர்க்", 0.5, 1.0), W("பண்றேன்", 1.0, 1.6)]
    out = map_words(orig, "Naan work panren", 0, 1.6)
    assert [w["start"] for w in out] == [0, 0.5, 1.0]
    assert out[2]["text"] == "panren"


def test_map_words_different_count_distributes_by_length():
    orig = [W("a", 1.0, 1.5), W("b", 1.5, 3.0)]
    out = map_words(orig, "aa bbbb cc", 1.0, 3.0)
    assert len(out) == 3
    assert out[0]["start"] == 1.0 and abs(out[-1]["end"] - 3.0) < 1e-6
    assert out[1]["end"] - out[1]["start"] > out[0]["end"] - out[0]["start"]


def test_wrap_lines():
    assert wrap_lines("Naan content sales-la work panren".split(), 20) == ["Naan content", "sales-la work panren"]


def test_chunk_respects_limits():
    words = [W(t, i * 0.4, i * 0.4 + 0.35) for i, t in enumerate("Naan content sales-la work panren indha video-la oru tip solren".split())]
    caps = chunk_captions([words], GenerateOptions(maxLines=2, charsPerLine=20, wordsPerCaption="short", ratio="9:16"))
    assert len(caps) >= 2
    for c in caps:
        lines = c["text"].split("\n")
        assert len(lines) <= 2
        assert len(c["words"]) <= 6
        assert c["y"] == 0.62 and c["end"] > c["start"]
    one = chunk_captions([words], GenerateOptions(wordsPerCaption="one"))
    assert len(one) == len(words)


def test_sync_proportional_without_transcript():
    out = sync_lines(["short", "a much longer line here"], [(1.0, 3.0), (5.0, 7.0)], 8.0)
    assert len(out) == 2
    assert out[0][0] == 1.0
    assert out[1][1] <= 7.0 + 1e-6
    assert out[0][1] <= out[1][0] + 1e-6


def test_sync_aligns_with_transcript():
    transcript = [W("Vanakkam", 0.5, 1.0), W("friends", 1.0, 1.4), W("naan", 3.0, 3.3), W("work", 3.3, 3.7), W("panren", 3.7, 4.2)]
    out = sync_lines(["Vanakkam friends", "Naan WORK panren!"], [(0.5, 4.2)], 5.0, transcript)
    assert out[0][0] == 0.5
    assert out[1][0] == 3.0 and abs(out[1][1] - 4.2) < 1e-6


def test_distribute_empty():
    assert distribute([], 0, 1) == []

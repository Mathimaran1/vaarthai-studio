from services.transcript_filter import clean_segments, word_ok


def seg(i, words):
    return {"id": f"s{i}", "text": " ".join(words), "start": i, "end": i + 1,
            "words": [{"text": w, "start": i + k * 0.1, "end": i + k * 0.1 + 0.1} for k, w in enumerate(words)]}


def test_word_ok_scripts():
    for w in ("Naan", "வணக்கம்", "café", "50%", "pannitten,", "🙂"):
        assert word_ok(w), w
    for w in ("ссыл", "완전yaal", "你好", "مرحبا", "Wörter☃x".replace("☃", "한")):
        assert not word_ok(w), w


def test_drops_foreign_words_and_counts():
    segs, n = clean_segments([seg(0, ["Naan", "ссыл", "work", "완전yaal"]), seg(1, ["ok"])])
    assert n == 2
    assert [w["text"] for w in segs[0]["words"]] == ["Naan", "work"] and segs[0]["text"] == "Naan work"
    assert len(segs) == 2


def test_drops_loops_of_four_or_more_but_keeps_three():
    segs, n = clean_segments([seg(0, ["aama", "aama", "aama", "aama", "sari"]), seg(1, ["ha", "ha", "ha", "ok"])])
    assert n == 4 and segs[0]["text"] == "sari" and segs[1]["text"] == "ha ha ha ok"


def test_empty_segment_is_dropped():
    segs, n = clean_segments([seg(0, ["ссыл"]), seg(1, ["ok"])])
    assert n == 1 and [s["id"] for s in segs] == ["s1"]

"""LLM path with a fake Ollama: batching, id mapping, fallback for missing ids."""
from models import SpellingStyle, WordListEntry
from services import tanglish_service as ts


def test_batches_and_fallback(monkeypatch):
    calls = []

    def fake_chat(system, user):
        calls.append(user)
        import json
        items = json.loads(user.split("Now convert this input:\n", 1)[1])["items"]
        # Drop the last item to prove we fall back per item, never shift ids.
        return {"items": [{"id": it["id"], "text": f"tg-{it['id']}"} for it in items[:-1]]}

    monkeypatch.setattr(ts, "_chat_json", fake_chat)
    monkeypatch.setattr(ts, "ollama_status", lambda: {"running": True, "model": "x", "modelReady": True})
    items = [{"id": f"s{i}", "text": "நான்"} for i in range(25)]
    out = ts.to_tanglish(items, SpellingStyle(), [WordListEntry(hears="tg-s0", write="FIRST")])
    assert len(calls) == 2  # batches of 20
    assert out["s0"] == "FIRST"  # word list applied after LLM
    assert out["s1"] == "tg-s1"
    assert out["s19"] == "Naan" and out["s24"] == "Naan"  # missing -> rule-based fallback


def test_prompt_contains_style_rules():
    rules = ts.style_rules(SpellingStyle(zh="l", verb="pannuren"))
    assert any("Tamil" in r for r in rules) and any("pannuren" in r for r in rules)

"""Storytelling helpers that need no AI: B-roll moments picked from caption words."""
from __future__ import annotations

_STOP = set("""naan nee neenga avan aval adhu idhu indha andha oru enna epdi eppadi en enakku unakku ungalukku
romba konjam nalla la le ku ah um oh and the a an to of in on is are was it this that for with you i we they
pannunga panren pannuren panna pannu solren solluren sollunga varen vanga po poi irukku irukken iruku dhaan than
so but or if just very really like also yeah okay ok""".split())


def suggest_broll(captions: list[dict]) -> list[dict]:
    """Timeline markers with a stock search word: the most visual (longest content) word every ~6 s."""
    out, next_t = [], 0.0
    for c in sorted(captions, key=lambda c: c["start"]):
        if c["start"] < next_t:
            continue
        words = [w.strip("?.,!").lower() for w in c["text"].split()]
        cands = [w for w in words if w not in _STOP and len(w) > 3 and not w.isdigit()]
        if cands:
            out.append({"time": round(c["start"], 2), "label": max(cands, key=len).split("-")[0]})
            next_t = c["start"] + 6
    return out

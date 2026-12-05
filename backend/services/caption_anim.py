"""Python mirror of shared/captionAnim.ts (caption In / Out / Loop curves).

The preview evaluates the TS version every frame; the export turns the same
curves into libass tags (see ass_builder._anim_tags). Keep both in sync.
"""
from __future__ import annotations

DEFAULT_ANIM_DUR = 0.3
MIN_ANIM_DUR = 0.1
MAX_ANIM_DUR = 1.0


def _clamp01(v: float) -> float:
    return min(1.0, max(0.0, v))


def _ease_out(p: float) -> float:
    return 1 - (1 - p) ** 3


def _ease_in_out(p: float) -> float:
    return 4 * p ** 3 if p < 0.5 else 1 - ((-2 * p + 2) ** 3) / 2


def _back_out(p: float) -> float:
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2


def anim_durations(start: float, end: float, in_kind: str, out_kind: str,
                   in_dur: float = DEFAULT_ANIM_DUR, out_dur: float = DEFAULT_ANIM_DUR) -> tuple[float, float]:
    length = max(0.0, end - start)
    i = min(MAX_ANIM_DUR, max(MIN_ANIM_DUR, in_dur)) if in_kind and in_kind != "none" else 0.0
    o = min(MAX_ANIM_DUR, max(MIN_ANIM_DUR, out_dur)) if out_kind and out_kind != "none" else 0.0
    if i + o > length and i + o > 0:
        k = length / (i + o)
        i *= k
        o *= k
    return i, o


def anim_progress(t: float, start: float, end: float, in_d: float, out_d: float) -> tuple[float, float]:
    pin = _clamp01((t - start) / in_d) if in_d > 0 else 1.0
    pout = _clamp01(1 - (end - t) / out_d) if out_d > 0 else 0.0
    return pin, pout


def in_scale(kind: str, p: float) -> float:
    if kind == "pop":
        return 0.5 + 0.5 * _back_out(p)
    if kind == "bounce":
        if p < 0.45:
            return 0.3 + 0.88 * _ease_out(p / 0.45)
        if p < 0.75:
            return 1.18 - 0.24 * _ease_in_out((p - 0.45) / 0.3)
        return 0.94 + 0.06 * _ease_in_out((p - 0.75) / 0.25)
    return 1.0


def out_scale(kind: str, q: float) -> tuple[float, float]:
    if kind == "pop":
        s = 1 - 0.5 * q * q
        return s, s
    if kind == "slide":
        return 1.0, 1 - 0.9 * q * q
    return 1.0, 1.0


def loop_period(kind: str) -> float:
    return 0.7 if kind == "pulse" else 0.5


def loop_value(kind: str, u: float) -> float:
    """pulse = scale (1 → 1.06 → 1), wiggle = degrees clockwise (0 → 3 → -3 → 0)."""
    period = loop_period(kind)
    ph = (u % period) / period
    if kind == "pulse":
        return 1 + 0.06 * (ph * 2 if ph < 0.5 else 2 - ph * 2)
    if kind == "wiggle":
        return 3 * (4 * ph if ph < 0.25 else 2 - 4 * ph if ph < 0.75 else 4 * ph - 4)
    return 0.0


def anim_frame(st, cap_len: float, t: float) -> tuple[float, float, float, float]:
    """(scaleX, scaleY, rotateDeg clockwise, opacity) at t seconds into the caption."""
    in_k, out_k, loop = st.animation, st.animOut, st.animLoop
    in_d, out_d = anim_durations(0, cap_len, in_k, out_k, st.animInDur, st.animOutDur)
    pin, pout = anim_progress(t, 0, cap_len, in_d, out_d)
    si = in_scale(in_k, pin)
    ox, oy = out_scale(out_k, pout)
    ls, rot = 1.0, 0.0
    if loop in ("pulse", "wiggle") and in_d <= t <= cap_len - out_d:
        v = loop_value(loop, t - in_d)
        if loop == "pulse":
            ls = v
        else:
            rot = v
    return si * ox * ls, si * oy * ls, rot, anim_opacity(in_k, out_k, pin, pout)


def anim_opacity(in_kind: str, out_kind: str, pin: float, pout: float) -> float:
    a = pin if in_kind == "fade" else 1.0
    b = 1 - pout if out_kind and out_kind != "none" else 1.0
    return a * b

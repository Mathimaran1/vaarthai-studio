"""Build .ass subtitles (burned in by libass) plus .srt / .txt side files.

Coordinates: PlayResX/PlayResY = output size. Caption font size in the data
model is CSS px on the export reference frame (1080 px wide for 9:16 and 1:1,
1920 px wide for 16:9), scaled to the output width; the browser preview uses
the same rule (frameWidth / referenceWidth).

Matching the browser: libass sizes text so that Fontsize = winAscent +
winDescent, while CSS font-size = 1 em. So the ASS Fontsize is em × that
font's (winAscent+winDescent)/unitsPerEm (read from the font files). Each
line is placed as its own event so line spacing equals CSS line-height.
"""
from __future__ import annotations

import hashlib
from typing import Optional


from models import Caption, CaptionStyle

import re

from services.caption_anim import anim_durations, anim_frame, loop_period
from services.fonts import TAMIL_FALLBACK, TAMIL_RE, has_tamil, libass_ratio, text_width_em, weight


TAMIL_RUN_RE = re.compile(r"[\u0B80-\u0BFF]+")


def ref_width(W: int, H: int) -> int:
    """Export reference width the stored font size is relative to."""
    return 1920 if W > H else 1080


def ass_color(hex_color: Optional[str], default: str = "&H00FFFFFF") -> str:
    """#rrggbb or #rrggbbaa -> &HAABBGGRR (ASS alpha: 00 opaque, FF transparent)."""
    if not hex_color:
        return default
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) not in (6, 8):
        return default
    r, g, b = h[0:2], h[2:4], h[4:6]
    a = "00"
    if len(h) == 8:
        a = f"{255 - int(h[6:8], 16):02X}"
    return f"&H{a}{b}{g}{r}".upper()


def ass_time(t: float) -> str:
    t = max(0.0, t)
    cs = int(round(t * 100))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _escape(text: str) -> str:
    return text.replace("\\", "/").replace("{", "(").replace("}", ")")


HL_GAP_EM = 0.15  # extra gap per word boundary with word highlight: pill padding (0.15em) leaves one normal space each side


def word_gap(style: CaptionStyle, em: float) -> float:
    """Distance between neighbouring words: one space (+0.15em when the word highlight pill is on)."""
    return text_width_em(style.font, " ") * em + (HL_GAP_EM * em if style.wordHighlight else 0.0)


def font_px(style: CaptionStyle, W: int, H: int) -> float:
    """CSS-equivalent em size in output pixels."""
    return style.size * W / ref_width(W, H)


def ass_fontsize(style: CaptionStyle, W: int, H: int) -> float:
    return font_px(style, W, H) * libass_ratio(style.font)


def layout_lines(cap: Caption, W: int, H: int) -> list[list[str]]:
    """Manual line wrapping (ASS WrapStyle 2) using the font's real glyph
    advances, so lines break where the browser preview breaks them."""
    em = font_px(cap.style, W, H)
    max_w = cap.maxWidth * W
    space = word_gap(cap.style, em)
    lines: list[list[str]] = []
    for manual in cap.text.split("\n"):
        cur: list[str] = []
        cur_w = 0.0
        for tok in manual.split():
            w = text_width_em(cap.style.font, tok) * em
            if cur and cur_w + space + w > max_w:
                lines.append(cur)
                cur, cur_w = [tok], w
            else:
                cur_w = cur_w + (space if cur else 0) + w
                cur.append(tok)
        if cur:
            lines.append(cur)
    return lines


def _line_positions(cap: Caption, n_lines: int, W: int, H: int) -> list[str]:
    """One \\pos per line: lines are spaced by lineSpacing × em, centred on y,
    exactly like the CSS block in the preview."""
    em = font_px(cap.style, W, H)
    pitch = cap.style.lineSpacing * em
    if cap.style.align == "left":
        an, x = 4, (cap.x - cap.maxWidth / 2) * W
    elif cap.style.align == "right":
        an, x = 6, (cap.x + cap.maxWidth / 2) * W
    else:
        an, x = 5, cap.x * W
    return [f"\\an{an}\\pos({x:.1f},{cap.y * H + (i - (n_lines - 1) / 2) * pitch:.1f})" for i in range(n_lines)]


def _render_text(
    lines: list[list[str]], style: CaptionStyle, fs: float,
    active: Optional[int] = None, visible_upto: Optional[int] = None,
    emphasis: Optional[set[int]] = None,
) -> list[str]:
    """ASS text per line with per-word overrides (fs = em in px)."""
    primary = ass_color(style.color)
    base_bord = 0.0 if style.bg else _outline(style, fs)
    # Extra width on the space (libass letter spacing) so the highlight pill never touches its neighbours.
    sep = "{\\fsp%.1f} {\\fsp0}" % (HL_GAP_EM * fs) if style.wordHighlight else " "
    out_lines = []
    k = 0
    for line in lines:
        parts = []
        for tok in line:
            t = _escape(tok)
            if not has_tamil(style.font) and TAMIL_RE.search(t):
                # Only the Tamil letters switch to the fallback font (like the browser).
                t = TAMIL_RUN_RE.sub(lambda m: f"{{\\fn{TAMIL_FALLBACK}}}{m.group(0)}{{\\fn{style.font}}}", t)
            if visible_upto is not None and k > visible_upto:
                t = f"{{\\alpha&HFF&}}{t}{{\\alpha&H00&}}"
            elif active is not None and k == active:
                # Dark text, no outline: the highlight pill is a shape drawn behind it (see _shapes).
                t = f"{{\\c&H110E0E&\\bord0}}{t}{{\\c{primary}\\bord{base_bord:.1f}}}"
            elif emphasis and k in emphasis:
                kw = ass_color(style.keywordColor or style.highlightColor)
                t = f"{{\\c{kw}}}{t}{{\\c{primary}}}"
            parts.append(t)
            k += 1
        out_lines.append(sep.join(parts))
    return out_lines


def _outline(st: CaptionStyle, em: float) -> float:
    """Outline width in px (same as the preview's text-shadow radius)."""
    return st.strokeWidth * em / 64


def _ms(x: float) -> int:
    return int(round(x * 1000))


_SAMPLES = 8  # \t segments per In / Out animation (linear between samples of the shared curve)


def _anim_tags(st: CaptionStyle, cap_len: float, s: float, e: float) -> str:
    """In / out / loop override tags for one event covering [s, e] seconds into the caption.

    Samples services/caption_anim.py (mirror of shared/captionAnim.ts, which
    drives the preview), so the export animates like the preview.
    """
    in_k, out_k, loop = st.animation, st.animOut, st.animLoop
    in_d, out_d = anim_durations(0, cap_len, in_k, out_k, st.animInDur, st.animOutDur)
    scaled = in_k in ("pop", "bounce") or out_k in ("pop", "slide") or loop == "pulse"
    rotated = loop == "wiggle"
    tags = ""
    if scaled or rotated:
        pts: set[float] = {e}
        if in_k in ("pop", "bounce"):
            pts |= {in_d * k / _SAMPLES for k in range(1, _SAMPLES + 1)}
        if out_k in ("pop", "slide"):
            pts |= {cap_len - out_d + out_d * k / _SAMPLES for k in range(1, _SAMPLES + 1)}
        if loop in ("pulse", "wiggle"):
            step = loop_period(loop) / 4  # the loop wave is linear between quarter periods
            u = in_d
            while u < cap_len - out_d:
                pts.add(u)
                u += step
            pts.add(cap_len - out_d)

        def fmt(t: float) -> str:
            sx, sy, rot, _ = anim_frame(st, cap_len, t)
            out = f"\\fscx{sx * 100:.1f}\\fscy{sy * 100:.1f}" if scaled else ""
            if rotated:
                out += f"\\frz{-rot:.2f}"  # libass rotates counter-clockwise
            return out

        prev_t, prev = s, fmt(s)
        tags += prev
        for p in sorted(x for x in pts if s < x <= e):
            cur = fmt(p)
            if cur != prev:
                tags += f"\\t({_ms(prev_t - s)},{_ms(p - s)},{cur})"
            prev_t, prev = p, cur

    if in_k == "fade" or (out_k and out_k != "none"):
        # Opacity is piecewise linear (rise, hold, fall): exactly what \fade draws.
        def alpha(t: float) -> int:
            return round(255 * (1 - anim_frame(st, cap_len, t)[3]))
        length = e - s
        t2 = min(max(in_d - s, 0.0), length) if in_k == "fade" else 0.0
        t3 = min(max(cap_len - out_d - s, t2), length) if out_k and out_k != "none" else length
        a1, a2, a3 = alpha(s), alpha(s + t2), alpha(e)
        if a1 or a2 or a3:
            tags += f"\\fade({a1},{a2},{a3},0,{_ms(t2)},{_ms(t3)},{_ms(length)})"
    return tags


def caption_events(cap: Caption, W: int, H: int) -> list[str]:
    """One or more Dialogue lines for a caption."""
    st = cap.style
    fs = font_px(st, W, H)
    lines = layout_lines(cap, W, H)
    if not lines:
        return []
    n_tok = sum(len(l) for l in lines)
    positions = _line_positions(cap, len(lines), W, H)
    style_name = f"S{_style_key(st)}"
    emphasis = {i for i, w in enumerate(cap.words or []) if w.emphasis and i < n_tok}
    cap_len = cap.end - cap.start

    # Highlight: real word timings (clamped to the caption), else spread over the caption.
    hl_starts: list[float] = []
    if st.wordHighlight:
        # Stale word timings (outside the caption's own range) are ignored: spread evenly instead.
        fresh = bool(cap.words) and all(cap.start - 0.05 <= w.start <= cap.end + 0.05 for w in cap.words)
        if fresh and len(cap.words) <= n_tok:
            hl_starts = [max(cap.start, w.start) for w in cap.words]
        else:
            hl_starts = [cap.start + cap_len * i / n_tok for i in range(n_tok)]
    # Typewriter: word i appears at start + In·i/n (shared/captionAnim.ts revealCount).
    tw_starts: list[float] = []
    if st.animation == "typewriter":
        in_d, _ = anim_durations(0, cap_len, st.animation, st.animOut, st.animInDur, st.animOutDur)
        tw_starts = [cap.start + in_d * i / n_tok for i in range(n_tok)]

    # One event per change of active word / revealed words.
    cuts = sorted({cap.start, *(t for t in hl_starts + tw_starts if cap.start < t < cap.end)})
    events: list[tuple[float, float, Optional[int], list[str], Optional[int]]] = []
    for i, s in enumerate(cuts):
        e = cuts[i + 1] if i + 1 < len(cuts) else cap.end
        if e - s < 0.01:
            continue
        active = max((k for k, t in enumerate(hl_starts) if t <= s + 1e-6), default=0) if hl_starts else None
        visible = max((k for k, t in enumerate(tw_starts) if t <= s + 1e-6), default=0) if tw_starts else None
        events.append((s, e, active, _render_text(lines, st, fs, active=active, visible_upto=visible, emphasis=emphasis), visible))
    if not events:
        events.append((cap.start, cap.end, None, _render_text(lines, st, fs, emphasis=emphasis), None))

    out = []
    geo = _geometry(cap, lines, W, H)
    for s, e, active, line_texts, visible in events:
        anim = _anim_tags(st, cap_len, s - cap.start, e - cap.start)
        # Glow: the same text with a blurred, translucent outline in the glow colour, under everything else.
        if st.glow > 0 and not st.bg:
            for pos, text in zip(positions, _glow_lines(lines, st, fs, visible)):
                out.append(f"Dialogue: 1,{ass_time(s)},{ass_time(e)},{style_name},,0,0,0,,{{{pos}{anim}{_glow_tags(st, fs)}}}{text}")
        # Layer 0: caption box, layer 1: highlight pill, layer 2: text — shapes never cover text.
        for layer, shape in _shapes(cap, geo, active, fs):
            out.append(f"Dialogue: {layer},{ass_time(s)},{ass_time(e)},{style_name},,0,0,0,,{{{shape[0]}{anim}}}{shape[1]}")
        for pos, text in zip(positions, line_texts):
            out.append(f"Dialogue: 2,{ass_time(s)},{ass_time(e)},{style_name},,0,0,0,,{{{pos}{anim}}}{text}")
    return out


def _glow_tags(st: CaptionStyle, fs: float) -> str:
    r = st.glow * fs / 64
    col, _ = _split_color(ass_color(st.glowColor or st.highlightColor))
    return f"\\bord{r:.1f}\\3c{col}\\3a&H18&\\1a&HFF&\\shad0\\blur{r * 0.6:.1f}"


def _glow_lines(lines: list[list[str]], st: CaptionStyle, fs: float, visible_upto: Optional[int]) -> list[str]:
    out, k = [], 0
    for line in lines:
        parts = []
        for tok in line:
            t = _escape(tok)
            parts.append(f"{{\\alpha&HFF&}}{t}" if visible_upto is not None and k > visible_upto else t)
            k += 1
        out.append(("{\\fsp%.1f} {\\fsp0}" % (HL_GAP_EM * fs) if st.wordHighlight else " ").join(parts))
    return out


def _split_color(c: str) -> tuple[str, str]:
    """'&HAABBGGRR' → ('&HBBGGRR&', '&HAA&') for \\1c / \\1a."""
    v = c.replace("&H", "").replace("&", "").rjust(8, "0")
    return f"&H{v[2:]}&", f"&H{v[:2]}&"


def _round_rect(w: float, h: float, r: float) -> str:
    """ASS drawing of a w×h rectangle with corner radius r, origin top-left."""
    r = max(0.0, min(r, w / 2, h / 2))
    k = r * 0.4477  # bezier handle offset (1 - 0.5523)
    f = lambda v: f"{v:.1f}"
    if r < 0.5:
        return f"m 0 0 l {f(w)} 0 {f(w)} {f(h)} 0 {f(h)}"
    return (f"m {f(r)} 0 l {f(w - r)} 0 b {f(w - k)} 0 {f(w)} {f(k)} {f(w)} {f(r)} "
            f"l {f(w)} {f(h - r)} b {f(w)} {f(h - k)} {f(w - k)} {f(h)} {f(w - r)} {f(h)} "
            f"l {f(r)} {f(h)} b {f(k)} {f(h)} 0 {f(h - k)} 0 {f(h - r)} "
            f"l 0 {f(r)} b 0 {f(k)} {f(k)} 0 {f(r)} 0")


def _geometry(cap: Caption, lines: list[list[str]], W: int, H: int) -> dict:
    """Line boxes and word boxes in output px, matching the preview's CSS layout."""
    st = cap.style
    em = font_px(st, W, H)
    pitch = st.lineSpacing * em
    space = word_gap(st, em)
    n = len(lines)
    rows = []
    for i, line in enumerate(lines):
        widths = [text_width_em(st.font, tok) * em for tok in line]
        lw = sum(widths) + space * max(0, len(widths) - 1)
        if st.align == "left":
            x0 = (cap.x - cap.maxWidth / 2) * W
        elif st.align == "right":
            x0 = (cap.x + cap.maxWidth / 2) * W - lw
        else:
            x0 = cap.x * W - lw / 2
        cy = cap.y * H + (i - (n - 1) / 2) * pitch
        words, x = [], x0
        for w in widths:
            words.append((x, w))
            x += w + space
        rows.append({"x0": x0, "w": lw, "cy": cy, "words": words})
    return {"em": em, "pitch": pitch, "rows": rows}


def _shapes(cap: Caption, geo: dict, active: Optional[int], fs: float) -> list[tuple[int, tuple[str, str]]]:
    """(layer, (override tags, drawing)) for the caption box and the active-word pill."""
    st = cap.style
    em, pitch, rows = geo["em"], geo["pitch"], geo["rows"]
    out: list[tuple[int, tuple[str, str]]] = []
    if not rows:
        return out
    if st.bg:
        # One box around the whole block: padding 0.12em × 0.3em (CSS), corners like the preview card.
        pad_x, pad_y = 0.3 * em, 0.12 * em
        left = min(r["x0"] for r in rows) - pad_x
        right = max(r["x0"] + r["w"] for r in rows) + pad_x
        top = rows[0]["cy"] - pitch / 2 - pad_y
        bottom = rows[-1]["cy"] + pitch / 2 + pad_y
        col, alpha = _split_color(ass_color(st.bg, "&H80000000"))
        w, h = right - left, bottom - top
        tags = f"\\an5\\pos({(left + right) / 2:.1f},{(top + bottom) / 2:.1f})\\bord0\\shad0\\1c{col}\\1a{alpha}\\p1"
        out.append((0, (tags, _round_rect(w, h, 0.18 * em) + "{\\p0}")))
    if active is not None:
        k = 0
        for r in rows:
            for (x, w) in r["words"]:
                if k == active:
                    # Inline background of the active word: font content area tall, 0.15em side padding, 0.16em radius.
                    ph = em * libass_ratio(st.font)
                    pw = w + 0.3 * em
                    col, alpha = _split_color(ass_color(st.highlightColor))
                    tags = f"\\an5\\pos({x + w / 2:.1f},{r['cy']:.1f})\\bord0\\shad0\\1c{col}\\1a{alpha}\\p1"
                    out.append((1, (tags, _round_rect(pw, ph, 0.16 * em) + "{\\p0}")))
                    return out
                k += 1
    return out


def _style_key(st: CaptionStyle) -> str:
    raw = f"{st.font}|{st.size}|{st.color}|{st.stroke}|{st.strokeWidth}|{st.bg}|{st.bold}|{st.italic}"
    if st.shadow:
        raw += f"|sh{st.shadow}"
    return hashlib.md5(raw.encode()).hexdigest()[:10]


def _style_line(st: CaptionStyle, W: int, H: int) -> str:
    fs = font_px(st, W, H)
    bord = _outline(st, fs)
    # Drop shadow: same units as the stroke (preview: 50% black text-shadow offset by this many px).
    shad = 0.0 if st.bg else st.shadow * fs / 64
    if st.bg:
        # The box is drawn as one rounded shape behind the whole caption (see _shapes), like the preview.
        # (libass's BorderStyle 3 draws one box per line: boxes overlap and cover the line above.)
        border_style, outline_col, back, bord = 1, "&HFF000000", "&HFF000000", 0.0
    else:
        border_style, outline_col, back = 1, ass_color(st.stroke, "&H00000000"), "&H80000000"
    return (f"Style: S{_style_key(st)},{st.font},{ass_fontsize(st, W, H):.1f},{ass_color(st.color)},{ass_color(st.color)},"
            f"{outline_col},{back},{-1 if weight(st.font) >= 600 else 0},{-1 if st.italic else 0},0,0,100,100,0,0,"
            f"{border_style},{bord:.1f},{shad:.1f},5,10,10,10,1")


def build_ass(captions: list[Caption], W: int, H: int) -> str:
    styles: dict[str, str] = {}
    for c in captions:
        styles.setdefault(_style_key(c.style), _style_line(c.style, W, H))
    events: list[str] = []
    for c in sorted(captions, key=lambda c: c.start):
        if c.end > c.start and c.text.strip():
            events += caption_events(c, W, H)
    return "\n".join([
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {W}",
        f"PlayResY: {H}",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "YCbCr Matrix: TV.709",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
        "MarginR, MarginV, Encoding",
        *styles.values(),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
        *events,
        "",
    ])


# ---------------------------------------------------------------------------
# Side files
# ---------------------------------------------------------------------------

def srt_time(t: float) -> str:
    ms = int(round(max(0.0, t) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt(captions: list[Caption]) -> str:
    blocks = []
    for i, c in enumerate(sorted(captions, key=lambda c: c.start), start=1):
        blocks.append(f"{i}\n{srt_time(c.start)} --> {srt_time(c.end)}\n{c.text.strip()}\n")
    return "\n".join(blocks)


def build_txt(captions: list[Caption]) -> str:
    """Plain text: blank line between captions (re-importable by the parser)."""
    return "\n\n".join(c.text.strip() for c in sorted(captions, key=lambda c: c.start)) + "\n"

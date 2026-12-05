from pathlib import Path

from models import Caption, CaptionStyle, Word
from services.ass_builder import ass_color, ass_time, build_ass, build_srt, build_txt


def cap(**kw):
    base = dict(id="c1", text="Naan content sales-la\nwork panren", start=1.0, end=3.0, x=0.5, y=0.65,
                maxWidth=0.8, style=CaptionStyle(wordHighlight=False, animation="none"))
    base.update(kw)
    return Caption(**base)


def test_color_and_time():
    assert ass_color("#ff8000") == "&H000080FF"
    assert ass_color("#00000080").startswith("&H7F")
    assert ass_time(3723.456) == "1:02:03.46"


def test_build_ass_positions_and_lines():
    ass = build_ass([cap()], 1080, 1920)
    assert "PlayResX: 1080" in ass and "PlayResY: 1920" in ass
    # Two lines, each its own event, centred on y=0.65*1920=1248 with pitch 1.2em (64px -> 76.8px)
    assert "\\an5\\pos(540.0,1209.6)}Naan content sales-la" in ass
    assert "\\an5\\pos(540.0,1286.4)}work panren" in ass


def test_word_highlight_creates_events():
    words = [Word(text=t, start=1 + i * 0.4, end=1.4 + i * 0.4) for i, t in enumerate("Naan content sales-la work panren".split())]
    ass = build_ass([cap(words=words, style=CaptionStyle(wordHighlight=True, animation="pop"))], 1080, 1920)
    texts = [l for l in ass.splitlines() if l.startswith("Dialogue: 2,")]
    pills = [l for l in ass.splitlines() if l.startswith("Dialogue: 1,")]
    assert len(texts) == 10  # 5 word events x 2 lines
    assert len(pills) == 5 and all("\\p1" in p and "\\1c&HB5E03E&" in p for p in pills)  # one pill per word, behind the text
    # The pill moves to the active word
    xs = [float(p.split("\\pos(")[1].split(",")[0]) for p in pills]
    assert len(set(xs)) >= 3
    # Pop-in (0.3 s) only animates the first word event (both of its lines), not later events
    assert "\\fscx50.0\\fscy50.0\\t(0," in texts[0] and "\\fscx50.0" in texts[1]
    assert "\\fscx100.0" in texts[2] and "\\t(" not in texts[2]


def test_box_style_and_left_align():
    ass = build_ass([cap(style=CaptionStyle(bg="#000000cc", align="left", wordHighlight=False))], 1920, 1080)
    assert "\\an4" in ass
    style_line = next(l for l in ass.splitlines() if l.startswith("Style: S"))
    assert ",3," not in style_line  # no per-line opaque boxes (they overlap and cover the line above)
    boxes = [l for l in ass.splitlines() if l.startswith("Dialogue: 0,")]
    assert len(boxes) == 1 and "\\p1" in boxes[0] and "\\1a&H33&" in boxes[0]  # one box for the whole caption, 80% opaque


def test_srt_and_txt():
    c = [cap(), cap(id="c2", text="Nandri", start=4, end=5)]
    srt = build_srt(c)
    assert "00:00:01,000 --> 00:00:03,000" in srt and srt.startswith("1\n")
    assert build_txt(c) == "Naan content sales-la\nwork panren\n\nNandri\n"


def test_out_and_loop_animations_and_keyword_colour():
    st = CaptionStyle(wordHighlight=False, animation="none", animOut="fade", animLoop="pulse",
                      keywordColor="#ff0000", bold=False, italic=True)
    words = [Word(text="Naan", start=1, end=1.5, emphasis=True), Word(text="work", start=1.5, end=2)]
    ass = build_ass([cap(text="Naan work", words=words, style=st)], 1080, 1920)
    d = next(l for l in ass.splitlines() if l.startswith("Dialogue"))
    assert "\\fade(0,0,255,0,0,1700,2000)" in d and "\\fscx106" in d  # 0.3 s fade out at the end
    assert "\\c&H000000FF}Naan" in d  # keyword colour (red) on "Naan"
    style_line = next(l for l in ass.splitlines() if l.startswith("Style: S"))
    assert ",-1,-1,0,0,100,100," in style_line  # Poppins file is ExtraBold (no faux bold), italic on


def test_anim_progress_start_mid_end():
    from services.caption_anim import anim_durations, anim_progress
    in_d, out_d = anim_durations(1, 3, "pop", "fade", 0.3, 0.3)
    assert anim_progress(1.0, 1, 3, in_d, out_d) == (0.0, 0.0)  # t=0: In just starting
    assert anim_progress(2.0, 1, 3, in_d, out_d) == (1.0, 0.0)  # mid: fully in, not out
    assert anim_progress(3.0, 1, 3, in_d, out_d) == (1.0, 1.0)  # end: fully out


def test_short_caption_in_plus_out_never_longer_than_caption():
    from services.caption_anim import anim_durations
    i, o = anim_durations(0, 0.4, "pop", "fade", 0.3, 0.3)
    assert abs(i + o - 0.4) < 1e-9 and abs(i - o) < 1e-9


def test_typewriter_reveals_over_in_duration_and_fade_in():
    st = CaptionStyle(wordHighlight=False, animation="typewriter", animInDur=0.6)
    ass = build_ass([cap(text="a b c", style=st)], 1080, 1920)
    texts = [l for l in ass.splitlines() if l.startswith("Dialogue: 2,")]
    assert len(texts) == 3 and texts[1].startswith("Dialogue: 2,0:00:01.20")  # word 2 at 1 + 0.6·1/3
    fade = build_ass([cap(style=CaptionStyle(wordHighlight=False, animation="fade", animInDur=0.5))], 1080, 1920)
    assert "\\fade(255,0,0,0,500,2000,2000)" in fade


def test_alignment_moves_wrapped_lines():
    long = "one two three four five six seven eight nine ten eleven twelve"
    xs = {}
    for a in ("left", "center", "right"):
        st = CaptionStyle(wordHighlight=False, animation="none", align=a)
        ass = build_ass([cap(text=long, maxWidth=0.5, style=st)], 1080, 1920)
        lines = [l for l in ass.splitlines() if l.startswith("Dialogue: 2,")]
        assert len(lines) >= 2  # wrapped
        xs[a] = lines[0].split("\\an")[1][:1], float(lines[0].split("\\pos(")[1].split(",")[0])
    assert xs["left"] == ("4", 270.0) and xs["center"] == ("5", 540.0) and xs["right"] == ("6", 810.0)


def test_fontsize_matches_css_em():
    from services.ass_builder import libass_ratio
    ass = build_ass([cap(style=CaptionStyle(font="Poppins", size=64, wordHighlight=False))], 1080, 1920)
    style_line = next(l for l in ass.splitlines() if l.startswith("Style: S"))
    size = float(style_line.split(",")[2])
    assert abs(size - 64 * libass_ratio("Poppins")) < 0.1 and libass_ratio("Poppins") > 1.5
    # 16:9 reference width is 1920: size 56 at 1280x720 -> em 37.33
    ass = build_ass([cap(style=CaptionStyle(font="Inter", size=56, wordHighlight=False))], 1280, 720)
    style_line = next(l for l in ass.splitlines() if l.startswith("Style: S"))
    assert abs(float(style_line.split(",")[2]) - 56 * 1280 / 1920 * libass_ratio("Inter")) < 0.1


def test_tamil_falls_back_to_tamil_font_and_wraps_by_real_widths():
    from services.fonts import FONTS, text_width_em
    ass = build_ass([cap(text="நான் sales-ல", style=CaptionStyle(font="Bangers", wordHighlight=False))], 1080, 1920)
    assert "\\fnMukta Malar}நான்{\\fnBangers}" in ass
    assert "sales-{\\fnMukta Malar}ல{\\fnBangers}" in ass  # only the Tamil letters switch font
    # A Tamil-capable font needs no override.
    assert "\\fn" not in build_ass([cap(text="நான் content", style=CaptionStyle(font="Mukta Malar", wordHighlight=False))], 1080, 1920)
    # Wrapping uses real advances: Bebas Neue (narrow) fits more per line than Luckiest Guy (wide).
    assert text_width_em("Bebas Neue", "content") < text_width_em("Luckiest Guy", "content")
    long = "Naan content sales-la work panren indha video-la oru tip solren"
    from services.ass_builder import layout_lines
    narrow = layout_lines(cap(text=long, style=CaptionStyle(font="Bebas Neue")), 1080, 1920)
    wide = layout_lines(cap(text=long, style=CaptionStyle(font="Luckiest Guy")), 1080, 1920)
    assert len(narrow) < len(wide)
    assert all((Path(__file__).parent.parent / "fonts" / f).exists() for f, _w, _t in FONTS.values())


def test_highlight_pill_leaves_one_space_each_side():
    """The active-word pill must keep one normal space between its edge and the neighbouring words."""
    from models import Caption, CaptionStyle
    from services import ass_builder as ab
    from services.fonts import text_width_em
    W, H = 1080, 1920
    for font in ("Poppins", "Lilita One", "Righteous", "Oswald"):
        cap = Caption(id="a", text="Naan work pannitten", start=0, end=3, x=0.5, y=0.5, maxWidth=0.9,
                      style=CaptionStyle(font=font, size=80, wordHighlight=True, align="center"))
        lines = ab.layout_lines(cap, W, H)
        geo = ab._geometry(cap, lines, W, H)
        em = geo["em"]
        space = text_width_em(font, " ") * em
        (x0, w0), (x1, w1), (x2, w2) = geo["rows"][0]["words"]
        pill_l, pill_r = x1 - 0.15 * em, x1 + w1 + 0.15 * em
        assert abs((pill_l - (x0 + w0)) - space) < 0.5, font
        assert abs((x2 - pill_r) - space) < 0.5, font
        # and the ASS text really carries the extra width on each space
        text = ab._render_text(lines, cap.style, ab.font_px(cap.style, W, H))[0]
        assert text.count("\\fsp") == 4 and text.count(f"\\fsp{0.15 * em:.1f}") == 2


def test_glow_adds_a_blurred_layer():
    from models import Caption, CaptionStyle
    from services import ass_builder as ab
    cap = Caption(id="a", text="Naan work", start=0, end=2, style=CaptionStyle(font="Righteous", size=80, glow=22, glowColor="#3ee0b5"))
    ev = ab.caption_events(cap, 1080, 1920)
    assert any(e.startswith("Dialogue: 1,") and "\\blur" in e and "\\3c&HB5E03E&" in e for e in ev)


def test_highlight_pill_only_inside_caption_and_ignores_stale_words():
    from models import Caption, CaptionStyle, Word
    from services import ass_builder as ab
    stale = [Word(text=t, start=40 + i, end=41 + i) for i, t in enumerate(["Naan", "work", "pannitten"])]
    cap = Caption(id="a", text="Naan work pannitten", start=10, end=13, words=stale,
                  style=CaptionStyle(font="Poppins", size=80, wordHighlight=True))
    ev = ab.caption_events(cap, 1080, 1920)
    pills = [e for e in ev if e.startswith("Dialogue: 1,")]
    assert pills, "a highlight pill is expected"
    for e in ev:  # every event (text and pill) lies inside the caption
        t0, t1 = e.split(",")[1], e.split(",")[2]
        assert "0:00:10.00" <= t0 and t1 <= "0:00:13.00", e[:60]
    # spread evenly: three different pill positions over the caption, not one stuck word
    assert len({e.split("\\pos(")[1].split(",")[0] for e in pills}) == 3

from models import SpellingStyle, WordListEntry
from services.tanglish_service import apply_word_list, postprocess, transliterate


def test_basic_transliteration():
    s = SpellingStyle()
    assert transliterate("நான் பண்றேன்", s) == "Naan panren"
    assert transliterate("வணக்கம்", s) == "Vanakkam"
    assert transliterate("தமிழ்", s) == "Thamizh"


def test_spelling_style_choices():
    s = SpellingStyle(zh="l", longVowel="single", cha="s")
    assert transliterate("தமிழ்", s) == "Thamil"
    assert transliterate("நான்", s) == "Nan"
    assert transliterate("சொல்லு", s).lower() == "sollu"
    assert transliterate("சொல்லு", SpellingStyle()).lower() == "chollu"


def test_latin_passthrough_and_mixed():
    s = SpellingStyle()
    assert transliterate("Hello friends", s) == "Hello friends"
    assert transliterate("video-ல", s) == "Video-la"


def test_verb_style_and_word_list():
    words = [WordListEntry(hears="csk", write="CSK"), WordListEntry(hears="semma", write="Semma 🔥")]
    out = postprocess("naan csk fan, semma match pannuren", SpellingStyle(verb="panren"), words)
    assert out == "naan CSK fan, Semma 🔥 match panren"
    assert apply_word_list("xcsk csk", words) == "xcsk CSK"

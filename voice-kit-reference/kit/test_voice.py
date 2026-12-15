"""Offline tests (no network, no AI spend). Run: pytest test_voice.py"""
import voice


def test_detect_language():
    assert voice.detect_language("مجھے بخار ہے اور سر میں درد ہے") == "urdu"
    assert voice.detect_language("mujhe bukhar hai aur sar mein dard ho raha hai") == "roman_urdu"
    assert voice.detect_language("I have a fever and a headache") == "english"


def test_hindi_letters_become_roman_urdu():
    assert voice.devanagari_to_roman("मुझे बुखार है") == "mujhe bukhaar hai"
    assert voice.devanagari_to_roman("plain text") == "plain text"


def test_roman_urdu_uses_urdu_voice_first(monkeypatch):
    voice.speak.cache_clear(); voice.to_urdu_script.cache_clear()
    calls = []
    monkeypatch.setattr(voice, "_llm", lambda s, t: "مجھے بخار ہے")
    monkeypatch.setattr(voice, "_neural", lambda text, v=voice.URDU_NEURAL_VOICE, timeout=9: calls.append((text, v)) or b"mp3")
    assert voice.speak("mujhe bukhar hai", "roman_urdu") == b"mp3"
    assert calls == [("مجھے بخار ہے", "ur-PK-UzmaNeural")]


def test_falls_back_when_neural_fails(monkeypatch):
    voice.speak.cache_clear()
    def boom(*a, **k): raise RuntimeError("down")
    monkeypatch.setattr(voice, "_neural", boom)
    monkeypatch.setattr(voice, "_google", lambda text, lang: b"google-" + lang.encode())
    assert voice.speak("سلام", "urdu") == b"google-urdu"


def test_long_text_is_split_under_200_chars():
    parts = voice._pieces("Yeh ek lamba jumla hai. " * 30)
    assert parts and all(len(p) <= 190 for p in parts)

"""Voice in and voice out for English, Roman Urdu and Urdu. Drop-in module (one file).

    from voice import transcribe, speak, detect_language

    text = transcribe(audio_bytes, "voice.webm", ui_lang="en")   # "en" | "ru" (Roman Urdu) | "ur"
    mp3  = speak(answer_text, detect_language(answer_text))      # bytes, audio/mpeg

What it does (all fixes from Infinity Hack '26 included):
- Speech to text: Groq Whisper (free, needs GROQ_API_KEY). With the app in Urdu, Urdu speech comes back in
  Urdu script; otherwise in Roman Urdu; English stays English. Whisper copies the writing style of its hint,
  so the hint (VOICE_HINT) is written in the script we want back. Any Hindi (Devanagari) letters Whisper
  returns are turned into Roman Urdu, so users never see Hindi.
- Text to speech:
  * Urdu  -> Microsoft neural voice ur-PK-UzmaNeural (edge-tts, free, no key), 9 s timeout.
  * Roman Urdu -> first rewritten in Urdu script by an LLM (about $0.0005), then read by Uzma, because an
    English voice reading Roman Urdu sounds badly wrong. Backups: en-IN-NeerjaNeural, then Google.
  * English -> Google translate_tts on the .co.in host (South-Asian accent).
  * Last resort for everything: Google translate_tts, split into ~190-character pieces fetched in parallel
    and joined (MP3 frames join cleanly).

Set DOMAIN_WORDS / VOICE_HINT below for your app (e.g. ShifaCare: doctor, fever, BP, sugar, dawai).
Requirements: groq, edge-tts, requests (and google-genai only if you want Gemini for the Roman->Urdu step).
"""
from __future__ import annotations

import asyncio
import os
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import requests

# ----------------------------------------------------------------- settings (edit per project)
# English words people say inside Urdu in this domain; the Roman->Urdu step writes them in Urdu letters.
DOMAIN_WORDS = "doctor, appointment, fever, BP, sugar, report, tablet, injection, clinic"

# Whisper hint per target script. Write a realistic sentence from YOUR domain in each script.
VOICE_HINT = {
    "roman": "Doctor sahab, mujhe teen din se bukhar hai aur sar mein dard ho raha hai. BP aur sugar check "
             "karwana hai, appointment kab mil sakti hai? Fever, headache, tablet.",
    "urdu": "ڈاکٹر صاحب، مجھے تین دن سے بخار ہے اور سر میں درد ہو رہا ہے۔ بی پی اور شوگر چیک کروانا ہے۔",
}

WHISPER_MODEL = os.getenv("GROQ_WHISPER_MODEL", "whisper-large-v3")
GROQ_TEXT_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
URDU_NEURAL_VOICE = "ur-PK-UzmaNeural"        # male alternative: ur-PK-AsadNeural
ROMAN_BACKUP_VOICE = "en-IN-NeerjaNeural"
MAX_CHARS = 1500
GOOGLE = {"urdu": ("translate.google.com", "ur"),
          "roman_urdu": ("translate.google.co.in", "en"),
          "english": ("translate.google.co.in", "en")}


def secret(name: str, default: str = "") -> str:
    """Environment first, then Streamlit secrets (hosted on Streamlit Cloud)."""
    if os.getenv(name):
        return os.environ[name]
    try:
        import streamlit as st
        return str(st.secrets.get(name, default))
    except Exception:
        return default


# ----------------------------------------------------------------- language detection
URDU_CHARS = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
ROMAN_URDU_MARKERS = {
    "hai", "hain", "ho", "raha", "rahi", "rahe", "nahi", "nahin", "bohat", "bahut", "boht", "kya", "kyun",
    "kaise", "kar", "karna", "karein", "karo", "mein", "main", "se", "ka", "ki", "ke", "ko", "aur", "theek",
    "thik", "kharab", "zyada", "kam", "masla", "bata", "batao", "chahiye", "lagta", "abhi", "phir", "kab",
    "kaun", "kis", "hota", "hoti", "mujhe", "mera", "meri", "dard", "bukhar", "dawai", "sahab", "ji", "acha",
}


def detect_language(text: str) -> str:
    """'urdu' (Urdu script), 'roman_urdu' or 'english'."""
    if not text.strip():
        return "english"
    if len(URDU_CHARS.findall(text)) >= max(3, 0.3 * len(re.sub(r"\s", "", text))):
        return "urdu"
    words = re.findall(r"[a-zA-Z']+", text.lower())
    hits = sum(w in ROMAN_URDU_MARKERS for w in words)
    return "roman_urdu" if words and hits >= 2 and hits / len(words) >= 0.2 else "english"


# ----------------------------------------------------------------- Hindi letters -> Roman Urdu
_DV_VOWELS = {"अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai",
              "ओ": "o", "औ": "au", "ऍ": "e", "ऑ": "o"}
_DV_SIGNS = {"ा": "aa", "ि": "i", "ी": "i", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o",
             "ौ": "au", "ॅ": "e", "ॉ": "o"}
_DV_CONS = {"क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh",
            "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d",
            "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r",
            "ल": "l", "व": "w", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh", "ग़": "gh",
            "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f", "य़": "y"}
_DV_NUKTA = {"क": "q", "ख": "kh", "ग": "gh", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f"}
_DV_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def _roman_word(word: str) -> str:
    out, i, n = [], 0, len(word)
    while i < n:
        ch = word[i]
        if ch in _DV_CONS:
            sound = _DV_CONS[ch]
            i += 1
            if i < n and word[i] == "़":                  # nukta
                sound = _DV_NUKTA.get(ch, sound)
                i += 1
            if i < n and word[i] in _DV_SIGNS:
                out.append(sound + _DV_SIGNS[word[i]])
                i += 1
            elif i < n and word[i] == "्" or i >= n:       # virama, or last letter: no vowel
                out.append(sound)
                i += 1 if i < n else 0
            else:
                out.append(sound + "a")
        elif ch in _DV_VOWELS:
            out.append(_DV_VOWELS[ch])
            i += 1
        elif ch in "ंँ":                               # anusvara / chandrabindu
            out.append("m" if i + 1 < n and word[i + 1] in "पफबभम" else "n")
            i += 1
        elif ch == "ः":
            out.append("h")
            i += 1
        elif ch == "।":
            out.append(".")
            i += 1
        else:
            out.append(ch)
            i += 1
    roman = "".join(out)
    return roman[:-1] if len(roman) > 2 and roman.endswith("aa") else roman


def devanagari_to_roman(text: str) -> str:
    if not re.search(r"[ऀ-ॿ]", text or ""):
        return text
    return re.sub(r"[ऀ-ॿ]+", lambda m: _roman_word(m.group(0)), text).translate(_DV_DIGITS)


# ----------------------------------------------------------------- speech to text
def transcribe(audio_bytes: bytes, filename: str = "voice.webm", ui_lang: str = "en") -> str:
    """Groq Whisper. ui_lang 'ur' -> Urdu script; anything else -> Roman Urdu / English."""
    from groq import Groq

    key = secret("GROQ_API_KEY")
    if not key:
        raise RuntimeError("Voice input needs GROQ_API_KEY")
    args = {"prompt": VOICE_HINT["urdu" if ui_lang == "ur" else "roman"]}
    if ui_lang == "ur":
        args["language"] = "ur"
    resp = Groq(api_key=key).audio.transcriptions.create(
        file=(filename, audio_bytes), model=WHISPER_MODEL, temperature=0.0, **args)
    return devanagari_to_roman(resp.text.strip())


# ----------------------------------------------------------------- text to speech
def _script_prompt() -> str:
    return ("Rewrite this Roman Urdu text (Urdu written in English letters) in Urdu script, word for word, so an "
            "Urdu voice can read it aloud. Do not translate, add or drop anything. Write English words "
            f"({DOMAIN_WORDS}) in Urdu letters as Pakistanis say them, keep numbers as digits, and drop "
            "references in brackets. Return only the Urdu text.")


def _llm(system: str, text: str) -> str:
    """Groq (free) first; Gemini if only GEMINI_API_KEY is set. Replace with your app's own LLM helper."""
    if secret("GROQ_API_KEY"):
        from groq import Groq
        r = Groq(api_key=secret("GROQ_API_KEY")).chat.completions.create(
            model=GROQ_TEXT_MODEL, temperature=0, max_tokens=900,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": text}])
        return r.choices[0].message.content or ""
    if secret("GEMINI_API_KEY"):
        from google import genai
        from google.genai import types
        r = genai.Client(api_key=secret("GEMINI_API_KEY")).models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"), contents=text,
            config=types.GenerateContentConfig(system_instruction=system, temperature=0, max_output_tokens=900))
        return r.text or ""
    raise RuntimeError("no LLM key")


@lru_cache(maxsize=64)
def to_urdu_script(text: str) -> str:
    out = _llm(_script_prompt(), text).strip()
    if not URDU_CHARS.search(out):
        raise RuntimeError("no Urdu script came back")
    return out


def _neural(text: str, voice: str = URDU_NEURAL_VOICE, timeout: float = 9) -> bytes:
    import edge_tts

    async def run() -> bytes:
        out = b""
        async for chunk in edge_tts.Communicate(text, voice).stream():
            if chunk.get("type") == "audio":
                out += chunk["data"]
        return out

    audio = asyncio.run(asyncio.wait_for(run(), timeout))   # call from a worker thread (own event loop)
    if not audio:
        raise RuntimeError("no audio from the neural voice")
    return audio


def _pieces(text: str, size: int = 190) -> list[str]:
    out, cur = [], ""
    for part in re.split(r"(?<=[.!?۔؟\n])\s+", text.strip()):
        while len(part) > size:
            cut = part.rfind(" ", 0, size) if " " in part[:size] else size
            out.append(part[:cut].strip())
            part = part[cut:].strip()
        if len(cur) + len(part) + 1 > size and cur:
            out.append(cur.strip())
            cur = ""
        cur += " " + part
    if cur.strip():
        out.append(cur.strip())
    return [p for p in out if p]


def _google(text: str, language: str) -> bytes:
    host, tl = GOOGLE.get(language, GOOGLE["english"])

    def one(p: str) -> bytes:
        r = requests.get(f"https://{host}/translate_tts", timeout=15, headers={"User-Agent": "Mozilla/5.0"},
                         params={"ie": "UTF-8", "q": p, "tl": tl, "client": "tw-ob"})
        if r.status_code != 200 or not r.headers.get("content-type", "").startswith("audio"):
            raise RuntimeError(f"speech service answered {r.status_code}")
        return r.content

    with ThreadPoolExecutor(max_workers=4) as pool:
        audio = b"".join(pool.map(one, _pieces(text)))
    if not audio:
        raise RuntimeError("nothing to read")
    return audio


@lru_cache(maxsize=64)
def speak(text: str, language: str = "english") -> bytes:
    """MP3 bytes. language: 'urdu' | 'roman_urdu' | 'english'. Raises RuntimeError if every voice fails."""
    text = text[:MAX_CHARS]
    if language == "urdu":
        try:
            return _neural(text)
        except Exception:
            pass
    if language == "roman_urdu":
        for attempt in (lambda: _neural(to_urdu_script(text)), lambda: _neural(text, ROMAN_BACKUP_VOICE)):
            try:
                return attempt()
            except Exception:
                pass
    return _google(text, language)

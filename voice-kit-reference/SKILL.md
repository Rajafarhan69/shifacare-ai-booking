---
name: urdu-voice
description: Add the proven voice feature to any app (e.g. ShifaCare): users tap a mic and speak English, Roman Urdu or Urdu, and press Listen to hear answers in a natural Pakistani Urdu voice (Microsoft ur-PK-UzmaNeural), with Roman Urdu converted to Urdu script first and English in a South-Asian accent. Use when the user asks for voice input/output, speech, "talk to the app", "listen button", Urdu voice or text-to-speech, or names this skill. Includes drop-in Python, JS, CSS, routes and tests from Infinity Hack '26.
---

# Urdu voice (talk in, listen back)

This is the voice feature from the Infinity Hack '26 app, packed so it drops into any project. It was
tested live: Urdu and Roman Urdu audio in 2–3 seconds, and the user approved all three voices.

## Files in `kit/` (copy them into the project)

| File | What it is |
|---|---|
| `voice.py` | `transcribe()` (Groq Whisper), `speak()` (voices + fallbacks), `detect_language()`, Hindi-letter fix |
| `voice_routes.py` | `/api/transcribe` and `/api/speak` for Starlette/FastAPI, plus plain-Streamlit lines |
| `voice.js` | `attachMic()` (tap to record, tap to stop) and `listenButton()` / `say()` with labels in en / Roman Urdu / Urdu |
| `voice.css` | mic button (turns red and pulses while recording), Listen pill, toast, in the Tropical Aqua look |
| `test_voice.py` | offline tests (no network, no AI cost) |

Requirements: `groq`, `edge-tts==7.4.2`, `requests` (plus `google-genai` only if Gemini is used). Secret:
`GROQ_API_KEY` (free; the user pastes it into `.env` / Streamlit Secrets himself).

## Steps

1. Copy `kit/voice.py` and `kit/test_voice.py` into the project root (or `src/`), and the JS/CSS next to the web files.
2. **Adapt to the domain** at the top of `voice.py`:
   - `VOICE_HINT`: one realistic sentence in Roman Urdu and one in Urdu script from this domain. Whisper copies
     the hint's writing style, so this decides whether speech comes back in Roman Urdu or Urdu script. The kit
     already has a health example (bukhar, BP, sugar, appointment) ready for ShifaCare.
   - `DOMAIN_WORDS`: English words people mix into Urdu here (doctor, report, tablet…).
   - Add common domain words to `ROMAN_URDU_MARKERS` (dard, bukhar, dawai are there).
3. Add the routes (`ROUTES` in `voice_routes.py`, or the FastAPI/Streamlit lines at its end).
4. In the UI: a round mic button inside the chat box (`class="mic-btn"`) with `attachMic(...)`, and under each
   answer a `listenButton(answerText, answerLanguage, {lang})`. Pass the language the ANSWER is in
   (`detect_language` on the server, or the language your LLM replied in), not just the UI language.
5. If the app already has an LLM helper with a spend cap, make `voice._llm` call it (the Roman→Urdu step).
6. Run `pytest test_voice.py`, then try all three for real once: an Urdu, a Roman Urdu and an English answer.
   Test from Python `requests`, not Windows curl (curl mangles Urdu text).

## How the voices are chosen (don't change without reason; each was a fix)

| Answer language | First choice | Then | Last resort |
|---|---|---|---|
| Urdu | edge-tts `ur-PK-UzmaNeural` (9 s timeout) | — | Google translate_tts `ur` |
| Roman Urdu | LLM rewrites it in Urdu script → Uzma | `en-IN-NeerjaNeural` | Google `.co.in` English |
| English | Google translate_tts on `translate.google.co.in` (South-Asian accent) | — | — |

- Google's Urdu voice sounded robotic → Uzma neural voice. A male voice is `ur-PK-AsadNeural`.
- An English voice reading Roman Urdu sounded worst → convert to Urdu script first (about $0.0005, cached).
  The conversion is checked: if no Urdu letters come back it falls through to the backup voice.
- Google TTS takes ~200 characters per request → text is split at sentence ends, pieces fetched in
  parallel and the MP3 bytes joined. Answers are capped at 1500 characters.
- edge-tts uses `asyncio.run`, so `speak` must run in a worker thread (`run_in_threadpool`), never on the
  server's own event loop.
- Whisper sometimes returns Hindi (Devanagari) letters → converted to Roman Urdu offline; users never see Hindi.
- With the UI in Urdu, Whisper gets `language="ur"` and an Urdu-script hint, so it writes Urdu script.
- Citations like "(manual p.20)" are removed before reading aloud.
- Browsers record different formats (Chrome webm, Safari mp4, Firefox ogg): the file name tells Whisper.
- Mic needs HTTPS (or localhost). If permission is refused, show the "please type instead" message.
- Greetings ("hi", "salam", "kya haal hai") should get a short friendly reply with a Listen button, not a
  full procedure (see the hackathon skill's lessons).

## Design

Follow the `hackathon` skill's design (Tropical Aqua, Manrope, Noto Nastaliq Urdu for Urdu with `dir="rtl"`).
The mic sits inside the rounded ask bar on the right; Listen is a small pill with 🔊 under the answer, turning
into ⏳ while loading and ⏹ Stop while playing. Only one answer plays at a time.

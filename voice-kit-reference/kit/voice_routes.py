"""Server routes for voice. Pick the block for your framework.

POST /api/transcribe?name=voice.webm&lang=en   body = raw audio      -> {"text": "..."}
POST /api/speak   {"text": "...", "language": "urdu|roman_urdu|english"}  -> audio/mpeg
"""
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

import voice


async def transcribe(request: Request):
    audio = await request.body()
    if not audio:
        return JSONResponse({"error": "No audio"}, 400)
    name = request.query_params.get("name", "voice.webm")
    lang = request.query_params.get("lang", "en")
    try:   # blocking network call: keep it off the event loop
        text = await run_in_threadpool(voice.transcribe, audio, name, lang)
    except Exception as e:
        return JSONResponse({"error": f"Voice not understood: {e}"}, 502)
    return JSONResponse({"text": text})


async def speak(request: Request):
    b = await request.json()
    text = str(b.get("text") or "").strip()
    if not text:
        return JSONResponse({"error": "Nothing to read"}, 400)
    language = str(b.get("language") or voice.detect_language(text))
    try:   # edge-tts uses asyncio.run, so it MUST run in a worker thread, not on the server's loop
        audio = await run_in_threadpool(voice.speak, text, language)
    except Exception as e:
        return JSONResponse({"error": f"Could not make the audio: {e}"}, 502)
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


ROUTES = [Route("/api/transcribe", transcribe, methods=["POST"]),
          Route("/api/speak", speak, methods=["POST"])]

# FastAPI version:
#   @app.post("/api/transcribe")
#   async def t(request: Request): return await transcribe(request)
#   @app.post("/api/speak")
#   async def s(request: Request): return await speak(request)
#
# Plain Streamlit (no custom routes):
#   audio = st.audio_input("Bol kar poochein")            # mic widget
#   if audio: q = voice.transcribe(audio.getvalue(), "voice.wav", ui_lang)
#   if st.button("🔊 Sunein"): st.audio(voice.speak(answer, voice.detect_language(answer)), format="audio/mpeg", autoplay=True)

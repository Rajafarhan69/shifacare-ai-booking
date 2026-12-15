// POST raw audio (body) ?name=voice.webm&lang=en|ru|ur  ->  {text}
// Logged-in users only, so strangers can't spend our Groq quota.
import { currentUser } from "@/lib/auth/guard";
import { MAX_AUDIO_BYTES, transcribe, type UiLang } from "@/lib/voice";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  if (!(await currentUser())) return Response.json({ error: "Please log in." }, { status: 401 });
  if (Number(req.headers.get("content-length") || 0) > MAX_AUDIO_BYTES)
    return Response.json({ error: "That recording is too long. Please keep it under a minute." }, { status: 413 });

  const audio = new Uint8Array(await req.arrayBuffer());
  if (!audio.length) return Response.json({ error: "No audio received." }, { status: 400 });
  if (audio.length > MAX_AUDIO_BYTES)
    return Response.json({ error: "That recording is too long. Please keep it under a minute." }, { status: 413 });

  const url = new URL(req.url);
  // Only a plain file name with a known audio extension goes to Whisper.
  const rawName = url.searchParams.get("name") || "voice.webm";
  const name = /^[\w.-]{1,40}\.(webm|mp4|m4a|ogg|oga|wav|mp3|mpeg|flac)$/i.test(rawName) ? rawName : "voice.webm";
  const lang = (["en", "ru", "ur"].includes(url.searchParams.get("lang") || "") ? url.searchParams.get("lang") : "en") as UiLang;

  try {
    return Response.json({ text: await transcribe(audio, name, lang) });
  } catch (e) {
    console.error("transcribe failed", e);
    return Response.json({ error: "Sorry, I couldn't understand the recording. Please try again or type instead." }, { status: 502 });
  }
}

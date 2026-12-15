// POST {text, language?: "urdu"|"roman_urdu"|"english"}  ->  audio/mpeg
// Logged-in users only. Node runtime because the neural voice uses a WebSocket client.
import { currentUser } from "@/lib/auth/guard";
import { detectLanguage, speak, type VoiceLanguage } from "@/lib/voice";

export const runtime = "nodejs";
export const maxDuration = 30;

const LANGUAGES: VoiceLanguage[] = ["urdu", "roman_urdu", "english"];

export async function POST(req: Request) {
  if (!(await currentUser())) return Response.json({ error: "Please log in." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const text = String(body?.text ?? "").trim();
  if (!text) return Response.json({ error: "Nothing to read." }, { status: 400 });
  const language = LANGUAGES.includes(body?.language) ? (body.language as VoiceLanguage) : detectLanguage(text);

  try {
    const audio = await speak(text, language);
    return new Response(audio as BodyInit, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("speak failed", e);
    return Response.json({ error: "Sorry, I couldn't make the audio right now." }, { status: 502 });
  }
}

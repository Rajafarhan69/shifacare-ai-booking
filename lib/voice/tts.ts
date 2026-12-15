// Text to speech, same voice choices as the proven Python kit (each one was a fix during testing):
//   Urdu       -> Microsoft neural voice ur-PK-UzmaNeural (free, no key), 9 s timeout
//   Roman Urdu -> rewritten in Urdu script first (an English voice reading Roman Urdu sounds badly wrong),
//                 then Uzma; backup en-IN-NeerjaNeural
//   English    -> Google translate_tts on translate.google.co.in (South-Asian accent)
//   Last resort for all: Google translate_tts in ~190-character pieces, fetched in parallel and joined.
import * as ai from "@/lib/ai";
import { URDU_CHARS, type VoiceLanguage } from "./language";

export const URDU_NEURAL_VOICE = "ur-PK-UzmaNeural"; // male alternative: ur-PK-AsadNeural
export const ROMAN_BACKUP_VOICE = "en-IN-NeerjaNeural";
export const MAX_CHARS = 1500;
const NEURAL_TIMEOUT_MS = 9_000;
const GOOGLE: Record<VoiceLanguage, [host: string, tl: string]> = {
  urdu: ["translate.google.com", "ur"],
  roman_urdu: ["translate.google.co.in", "en"],
  english: ["translate.google.co.in", "en"],
};

export interface TtsDeps {
  neural(text: string, voice: string): Promise<Uint8Array>;
  google(text: string, language: VoiceLanguage): Promise<Uint8Array>;
  toUrduScript(text: string): Promise<string>;
}

// ---------- Microsoft Edge neural voices (msedge-tts) ----------

async function neural(text: string, voice: string): Promise<Uint8Array> {
  // Loaded at run time: if the package is missing this throws and we fall back to Google,
  // instead of breaking the whole route at build time.
  // @ts-ignore -- msedge-tts may not be installed yet (agent A adds it to package.json)
  const mod = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "msedge-tts");
  const tts = new mod.MsEdgeTTS();
  const timer = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("neural voice timed out")), NEURAL_TIMEOUT_MS));
  try {
    const audio = await Promise.race([timer, (async () => {
      await tts.setMetadata(voice, mod.OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(text));
      const chunks: Uint8Array[] = [];
      for await (const chunk of audioStream) chunks.push(chunk as Uint8Array);
      return join(chunks);
    })()]);
    if (!audio.length) throw new Error("no audio from the neural voice");
    return audio;
  } finally {
    tts.close();
  }
}

// The text goes inside SSML, so <, > and & must be escaped.
const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------- Google translate_tts ----------

/** Splits at sentence ends into pieces of at most `size` characters (Google takes ~200 per request). */
export function pieces(text: string, size = 190): string[] {
  const out: string[] = [];
  let cur = "";
  for (let part of text.trim().split(/(?<=[.!?۔؟\n])\s+/)) {
    while (part.length > size) {
      const space = part.lastIndexOf(" ", size);
      const cut = space > 0 ? space : size;
      out.push(part.slice(0, cut).trim());
      part = part.slice(cut).trim();
    }
    if (cur && cur.length + part.length + 1 > size) {
      out.push(cur.trim());
      cur = "";
    }
    cur += " " + part;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

async function google(text: string, language: VoiceLanguage): Promise<Uint8Array> {
  const [host, tl] = GOOGLE[language] ?? GOOGLE.english;
  const one = async (q: string) => {
    const url = `https://${host}/translate_tts?${new URLSearchParams({ ie: "UTF-8", q, tl, client: "tw-ob" })}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("audio")) throw new Error(`speech service answered ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  // MP3 frames join cleanly, so the pieces can simply be put end to end.
  const audio = join(await Promise.all(pieces(text).map(one)));
  if (!audio.length) throw new Error("nothing to read");
  return audio;
}

// ---------- Roman Urdu -> Urdu script (Musab's GPT adds toUrduScript to lib/ai) ----------

async function urduScript(text: string): Promise<string> {
  const fn = (ai as unknown as { toUrduScript?: (t: string) => Promise<string> }).toUrduScript;
  if (typeof fn !== "function") throw new Error("toUrduScript is not available yet");
  return fn(text);
}

const defaults: TtsDeps = { neural, google, toUrduScript: urduScript };

function join(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** MP3 bytes for the text. Throws only if every voice fails. */
export async function speak(text: string, language: VoiceLanguage = "english", deps: Partial<TtsDeps> = {}): Promise<Uint8Array> {
  const d = { ...defaults, ...deps };
  // Citations like "(manual p.20)" and extra spaces are not read aloud.
  const clean = text.replace(/\((?:[^()]*\bp\.\s*\d+[^()]*)\)/g, "").replace(/[ \t]+/g, " ").trim().slice(0, MAX_CHARS);
  if (!clean) throw new Error("Nothing to read");

  const attempts: (() => Promise<Uint8Array>)[] = [];
  if (language === "urdu") attempts.push(() => d.neural(clean, URDU_NEURAL_VOICE));
  if (language === "roman_urdu") {
    attempts.push(async () => {
      const urdu = await d.toUrduScript(clean);
      // Checked: if no Urdu letters came back, use the backup voice instead.
      if (!urdu.match(URDU_CHARS)) throw new Error("no Urdu script came back");
      return d.neural(urdu, URDU_NEURAL_VOICE);
    });
    attempts.push(() => d.neural(clean, ROMAN_BACKUP_VOICE));
  }
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch {
      // try the next voice
    }
  }
  return d.google(clean, language);
}

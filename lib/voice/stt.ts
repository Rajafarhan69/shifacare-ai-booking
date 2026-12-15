// Speech to text: Groq Whisper through the OpenAI-compatible API (same `openai` package as lib/ai).
import OpenAI, { toFile } from "openai";
import { devanagariToRoman } from "./language";

// Whisper copies the writing style of its hint, so the hint is written in the script we want back.
export const VOICE_HINT = {
  roman: "Doctor sahab, mujhe teen din se bukhar hai. Friday ko 11 baje Dr. Nadia ki appointment chahiye, "
    + "parson busy hoon, appointment shift kar dein. Dentist, Dr. Kashif, Dr. Amna, bachay ka doctor.",
  urdu: "ڈاکٹر صاحب، مجھے تین دن سے بخار ہے۔ جمعہ کو گیارہ بجے ڈاکٹر نادیہ کی اپائنٹمنٹ چاہیے۔",
};

export const WHISPER_MODEL = "whisper-large-v3";
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

/** "en" English, "ru" Roman Urdu, "ur" Urdu script (the UI language). */
export type UiLang = "en" | "ru" | "ur";

export interface WhisperClient {
  transcribe(args: { file: File; model: string; temperature: number; prompt: string; language?: string }): Promise<{ text: string }>;
}

function groqWhisper(): WhisperClient {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Voice input needs GROQ_API_KEY");
  const client = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1", timeout: 20_000, maxRetries: 0 });
  return { transcribe: (args) => client.audio.transcriptions.create(args) };
}

/**
 * Audio -> text. Browsers record different formats (Chrome webm, Safari mp4, Firefox ogg); the file
 * name tells Whisper which one. Any Hindi letters in the answer become Roman Urdu.
 */
export async function transcribe(
  audio: ArrayBuffer | Uint8Array, filename = "voice.webm", uiLang: UiLang = "en", client: WhisperClient = groqWhisper(),
): Promise<string> {
  const urdu = uiLang === "ur";
  const file = await toFile(audio instanceof Uint8Array ? audio : new Uint8Array(audio), filename);
  const res = await client.transcribe({
    file, model: WHISPER_MODEL, temperature: 0,
    prompt: urdu ? VOICE_HINT.urdu : VOICE_HINT.roman,
    ...(urdu && { language: "ur" }),
  });
  return devanagariToRoman(String(res.text ?? "").trim());
}

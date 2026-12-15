// Voice tests with fakes only: no network, no AI spend.
import { describe, expect, it, vi } from "vitest";
import {
  detectLanguage, devanagariToRoman, pieces, speak, transcribe, VOICE_HINT, type TtsDeps, type WhisperClient,
} from "@/lib/voice";

const mp3 = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const boom = async (): Promise<never> => { throw new Error("down"); };

describe("language detection", () => {
  it("tells Urdu script, Roman Urdu and English apart", () => {
    expect(detectLanguage("مجھے بخار ہے اور سر میں درد ہے")).toBe("urdu");
    expect(detectLanguage("mujhe bukhar hai aur sar mein dard ho raha hai")).toBe("roman_urdu");
    expect(detectLanguage("Friday ko Dr. Nadia ki appointment chahiye")).toBe("roman_urdu");
    expect(detectLanguage("I have a fever and a headache")).toBe("english");
    expect(detectLanguage("  ")).toBe("english");
  });
});

describe("Hindi letters become Roman Urdu", () => {
  it("matches the Python kit", () => {
    expect(devanagariToRoman("मुझे बुखार है")).toBe("mujhe bukhaar hai");
    expect(devanagariToRoman("plain text")).toBe("plain text");
    expect(devanagariToRoman("११ बजे")).toBe("11 baje");
  });
});

describe("speech to text", () => {
  const fake = (answer: string) => {
    const calls: Parameters<WhisperClient["transcribe"]>[0][] = [];
    const client: WhisperClient = { transcribe: async (args) => (calls.push(args), { text: answer }) };
    return { client, calls };
  };

  it("uses whisper-large-v3, temperature 0 and the Roman hint by default", async () => {
    const { client, calls } = fake("  Friday ko appointment chahiye ");
    expect(await transcribe(new Uint8Array([1, 2, 3]), "voice.webm", "ru", client)).toBe("Friday ko appointment chahiye");
    expect(calls[0]).toMatchObject({ model: "whisper-large-v3", temperature: 0, prompt: VOICE_HINT.roman });
    expect(calls[0].language).toBeUndefined();
    expect(calls[0].file.name).toBe("voice.webm");
  });

  it("asks for Urdu script when the UI is in Urdu", async () => {
    const { client, calls } = fake("مجھے بخار ہے");
    await transcribe(new Uint8Array([1]), "voice.mp4", "ur", client);
    expect(calls[0]).toMatchObject({ language: "ur", prompt: VOICE_HINT.urdu });
  });

  it("never shows Hindi letters", async () => {
    const { client } = fake("मुझे बुखार है");
    expect(await transcribe(new Uint8Array([1]), "voice.webm", "en", client)).toBe("mujhe bukhaar hai");
  });
});

describe("text to speech", () => {
  it("reads Urdu with the Uzma neural voice", async () => {
    const neural = vi.fn(async (t: string, v: string) => mp3(`${v}:${t}`));
    expect(text(await speak("سلام", "urdu", { neural, google: boom }))).toBe("ur-PK-UzmaNeural:سلام");
  });

  it("converts Roman Urdu to Urdu script before Uzma reads it", async () => {
    const neural = vi.fn(async (t: string, v: string) => mp3(`${v}:${t}`));
    const out = await speak("mujhe bukhar hai", "roman_urdu", { neural, google: boom, toUrduScript: async () => "مجھے بخار ہے" });
    expect(text(out)).toBe("ur-PK-UzmaNeural:مجھے بخار ہے");
    expect(neural).toHaveBeenCalledTimes(1);
  });

  it("uses the Indian English voice for Roman Urdu if the Urdu conversion fails or returns no Urdu", async () => {
    for (const toUrduScript of [boom, async () => "still roman"]) {
      const neural = vi.fn(async (t: string, v: string) => mp3(`${v}:${t}`));
      const out = await speak("mujhe bukhar hai", "roman_urdu", { neural, google: boom, toUrduScript });
      expect(text(out)).toBe("en-IN-NeerjaNeural:mujhe bukhar hai");
    }
  });

  it("reads English with Google (South-Asian accent) and never the neural voice", async () => {
    const neural = vi.fn(boom);
    const google = vi.fn(async (t: string, l: string) => mp3(`google-${l}`));
    expect(text(await speak("Your appointment is booked.", "english", { neural, google }))).toBe("google-english");
    expect(neural).not.toHaveBeenCalled();
  });

  it("falls back to Google when every neural voice fails", async () => {
    const google = async (_t: string, l: string) => mp3(`google-${l}`);
    expect(text(await speak("سلام", "urdu", { neural: boom, google }))).toBe("google-urdu");
    expect(text(await speak("kal aana", "roman_urdu", { neural: boom, google, toUrduScript: boom }))).toBe("google-roman_urdu");
  });

  it("caps the text at 1500 characters and rejects empty text", async () => {
    const google = vi.fn<TtsDeps["google"]>(async (t) => mp3(String(t.length)));
    expect(text(await speak("a".repeat(5000), "english", { google }))).toBe("1500");
    await expect(speak("   ", "english", { google })).rejects.toThrow();
  });

  it("splits long text into pieces of at most 190 characters", () => {
    const parts = pieces("Yeh ek lamba jumla hai. ".repeat(30));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 190)).toBe(true);
    expect(pieces("x".repeat(400)).every((p) => p.length <= 190)).toBe(true);
  });
});

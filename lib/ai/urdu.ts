import { getLlmChain } from "./llm";

// Match the voice kit's script ranges and word-density thresholds.
const urduChars = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/g;
const romanUrduMarkers = new Set([
  "hai", "hain", "ho", "raha", "rahi", "rahe", "nahi", "nahin", "bohat", "bahut", "boht", "kya", "kyun",
  "kaise", "kar", "karna", "karein", "karo", "mein", "main", "se", "ka", "ki", "ke", "ko", "aur", "theek",
  "thik", "kharab", "zyada", "kam", "masla", "bata", "batao", "chahiye", "lagta", "abhi", "phir", "kab",
  "kaun", "kis", "hota", "hoti", "mujhe", "mera", "meri", "dard", "bukhar", "dawai", "sahab", "ji", "acha",
]);

export function detectLanguage(text: string): "urdu" | "roman_urdu" | "english" {
  const length = Array.from(text.replace(/\s/g, "")).length;
  if (!length) return "english";
  if ((text.match(urduChars)?.length ?? 0) >= Math.max(3, 0.3 * length)) return "urdu";
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  const hits = words.filter((word) => romanUrduMarkers.has(word)).length;
  return hits >= 2 && hits / words.length >= 0.2 ? "roman_urdu" : "english";
}

const scriptPrompt = `Rewrite the supplied Roman Urdu in Urdu script word for word for a Pakistani voice.
Preserve the wording and numbers as digits. Spell English words phonetically in Urdu letters.
Do not translate, answer, add or omit anything. Return only JSON {"text":"..."}.`;
const cache = new Map<string, string>();

export async function toUrduScript(text: string): Promise<string> {
  const cached = cache.get(text);
  if (cached) {
    // Refresh insertion order so frequently spoken lines stay cached.
    cache.delete(text);
    cache.set(text, cached);
    return cached;
  }
  for (const client of getLlmChain()) {
    try {
      const result = await client.json(scriptPrompt, text);
      const value = result && typeof result === "object" && "text" in result ? result.text : result;
      if (typeof value !== "string") continue;
      const script = value.trim();
      // Digits and punctuation alone also match the script ranges.
      if (!script.match(urduChars)?.some((char) => /\p{L}/u.test(char))) continue;
      cache.set(text, script);
      if (cache.size > 64) cache.delete(cache.keys().next().value!);
      return script;
    } catch {
      // A failed provider should not prevent the next one from trying.
    }
  }
  throw new Error("No Urdu letters returned by the voice providers");
}

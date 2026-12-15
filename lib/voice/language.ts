// Language detection and the Hindi-letter fix, ported from the proven Python voice kit (voice.py).

export type VoiceLanguage = "urdu" | "roman_urdu" | "english";

export const URDU_CHARS = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;

const ROMAN_URDU_MARKERS = new Set([
  "hai", "hain", "ho", "raha", "rahi", "rahe", "nahi", "nahin", "bohat", "bahut", "boht", "kya", "kyun",
  "kaise", "kar", "karna", "karein", "karo", "mein", "main", "se", "ka", "ki", "ke", "ko", "aur", "theek",
  "thik", "kharab", "zyada", "kam", "masla", "bata", "batao", "chahiye", "lagta", "abhi", "phir", "kab",
  "kaun", "kis", "hota", "hoti", "mujhe", "mera", "meri", "dard", "bukhar", "dawai", "sahab", "ji", "acha",
  // clinic words
  "appointment", "doctor", "baje", "kal", "parson", "haan", "doon", "dein", "khaali", "slot",
]);

/** "urdu" (Urdu script), "roman_urdu" or "english". */
export function detectLanguage(text: string): VoiceLanguage {
  if (!text.trim()) return "english";
  const urdu = text.match(URDU_CHARS)?.length ?? 0;
  if (urdu >= Math.max(3, 0.3 * text.replace(/\s/g, "").length)) return "urdu";
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  const hits = words.filter((w) => ROMAN_URDU_MARKERS.has(w)).length;
  return words.length && hits >= 2 && hits / words.length >= 0.2 ? "roman_urdu" : "english";
}

// ---------- Whisper sometimes answers in Hindi (Devanagari) letters: turn them into Roman Urdu ----------

const VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai",
  "ओ": "o", "औ": "au", "ऍ": "e", "ऑ": "o",
};
const SIGNS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "i", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o",
  "ौ": "au", "ॅ": "e", "ॉ": "o",
};
const CONSONANTS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh",
  "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d",
  "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r",
  "ल": "l", "व": "w", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh", "ग़": "gh",
  "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f", "य़": "y",
};
const NUKTA: Record<string, string> = { "क": "q", "ख": "kh", "ग": "gh", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f" };
const NUKTA_SIGN = "़";
const VIRAMA = "्";

function romanWord(word: string): string {
  const chars = [...word];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (CONSONANTS[ch] !== undefined) {
      let sound = CONSONANTS[ch];
      i++;
      if (chars[i] === NUKTA_SIGN) {
        sound = NUKTA[ch] ?? sound;
        i++;
      }
      if (i < chars.length && SIGNS[chars[i]] !== undefined) {
        out.push(sound + SIGNS[chars[i]]);
        i++;
      } else if (i >= chars.length || chars[i] === VIRAMA) {
        out.push(sound); // virama or last letter: no vowel after it
        if (i < chars.length) i++;
      } else {
        out.push(sound + "a");
      }
    } else if (VOWELS[ch] !== undefined) {
      out.push(VOWELS[ch]);
      i++;
    } else if (ch === "ं" || ch === "ँ") {
      out.push("पफबभम".includes(chars[i + 1] ?? "") ? "m" : "n");
      i++;
    } else if (ch === "ः") {
      out.push("h");
      i++;
    } else if (ch === "।") {
      out.push(".");
      i++;
    } else {
      out.push(ch);
      i++;
    }
  }
  const roman = out.join("");
  return roman.length > 2 && roman.endsWith("aa") ? roman.slice(0, -1) : roman;
}

/** "मुझे बुखार है" -> "mujhe bukhaar hai". Text without Hindi letters is returned unchanged. */
export function devanagariToRoman(text: string): string {
  if (!/[ऀ-ॿ]/.test(text ?? "")) return text;
  return text
    .replace(/[ऀ-ॿ]+/g, (w) => (/^[०-९]+$/.test(w) ? w : romanWord(w)))
    .replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
}

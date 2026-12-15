const weekdays = [
  "sunday|itwar|ittewar", "monday|peer|pir", "tuesday|mangal",
  "wednesday|budh|budhwar", "thursday|jumerat|jumeraat",
  "friday|jumma|juma", "saturday|hafta|sanichar",
];

const months = [
  "jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "jun(?:e)?",
  "jul(?:y)?", "aug(?:ust)?", "sep(?:t(?:ember)?)?", "oct(?:ober)?",
  "nov(?:ember)?", "dec(?:ember)?",
];

const calendarDate = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}(?:/\d{4})?|\d{1,2}\s+(?:${months.join("|")})(?:\s+\d{4})?`;
const datePhrase = String.raw`${calendarDate}|day after tomorrow|parson|parso|today|aaj|tomorrow|kal|(?:(?:next|agl[aeiy])\s+)?(?:${weekdays.join("|")})`;

function isoDate(year: number, month: number, day: number): string | null {
  const iso = [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  const date = new Date(iso + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export function resolveDate(phrase: string, today: string): string | null {
  const text = phrase.toLowerCase().trim().replace(/\s+/g, " ");
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const year = Number(today.slice(0, 4));
  const numeric = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(text);
  if (numeric) return isoDate(Number(numeric[3] ?? year), Number(numeric[2]), Number(numeric[1]));
  const named = /^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/.exec(text);
  if (named) {
    const month = months.findIndex((pattern) => new RegExp(`^(?:${pattern})$`).test(named[2]));
    return isoDate(Number(named[3] ?? year), month + 1, Number(named[1]));
  }

  // Use UTC arithmetic to keep clinic dates independent of the host timezone.
  const date = new Date(today + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return null;
  let offset = 0;
  if (/^(tomorrow|kal)$/.test(text)) offset = 1;
  else if (/^(day after tomorrow|parson|parso)$/.test(text)) offset = 2;
  else if (!/^(today|aaj)$/.test(text)) {
    const weekday = weekdays.findIndex((pattern) => new RegExp(`^(?:${pattern})$`).test(text.split(" ").at(-1) ?? ""));
    if (weekday < 0) return null;
    offset = /^(next|agl[aeiy]) /.test(text)
      ? 7 - (date.getUTCDay() + 6) % 7 + (weekday + 6) % 7
      : (weekday - date.getUTCDay() + 7) % 7;
  }
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

const hours = ["aik|ek", "do", "teen|tin", "char|chaar", "panch|paanch", "che|chay|chhe",
  "sat|saat", "ath|aath", "nau|no", "das", "gyarah|giyarah|gyaarah", "barah|baarah"];
const urduHour = hours.join("|");
const urduFraction = String.raw`saarhe|saarhay|sarhe|sarhay|saadhe|sadhe|sawa|paune|paunay`;
const meridiem = String.raw`[ap]\.?m\.?`;

export function resolveTime(phrase: string): string | null {
  const text = phrase.toLowerCase().trim().replace(/\s+/g, " ");
  const numeric = new RegExp(String.raw`^(\d{1,2})(?::(\d{2}))?\s*(${meridiem})?\s*(?:baj[ey])?$`).exec(text);
  const words = new RegExp(String.raw`^(?:(${urduFraction}) )?(${urduHour})(?: baj[ey])?$`).exec(text);
  if (!numeric && !words) return null;

  let hour = numeric ? Number(numeric[1]) : hours.findIndex((pattern) => new RegExp(`^(?:${pattern})$`).test(words?.[2] ?? "")) + 1;
  let minute = Number(numeric?.[2] ?? 0);
  if (numeric?.[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (numeric[3].startsWith("p") ? 12 : 0);
  } else if (!numeric?.[2] && hour >= 1 && hour <= 7) {
    hour += 12;
  }
  if (words?.[1]) {
    if (words[1].startsWith("paun")) {
      hour -= 1;
      minute = 45;
    } else {
      minute = words[1] === "sawa" ? 15 : 30;
    }
  }
  if (hour < 0 || hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function findDate(text: string, today: string): string | null {
  // A replacement date tends to come after the old one in a reschedule request.
  const phrases = text.match(new RegExp(String.raw`\b(?:${datePhrase})\b`, "gi"));
  return phrases?.length ? resolveDate(phrases[phrases.length - 1], today) : null;
}

export function findTime(text: string): string | null {
  const standalone = text.trim().replace(/\s+(?:is fine|works(?: for me)?|theek hai)[.!]?$/i, "");
  const wholeTime = /^no$/i.test(standalone) ? null : resolveTime(standalone);
  if (wholeTime) return wholeTime;
  const withoutDates = text.replace(new RegExp(String.raw`\b(?:${calendarDate})\b`, "gi"), " ");
  const candidates = new RegExp(String.raw`\b(?:\d{1,2}(?::\d{2}(?:\s*${meridiem})?|\s*(?:${meridiem}|baj[ey]))|(?:${urduFraction})\s+(?:${urduHour})|(?:${urduHour})\s+baj[ey]|at\s+\d{1,2}(?:\s*${meridiem})?(?![:\w]))\b`, "gi");
  const phrases = withoutDates.match(candidates);
  return phrases?.length ? resolveTime(phrases[phrases.length - 1].replace(/^at\s+/i, "")) : null;
}

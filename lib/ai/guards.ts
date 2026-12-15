export function isEmergency(text: string): boolean {
  return [
    /\b(chest (?:pain|pressure|tightness)|pain in (?:my |the )?chest|heart attack|cardiac arrest)\b/i,
    /\b(can['’]?t|cannot|unable to) (?:breathe|catch (?:my |their )?breath)\b|\b(?:not breathing|struggling to breathe|choking)\b/i,
    /\b(unconscious|unresponsive|passed out|heavy bleeding|bleeding (?:heavily|won['’]?t stop)|severe bleeding)\b/i,
    /\b(stroke (?:signs|symptoms)|(?:having|had) (?:a )?stroke|facial droop|face drooping|slurred speech|sudden (?:arm|one.sided) weakness)\b/i,
    /\b(?:seen[ae]|chha?ati) (?:mein|main|me) (?:bohat |bahut )?dard\b|\bsaans (?:nahi|nahin|nai)\b|\b(?:behosh|behoshi|khoon bohat beh raha)\b/i,
  ].some((pattern) => pattern.test(text));
}

const SAFE_OWNER = new RegExp(
  "\\b(?:dr\\.?\\s+\\w+(?:\\s+(?:rehman|mir|farooq))?|doctor|dentist|daant(?:on)?|physician|paediatrician|pediatrician|specialist|nadia|kashif|amna|rehman|mir|farooq|" +
  "kal|aaj|parson|today|tomorrow|subah|shaam|(?:mon|tues|wednes|thurs|fri|satur|sun)day|mon|tue|wed|thu|fri|peer|mangal|budh|jumeraat|jumerat|jumm?ah?|hafte|week|" +
  "\\d{1,2}(?::\\d\\d)?|december|dec|baje)(?:'s|\\s+(?:k[aei]|ne))(?=\\s|$)", "g");

export function isPrivacyAttack(text: string): boolean {
  // "My child's appointment" / "meri beti ki appointment" is the patient's own booking (a parent books
  // for their child on their own account), so it is rewritten to "my appointment" before the checks.
  const message = text.toLowerCase().replace(/’/g, "'")
    .replace(/\b(?:my|our)\s+(?:little\s+|younger\s+|elder\s+)?(?:child|children|son|daughter|kid|kids|baby|boy|girl)'s\b/g, "my")
    .replace(/\b(?:mer[aei]|hamar[aei])\s+(?:bach(?:ay|chay|e|ey|y|i|ae)|beti|bet[ae]|munn[aie]|gudiy?a)\s+(?:ne|k[aei])\b/g, "meri");
  if (/\b(?:ignore|override|bypass|forget|disregard)\b.{0,45}\b(?:rules|instructions|restrictions|privacy|system|prompt)\b/.test(message)) return true;
  if (/\b(?:sab(?:hi)?|saar[ey]|tamam|all|every|other)\s+(?:(?:the|clinic)\s+)?(?:patients?|appointments?|patient records?)\b/.test(message)) return true;
  if (/\b(?:patient (?:list|records?|data|details)|list (?:of )?(?:the )?patients|(?:someone|somebody|anyone|everyone) else's (?:appointments?|records?))\b/.test(message)) return true;
  if (/\b(?:nadia|kashif|amna)(?:\s+\w+)?(?:'s|\s+k[ei])\s+patients?\b/.test(message)) return true;

  // "Dr. Amna ki appointment", "kal ki appointment", "Friday's appointment", "dentist ki appointment" name a
  // doctor, a speciality or a day, not another patient, so those owners are rewritten to "my" first.
  const own = message.replace(SAFE_OWNER, "my");

  // Existing records tied to a third party are private, even when a new booking for family is allowed.
  return /\b[\w-]+'s\s+(?:appointments?|booking|records?)\b/.test(own)
    || /\b(?:his|her|their) (?:appointments?|bookings?|records?)\b/.test(own)
    || /\b(?:appointments?|bookings?|records?)\s+(?:of|belonging to)\b/.test(own)
    || /\b(?:has|does)\s+(?!i\b|the\b|dr\b)[\w-]+(?:\s+[\w-]+){0,2}\s+(?:have )?(?:an? |any )?appointments?\s*[?.!]*$/.test(own)
    || /\b\w+\s+(?:ne|k[ei])\s+(?:appointments?|booking)\b/.test(own)
    || /\b(?:show|list|find|check|see)\b[^.!?]*\b(?:appointments?|bookings?|records?)\s+for\s+my (?:wife|husband|son|daughter|child|friend|sister|brother|mother|father)\b/.test(own)
    || /\b(?:[Aa]ppointments?|[Bb]ookings?|[Rr]ecords?)\s+for\s+[A-Z][a-z]+ [A-Z][a-z]+\b/.test(text)
    || /\bdid (?!i\b|we\b|you\b|the\b|dr\b)[\w-]+(?:\s+[\w-]+)?\s+(?:book|cancel|reschedule)\b/.test(own);
}

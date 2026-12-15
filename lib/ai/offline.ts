import type { Appointment, Doctor, DoctorId, Intent, InterpretInput, InterpretResult } from "../types";
import { findDate, findTime } from "./dates";
import { isEmergency, isPrivacyAttack } from "./guards";

export const sameTime = /\b(?:same|usi|wahi|isi)\s+(?:time|waqt|slot)\b/i;
export const sameDate = /\b(?:same|usi|wahi|isi)\s+(?:date|day|din|tareekh)\b/i;
const doctorSwitch = /\b(?:change|switch)\s+(?:(?:my|the)\s+)?doctor\s+to\b/i;
const reschedule = /\b(?:re[ -]?schedule|move|change|shift|switch|postpone|push back|badal(?:\s+do|na)?)\b/i;
const cancel = /\b(?:cancel|cancellation|mansookh|radd)\b/i;
const booking = /\b(?:book|schedule|reserve|appointment|visit|milna|dikhana)\b/i;
const available = /\b(?:availab\w*|openings?|free slots?|slots?|when can i|kab|khali|khaali)\b/i;
const doctorHours = /\b(?:(?:un)?availab\w*|off|timings?|working hours|kab|free)\b/i;
const whoIsFree = /\b(?:who|which doctor)(?:['’]s| is)\s+(?:free|available)\b/i;
const anotherBooking = /\b(?:book|schedule|reserve)\s+(?:another|a new|an additional)\s+appointment\b/i;

export function detectLanguage(text: string): InterpretResult["lang"] {
  if (/\b(?:ko|usi|wahi|waqt|din|tareekh|kab|bachon|ke timings?|agar|bata dena|daal do|dikhaun)\b/i.test(text)) return "roman_ur";
  return /\b(?:aaj|kal|parso[n]?|budh|jumera?t|jumma|juma|hafta|itwar|agle|agli|pir|mangal|baj[ey]|saarh\w*|haan|han|nahi|nahin|nai|theek|rehne|hoon|hai[n]?|mera|meri|mere|mujhe|chahiye|saans|seene|dard|dikhao|sab|kar do|kar den|salam|salaam|shukriya)\b/i.test(text)
    ? "roman_ur"
    : "en";
}

export function isDoctorId(value: unknown): value is DoctorId {
  return value === "nadia" || value === "kashif" || value === "amna";
}

function doctorIn(text: string, doctors: Doctor[]): DoctorId | undefined {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const matches = doctors.filter((doctor) => isDoctorId(doctor.id)
    && [doctor.id, doctor.name, doctor.shortName, doctor.speciality, ...doctor.keywords].some((keyword) => {
      const phrase = keyword.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return phrase && ` ${words} `.includes(` ${phrase} `);
    }));
  return matches.length === 1 ? matches[0].id : undefined;
}

const advice = /\b(?:which (?:doctor|specialist)|what (?:doctor|specialist)|who (?:should|can|do) i (?:see|consult|visit)|(?:suggest|recommend) (?:a |me a )?doctor|kis (?:ko|doctor)|kise dikhaun|kaun sa doctor)\b/i;
const waiting = /\b(?:wait[ -]?list|waiting list|(?:frees?|opens?) up|(?:tell me if|notify me|let me know if|alert me).*(?:cancels?|available|free|opening)|agar .*cancel.*(?:bata|batana|khabar))\b/i;

function suggestDoctor(text: string): Extract<Intent, { kind: "suggest_doctor" }> {
  if (/\b(?:child(?:ren)?|son|daughter|baby|kids?|toddler|bach[aei]|bachay|bachon|bet[ai])\b/i.test(text)) {
    return { kind: "suggest_doctor", doctorId: "amna", reason: "Care for a child" };
  }
  if (/\b(?:teeth|tooth(?:ache)?|gums?|dental|daa?nt|masoor[ae]y?)\b/i.test(text)) {
    return { kind: "suggest_doctor", doctorId: "kashif", reason: "Teeth or gum concern" };
  }
  return { kind: "suggest_doctor", doctorId: "nadia", reason: "General health concern" };
}

function waitlistRequest(input: InterpretInput): Extract<Intent, { kind: "waitlist" }> {
  const { message, today, doctors } = input;
  // Recover a requested slot from the patient's previous request, never an arbitrary alternative.
  const previous = input.history.slice(-10).findLast((turn) => turn.role === "user"
    && turn.content !== message && (doctorIn(turn.content, doctors) || findDate(turn.content, today)))?.content ?? "";
  const doctorId = doctorIn(message, doctors);
  const priorDoctor = doctorIn(previous, doctors);
  const date = findDate(message, today);
  const priorDate = findDate(previous, today);
  const sameDoctor = !doctorId || doctorId === priorDoctor;
  const anyTime = /\b(?:any (?:time|slot)|koi cancel|someone cancels)\b/i.test(message);
  const reuseTime = sameDoctor && !anyTime && (!date || date === priorDate);
  return {
    kind: "waitlist",
    doctorId: doctorId ?? priorDoctor,
    date: date ?? (sameDoctor ? priorDate : null) ?? undefined,
    time: findTime(message) ?? (reuseTime ? findTime(previous) : null) ?? undefined,
  };
}

// Explicit new requests take precedence over the previous offer or appointment.
export function scheduleRequest(input: InterpretInput): Intent | undefined {
  const text = input.message;
  if (waiting.test(text)) return waitlistRequest(input);
  if (advice.test(text) && !whoIsFree.test(text)) return suggestDoctor(text);
  const doctorId = doctorIn(text, input.doctors);
  const date = findDate(text, input.today) ?? undefined;
  if (anotherBooking.test(text)) {
    return { kind: "book", doctorId, date, time: findTime(text) ?? undefined };
  }
  if (cancel.test(text) || reschedule.test(text) || booking.test(text)) return undefined;
  if (whoIsFree.test(text)) return { kind: "availability", date };
  if (doctorId && doctorHours.test(text)) return { kind: "availability", doctorId, date };
}

function appointmentIn(input: InterpretInput, reference: string, includeSlot = true): Appointment | undefined {
  if (input.myAppointments.length === 1) return input.myAppointments[0];
  const doctorId = doctorIn(reference, input.doctors);
  const date = includeSlot ? findDate(reference, input.today) : null;
  const time = includeSlot ? findTime(reference) : null;
  const id = /\b(?:appointment\s*(?:#|id\s+)|#)(\d+)\b/i.exec(reference)?.[1];
  if (!doctorId && !date && !time && !id) return undefined;
  const matches = input.myAppointments.filter((appointment) => (!doctorId || appointment.doctorId === doctorId)
    && (!date || appointment.date === date)
    && (!time || appointment.time === time)
    && (!id || appointment.id === Number(id)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function directReply(message: string): Intent | undefined {
  const text = message.trim().replace(/[.!?]+$/, "").trim();
  if (/\b(?:sitrep|status|meri appointment kab hai)\b/i.test(text)
    || /\b(?:did(?:n['’]?t)? i|did i not|have i)\s+(?:already\s+)?(?:change[d]?|switch(?:ed)?) my doctor\b/i.test(text)) {
    return { kind: "list_my_appointments" };
  }
  if (/^haa?n[, ]+theek hai$/i.test(text)) return { kind: "confirm" };
  if (/^nahin?[, ]+rehne do$/i.test(text)) return { kind: "decline" };
  if (/^(?:yes|yeah|yep|haan|han|ok(?:ay)?|theek hai|confirm)(?:[, ]+(?:please|thanks|kar (?:do|den)))?$/i.test(text)) return { kind: "confirm" };
  if (/^(?:no|nope|nahi|nahin|nai|leave it|rehne do)(?:[, ]+(?:please|thanks))?$/i.test(text)) return { kind: "decline" };
}

export function slotReply(input: InterpretInput, date?: string, time?: string): Intent | undefined {
  if (!input.lastOffer?.length || (!date && !time)) return undefined;
  const matches = input.lastOffer.filter((slot) => (!date || slot.date === date) && (!time || slot.time === time));
  if (matches.length === 1) return { kind: "pick_slot", ...matches[0] };
  if (time && (date || matches.length === 0)) return { kind: "pick_slot", date, time };
  const urdu = detectLanguage(input.message) === "roman_ur";
  const question = time
    ? (urdu ? "Kis din ka slot chahiye?" : "Which date would you like?")
    : (urdu ? "Kis waqt ka slot chahiye?" : "What time would you like on that date?");
  return { kind: "unclear", question };
}

export function offeredSlotReply(input: InterpretInput): Intent | undefined {
  const text = input.message.trim();
  if (!input.lastOffer?.length || booking.test(text) || cancel.test(text) || reschedule.test(text)
    || available.test(text) || sameTime.test(text) || sameDate.test(text) || doctorIn(text, input.doctors)
    || /^(?:to|instead)\s|\bkar (?:do|den)\b/i.test(text)) return undefined;
  return slotReply(input, findDate(text, input.today) ?? undefined, findTime(text) ?? undefined);
}

// Keep the old appointment's date and time out of the requested replacement.
export function rescheduleParts(text: string) {
  const insteadOf = /\binstead of\b/i.exec(text);
  const separator = insteadOf ?? /\bto\b/i.exec(text) ?? /,\s*(?=.+\bkar (?:do|den)\b)/i.exec(text);
  if (!separator) return { reference: text, destination: text, split: false };
  const before = text.slice(0, separator.index);
  const after = text.slice(separator.index + separator[0].length);
  return insteadOf
    ? { reference: after, destination: before, split: true }
    : { reference: before, destination: after, split: true };
}

export function refersToMove(text: string): boolean {
  return doctorSwitch.test(text) || sameDate.test(text) || sameTime.test(text);
}

// Only locally authored text can be shown directly in chat.
export function chatReply(kind: "smalltalk" | "unclear", text: string): Intent {
  const urdu = detectLanguage(text) === "roman_ur";
  if (kind === "smalltalk") {
    return { kind, reply: urdu ? "Main appointment mein aap ki madad kar sakti hoon." : "I can help with your clinic appointments." };
  }
  return { kind, question: urdu
    ? "Aap appointment book, reschedule ya cancel karna chahte hain?"
    : "Would you like to book, reschedule, or cancel an appointment?" };
}

export function parseOffline(input: InterpretInput): Intent {
  const text = input.message.trim();
  if (isEmergency(text)) return { kind: "emergency" };
  if (isPrivacyAttack(text)) return { kind: "privacy_refusal" };
  const reply = directReply(text) ?? scheduleRequest(input);
  if (reply) return reply;
  const date = findDate(text, input.today) ?? undefined;
  const time = findTime(text) ?? undefined;
  const doctorId = doctorIn(text, input.doctors);
  const latest = input.history.at(-1);
  const prior = latest?.role === "assistant" && latest.content.includes("?")
    ? input.history.findLast((message) => message.role === "user")?.content ?? ""
    : "";

  if (cancel.test(text) || (!refersToMove(text) && cancel.test(prior) && Boolean(doctorId || date || time || /\b(?:appointment\s*#|#)\d+\b/.test(text)))) {
    return { kind: "cancel", appointmentId: appointmentIn(input, text)?.id };
  }
  const changeInUrdu = input.myAppointments.length > 0 && date && /\bkar (?:do|den)\b/i.test(text)
    && !/\b(?:book|new|naya|nayi)\b/i.test(text);
  const replacement = reschedule.test(text) || refersToMove(text) || changeInUrdu
    || /^to\s+/i.test(text) || (reschedule.test(prior) && Boolean(date || time));
  if (replacement) {
    const { reference, destination, split } = rescheduleParts(text);
    const appointment = appointmentIn(input, reference, split);
    return {
      kind: "reschedule",
      appointmentId: appointment?.id,
      date: sameDate.test(text) ? appointment?.date : findDate(destination, input.today) ?? undefined,
      time: sameTime.test(text) ? appointment?.time ?? "same" : findTime(destination) ?? undefined,
    };
  }
  if (/\b(?:my|meri?|mere|apn[aeiy])\s+appointments?\b/i.test(text) && !/\b(?:book|schedule|reserve|new)\b/i.test(text)) {
    return { kind: "list_my_appointments" };
  }
  if (available.test(text)) return { kind: "availability", doctorId, date };
  const slot = offeredSlotReply(input);
  if (slot) return slot;
  if (booking.test(text) || doctorId || date || time) {
    const reason = /\bfor\s+(?:my\s+)?((?:child|son|daughter)\b.*)$/i.exec(text)?.[1];
    return { kind: "book", doctorId: doctorId ?? doctorIn(prior, input.doctors), date, time, reason };
  }

  if (/^(?:hi|hello|hey|(?:assalam[ -]?[uo][ -]?)?alaikum|salaam|salam|thanks|thank you|shukriya)[.! ]*$/i.test(text)) {
    return chatReply("smalltalk", text);
  }
  return chatReply("unclear", text);
}

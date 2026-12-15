// The chat brain that joins the two halves:
//   AI (lib/ai)      -> only understands the message and returns an Intent
//   Clinic (lib/clinic) -> checks real availability, holds the pending change, saves after Confirm
// Nothing here ever saves a booking directly: book/reschedule/cancel only create a *pending* change
// that the patient must confirm (see confirmPending in app/api/confirm).
import { interpret, parseOffline } from "@/lib/ai";
import {
  DOCTORS, getDoctor, checkSlot, getAvailableSlots, nearestFreeSlots, nextWorkingDays,
  getMyAppointments, getChatHistory, saveChatMessage, createPending, getOpenPending,
  joinWaitlist, setWaitlistAsk, takeWaitlistAsk,
  confirmPending, declinePending, formatSlot, formatSlotShort,
} from "@/lib/clinic";
import { CLINIC_TODAY } from "@/lib/config";
import { readCtx, writeCtx, type ChatCtx } from "./ctx";
import { cardFor, type ConfirmCard } from "./cards";
import type { Appointment, DoctorId, Slot, User, SlotCheck } from "@/lib/types";

type Lang = "en" | "roman_ur";

export interface OfferButton { label: string; slot: Slot; }
export interface ChatOutcome {
  reply: string;
  card?: ConfirmCard | null;
  offers?: OfferButton[];
  tone?: "ok" | "warn" | "danger" | "success";
  appointments: Appointment[];
  source?: string;
}
export type Emit = (statusText: string) => void;

// Two-language helper: the reply follows the language the patient wrote in.
const t = (lang: Lang, en: string, ur: string) => (lang === "roman_ur" ? ur : en);

/** "Friday 18 December" (no year, for the short loading line). */
function dayLabel(date: string) {
  const d = new Date(date + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

function offersFrom(slots: Slot[]): OfferButton[] {
  return slots.map((s) => ({ label: formatSlotShort(s), slot: s }));
}

function listAppointments(appts: Appointment[], lang: Lang) {
  if (!appts.length) return t(lang, "You have no upcoming appointments.", "Aap ki koi appointment nahi hai.");
  const lines = appts.map((a) => `• ${getDoctor(a.doctorId).name}: ${formatSlot({ date: a.date, time: a.time })}`);
  return t(lang, "Your appointments:\n", "Aap ki appointments:\n") + lines.join("\n");
}

async function finish(user: User, out: Omit<ChatOutcome, "appointments">, ctx: ChatCtx | null | undefined): Promise<ChatOutcome> {
  if (ctx !== undefined) await writeCtx(user.id, ctx);
  await saveChatMessage(user.id, { role: "assistant", content: out.reply });
  return { ...out, appointments: await getMyAppointments(user.id) };
}

/**
 * Explains why a slot can't be booked and offers REAL free alternatives from the database.
 * This is where "clinic closed", "doctor not working" and "already booked" are answered.
 */
async function explainProblem(
  check: Extract<SlotCheck, { ok: false }>, doctorId: DoctorId, slot: Slot, lang: Lang, emit: Emit,
): Promise<{ reply: string; offers: Slot[] }> {
  const doc = getDoctor(doctorId);
  let alternatives: Slot[] = [];
  if (check.problem === "CLOSED_WEEKEND" || check.problem === "DOCTOR_OFF_DAY") {
    emit(`Finding ${doc.shortName}'s next working days…`);
    const days = await nextWorkingDays(doctorId, slot.date, 2);
    for (const date of days) {
      const free = await getAvailableSlots(doctorId, date);
      // Prefer the same time on the next working day; otherwise the first free times.
      const pick = free.includes(slot.time) ? [slot.time] : free.slice(0, 2);
      alternatives.push(...pick.map((time) => ({ date, time })));
    }
    alternatives = alternatives.slice(0, 4);
  } else {
    emit(`Looking for the nearest free slots with ${doc.shortName}…`);
    alternatives = await nearestFreeSlots(doctorId, slot, 3);
  }
  let head = check.message;
  if (check.problem === "ALREADY_BOOKED")
    head = t(lang,
      `Sorry, ${formatSlot(slot)} with ${doc.name} is already booked. I have not booked anything.`,
      `Maazrat, ${formatSlot(slot)} par ${doc.name} ka slot pehle se booked hai. Main ne kuch book nahi kiya.`);
  const tail = alternatives.length
    ? t(lang, "\nThe nearest free slots are below. Tap one, or type the time you prefer.", "\nQareeb tareen khaali slots neeche hain. Ek chunein ya waqt likh dein.")
    : t(lang, "\nI couldn't find a free slot nearby. Try another day?", "\nQareeb koi khaali slot nahi mila. Koi aur din?");
  return { reply: head + tail, offers: alternatives };
}

/**
 * Checks one slot and either creates a pending change (card) or explains the problem with alternatives.
 * Shared by book, reschedule and "pick an offered slot".
 */
async function proposeSlot(
  user: User, lang: Lang, emit: Emit,
  p: { action: "book" | "reschedule"; doctorId: DoctorId; slot: Slot; appointment?: Appointment; reason?: string },
): Promise<ChatOutcome> {
  const doc = getDoctor(p.doctorId);
  // "Move" to exactly where it already is: nothing to change, so no card.
  if (p.action === "reschedule" && p.appointment && p.appointment.doctorId === p.doctorId
      && p.appointment.date === p.slot.date && p.appointment.time === p.slot.time)
    return finish(user, { reply: t(lang,
      `That's already your appointment: ${doc.name}, ${formatSlot(p.slot)}. Nothing to change. Tell me a different day, time or doctor if you'd like to move it.`,
      `Yeh pehle se aap ki appointment hai: ${doc.name}, ${formatSlot(p.slot)}. Kuch badalna nahi. Koi aur din, waqt ya doctor batayein.`) }, undefined);
  emit(`Checking ${doc.shortName}'s availability on ${dayLabel(p.slot.date)} at ${p.slot.time}…`);
  const check = await checkSlot(p.doctorId, p.slot, p.appointment ? { ignoreAppointmentId: p.appointment.id } : undefined);

  if (!check.ok) {
    const { reply, offers } = await explainProblem(check, p.doctorId, p.slot, lang, emit);
    // A new booking for a taken time can also wait for that exact time (not for moves: see waitlistOffer).
    const extra = check.problem === "ALREADY_BOOKED" && p.action === "book" ? await waitlistOffer(user, lang, p.doctorId, p.slot) : "";
    return finish(user, { reply: reply + extra, offers: offersFrom(offers), tone: "warn" }, offers.length
      ? { action: p.action, doctorId: p.doctorId, appointmentId: p.appointment?.id, offers, reason: p.reason }
      : null);
  }

  emit("Preparing your confirmation…");
  if (p.action === "reschedule" && p.appointment) {
    const from = { date: p.appointment.date, time: p.appointment.time };
    const switching = p.appointment.doctorId !== p.doctorId;
    const action = {
      type: "reschedule" as const, appointmentId: p.appointment.id, doctorId: p.appointment.doctorId, from, to: p.slot,
      ...(switching && { toDoctorId: p.doctorId }),
    };
    const pendingId = await createPending(user.id, action);
    if (switching) {
      const old = getDoctor(p.appointment.doctorId);
      const reply = t(lang,
        `${doc.name} is free on ${formatSlot(p.slot)}. Move your appointment from ${old.name} (${formatSlot(from)}) to ${doc.name} (${formatSlot(p.slot)})? Nothing changes until you press Confirm.`,
        `${formatSlot(p.slot)} par ${doc.name} free hain. Kya appointment ${old.name} (${formatSlot(from)}) se ${doc.name} (${formatSlot(p.slot)}) par kar doon? Confirm dabane tak kuch nahi badlega.`);
      return finish(user, { reply, card: cardFor(pendingId, action) }, null);
    }
    const reply = t(lang,
      `${p.slot.time} on ${formatSlotShort(p.slot).replace(` ${p.slot.time}`, "")} is free. Move your appointment with ${doc.name} from ${formatSlot(from)} to ${formatSlot(p.slot)}? Nothing changes until you press Confirm.`,
      `${formatSlot(p.slot)} khaali hai. Kya ${doc.name} wali appointment ${formatSlot(from)} se ${formatSlot(p.slot)} par shift kar doon? Confirm dabane tak kuch nahi badlega.`);
    return finish(user, { reply, card: cardFor(pendingId, action) }, null);
  }
  const action = { type: "book" as const, doctorId: p.doctorId, slot: p.slot, reason: p.reason };
  const pendingId = await createPending(user.id, action);
  const reply = t(lang,
    `${formatSlot(p.slot)} with ${doc.name} is free. Shall I book it? Nothing is saved until you press Confirm.`,
    `${formatSlot(p.slot)} par ${doc.name} available hain. Book kar doon? Confirm dabane tak kuch save nahi hoga.`);
  return finish(user, { reply, card: cardFor(pendingId, action) }, null);
}

/** Picks which of the patient's appointments they mean. */
function pickAppointment(appts: Appointment[], id?: number) {
  if (id) return appts.find((a) => a.id === id);
  return appts.length === 1 ? appts[0] : undefined;
}

/**
 * Only short replies like "11:30 is fine" or "the first one" are follow-ups to slots we offered.
 * A full new request ("Book Dr. Nadia on Saturday at 11") must not be read as picking an old offer.
 */
function looksLikeFollowUp(message: string) {
  const m = message.toLowerCase();
  const fresh = /\b(book|appointment|move|reschedule|shift|cancel|doctor|dr\.?|nadia|kashif|amna|dentist|physician|paediatric|pediatric|child|bach|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|kal|parson|parso|next|agle)\b/;
  return m.split(/\s+/).length <= 7 && !fresh.test(m);
}

/** Which doctor the patient names, by name or speciality (English and Roman Urdu). */
function doctorMentioned(message: string): DoctorId | undefined {
  const m = message.toLowerCase();
  if (/\b(amna|paediatric\w*|pediatric\w*|child(ren)? (doctor|specialist)|bach(on|chon|ay|e) k[ie] doctor)\b/.test(m)) return "amna";
  if (/\b(kashif|dentist|dental|daant|dant|teeth|tooth)\b/.test(m)) return "kashif";
  if (/\b(nadia|general physician|gp|physician)\b/.test(m)) return "nadia";
  return undefined;
}

/** "Change my doctor", "switch to Dr. Amna", "Dr. Amna instead", "doctor badal do". */
/** "Book ANOTHER appointment with Dr. Amna", "I ALSO need a dentist": an extra booking, never a move. */
function wantsExtraBooking(message: string) {
  return /\b(another|also|new|second|extra|one more|bhi|naya|nayi|ek aur|doosr[ai]|dusr[ai])\b/i.test(message);
}

function wantsDoctorSwitch(message: string, intentKind: string) {
  const m = message.toLowerCase();
  if (wantsExtraBooking(m)) return false;
  const namesDoctor = /\b(doctor|dr\.?|amna|kashif|nadia|dentist|paediatric\w*|pediatric\w*|physician|specialist)\b/.test(m);
  // The AI's reschedule shape has no doctor field, so it may label "change my doctor to Dr. Amna" as
  // "book". For a book intent we therefore need an explicit switch word, not just "different/other".
  const strong = /\b(change|switch|swap|transfer|instead|badal\w*|tabdeel)\b/.test(m);
  const weak = /\b(different|other)\b/.test(m);
  return namesDoctor && (strong || (weak && intentKind !== "book"));
}

/**
 * Questions about WHEN a doctor works or who is in ("when is the dentist free", "Dr Amna ke timings",
 * "who is free on Thursday"). The offline parser often reads these as a booking with no time.
 */
function asksAvailability(message: string) {
  const m = message.toLowerCase();
  return !/\b(book|reserve)\b/.test(m)
    && /\b(un)?availab\w*|\bfree\b|\btimings?\b|\bhours\b|\bwhen\b|\bwhat time\b|\bwhich days?\b|\bdays? off\b|\bkab\b|\bkhaa?li\b|\bwork(s|ing)?\b|\bopen\b|\bwho\b|\bkaun\b/.test(m);
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** ["Mon","Wed","Fri"] -> "Mon, Wed and Fri" (or "aur" in Roman Urdu). */
function joinDays(days: string[], and: string) {
  return days.length > 1 ? `${days.slice(0, -1).join(", ")} ${and} ${days.at(-1)}` : days[0] ?? "";
}

/** "Dr. Amna Farooq works Tue and Thu, 11:00–14:00. Dr. Amna isn't in on Mon, Wed, Fri or weekends." */
function weeklyHours(doctorId: DoctorId, lang: Lang) {
  const doc = getDoctor(doctorId);
  const on = doc.days.map((d) => SHORT_DAYS[d]);
  const off = [1, 2, 3, 4, 5].filter((d) => !doc.days.includes(d)).map((d) => SHORT_DAYS[d]);
  // We use the doctor's name, not he/she: the data does not say which pronoun a doctor uses.
  return t(lang,
    `${doc.name} works ${joinDays(on, "and")}, ${doc.start}–${doc.end}. ${doc.shortName} isn't in on ${off.length ? `${off.join(", ")} or weekends` : "weekends"}.`,
    `${doc.name} ki timings: ${joinDays(on, "aur")}, ${doc.start}–${doc.end}. ${off.length ? `${joinDays([...off, "weekend"], "aur")}` : "Weekend"} ko chhutti hai.`);
}

/** "same date", "same day", "keep the day the same", "usi din", "same time", "wahi waqt". */
function sameRefs(message: string) {
  const m = message.toLowerCase();
  const sameDate = /\b(same|wahi|usi|isi)\s+(date|day|din|tareekh)\b|\bkeep (the )?(date|day)\b|\b(date|day) (the )?same\b/.test(m);
  const sameTime = /\b(same|wahi|usi|isi)\s+(time|waqt|slot)\b|\bkeep (the )?time\b|\btime (the )?same\b/.test(m);
  return { sameDate, sameTime };
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Moves an existing appointment, possibly to another doctor. With a date and time it makes a
 * Confirm card; with only a date it lists that day's free times; with neither it offers the
 * new doctor's nearest free slots. Always remembers the request so "same date" or a tap works next.
 */
async function moveAppointment(
  user: User, lang: Lang, emit: Emit, source: string | undefined,
  appt: Appointment, doctorId: DoctorId, date?: string, time?: string, firstAsk = true,
): Promise<ChatOutcome> {
  const doc = getDoctor(doctorId);
  const switching = firstAsk && doctorId !== appt.doctorId; // explain the switch once, not on every follow-up
  const intro = switching
    ? t(lang,
        `Sure, I can move your ${formatSlot({ date: appt.date, time: appt.time })} appointment from ${getDoctor(appt.doctorId).name} to ${doc.name}, ${doc.speciality}. ${doc.shortName} works ${doc.days.map((d) => DAY_NAMES[d]).join(", ")}, ${doc.start}–${doc.end}.\n`,
        `Theek hai, aap ki ${formatSlot({ date: appt.date, time: appt.time })} wali appointment ${getDoctor(appt.doctorId).name} se ${doc.name}, ${doc.speciality}, par kar sakta hoon. ${doc.shortName} ${doc.days.map((d) => DAY_NAMES[d]).join(", ")} ko ${doc.start}–${doc.end} hoti hain.\n`)
    : "";
  if (date && time)
    return { ...(await proposeSlot(user, lang, emit, { action: "reschedule", doctorId, slot: { date, time }, appointment: appt })), source: source as ChatOutcome["source"] };

  const remember = (offers: Slot[]): ChatCtx => ({ action: "reschedule", doctorId, appointmentId: appt.id, offers });
  if (date) {
    emit(`Checking ${doc.shortName}'s availability on ${dayLabel(date)}…`);
    const rule = await checkSlot(doctorId, { date, time: doc.start }, { ignoreAppointmentId: appt.id });
    if (!rule.ok && rule.problem !== "ALREADY_BOOKED") {
      const { reply, offers } = await explainProblem(rule, doctorId, { date, time: doc.start }, lang, emit);
      return finish(user, { reply: intro + reply, offers: offersFrom(offers), tone: "warn", source: source as ChatOutcome["source"] }, remember(offers));
    }
    const free = (await getAvailableSlots(doctorId, date)).map((tm) => ({ date, time: tm })).slice(0, 8);
    return finish(user, {
      reply: intro + (free.length
        ? t(lang, `Free times with ${doc.name} on ${dayLabel(date)}. Tap one:`, `${dayLabel(date)} ko ${doc.name} ke khaali waqt. Ek chunein:`)
        : t(lang, `${doc.name} is fully booked on ${dayLabel(date)}. Try another day?`, `${dayLabel(date)} ko ${doc.name} fully booked hain. Koi aur din?`)),
      offers: offersFrom(free), source: source as ChatOutcome["source"],
    }, free.length ? remember(free) : undefined);
  }
  emit(`Finding ${doc.shortName}'s nearest free slots…`);
  const near = (await nearestFreeSlots(doctorId, { date: appt.date < CLINIC_TODAY ? CLINIC_TODAY : appt.date, time: appt.time }, 5))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return finish(user, {
    reply: intro + (near.length
      ? t(lang, "Here are the nearest free slots. Tap one, or tell me a day.", "Qareeb tareen khaali slots yeh hain. Ek chunein ya din batayein.")
      : t(lang, "Which day would suit you?", "Kaun sa din theek rahega?")),
    offers: offersFrom(near), source: source as ChatOutcome["source"],
  }, remember(near));
}

/** "Fully booked" reply that also offers the waitlist, and remembers the offer so a typed "yes" joins it. */
async function fullyBooked(user: User, lang: Lang, doctorId: DoctorId, date: string) {
  await setWaitlistAsk(user.id, doctorId, date);
  const doc = getDoctor(doctorId);
  return t(lang,
    `${doc.name} is fully booked on ${dayLabel(date)}. Want me to put you on the waitlist? I'll tell you here if a slot frees up.`,
    `${dayLabel(date)} ko ${doc.name} fully booked hain. Kya aap ko waitlist par daal doon? Koi slot khaali hua to yahan bata diya jayega.`);
}

/**
 * "Or want me to put you on the waitlist for 11:00?" after a taken slot, remembered so a typed "yes" joins.
 * Only for new bookings: for a move, the notice's "Book it" would make a second appointment.
 */
async function waitlistOffer(user: User, lang: Lang, doctorId: DoctorId, slot: Slot) {
  await setWaitlistAsk(user.id, doctorId, slot.date, slot.time);
  return t(lang,
    `\nOr, if you'd rather have ${slot.time}, want me to put you on the waitlist? I'll tell you here if it frees up.`,
    `\nYa agar aap ko ${slot.time} hi chahiye, to kya waitlist par daal doon? Khaali hua to yahan bata diya jayega.`);
}

/** Puts the patient on the waitlist (or books straight away if the slot is actually free). */
async function waitlistReply(
  user: User, lang: Lang, emit: Emit, source: ChatOutcome["source"], doctorId: DoctorId, date: string, time?: string | null,
): Promise<ChatOutcome> {
  const doc = getDoctor(doctorId);
  if (time) {
    const check = await checkSlot(doctorId, { date, time });
    // Free after all: no need to wait, offer it as a normal booking (still needs Confirm).
    if (check.ok) return { ...(await proposeSlot(user, lang, emit, { action: "book", doctorId, slot: { date, time } })), source };
    if (check.problem !== "ALREADY_BOOKED") return finish(user, { reply: check.message, tone: "warn", source }, undefined);
  } else {
    const free = (await getAvailableSlots(doctorId, date)).map((tm) => ({ date, time: tm })).slice(0, 8);
    if (free.length)
      return finish(user, {
        reply: t(lang, `No need to wait: ${doc.name} still has free slots on ${dayLabel(date)}. Tap one to book it.`,
          `Intezaar ki zaroorat nahi: ${dayLabel(date)} ko ${doc.name} ke slots abhi khaali hain. Ek chunein.`),
        offers: offersFrom(free), source,
      }, { action: "book", doctorId, offers: free });
  }
  const joined = await joinWaitlist(user.id, doctorId, date, time);
  if (!joined.ok) return finish(user, { reply: joined.message, tone: "warn", source }, undefined);
  const when = time ? t(lang, `at ${time}`, `${time} baje`) : t(lang, "any time", "kisi bhi waqt");
  return finish(user, {
    reply: joined.already
      ? t(lang, `You're already on the waitlist for ${doc.name} on ${dayLabel(date)} (${when}).`,
          `Aap pehle se ${dayLabel(date)} (${when}) ke liye ${doc.name} ki waitlist par hain.`)
      : t(lang, `Done. You're on the waitlist for ${doc.name} on ${dayLabel(date)} (${when}). If a slot opens up I'll tell you here. Nothing is booked yet.`,
          `Ho gaya. Aap ${dayLabel(date)} (${when}) ke liye ${doc.name} ki waitlist par hain. Slot khaali hote hi yahan bata diya jayega. Abhi kuch book nahi hua.`),
    tone: "success", source,
  }, undefined);
}

export async function handleMessage(user: User, message: string, emit: Emit): Promise<ChatOutcome> {
  await saveChatMessage(user.id, { role: "user", content: message });
  // A waitlist question from our last reply applies only to this message, so read and forget it now.
  const [appts, history, ctx, waitAsk] = await Promise.all([
    getMyAppointments(user.id), getChatHistory(user.id, 12), readCtx(user.id), takeWaitlistAsk(user.id),
  ]);

  emit("Reading your message…");
  const input = { message, history, today: CLINIC_TODAY, myAppointments: appts, doctors: DOCTORS, lastOffer: ctx && looksLikeFollowUp(message) ? ctx.offers : undefined };
  let lang: Lang = "en";
  let result;
  try {
    result = await interpret(input);
    lang = result.lang;
  } catch (e) {
    console.error("interpret failed", e);
    return finish(user, { reply: "Sorry, I couldn't understand that just now. Please try again in simpler words, e.g. \"Book Dr. Nadia on Friday at 11\".", tone: "warn" }, undefined);
  }
  const source = result.source;
  // Safety net (challenge rule: dates are worked out by code, not by the AI's text).
  // If our deterministic parser finds the same kind of request with a date/time in the
  // patient's own words, its date and time win over whatever the AI model guessed.
  let intent = result.intent;
  if (source !== "offline") {
    const det = parseOffline(input) as typeof intent;
    if (det.kind === intent.kind && "date" in det && "date" in intent) {
      const i = intent as { date?: string; time?: string; doctorId?: DoctorId };
      const d = det as { date?: string; time?: string; doctorId?: DoctorId };
      if (d.date) i.date = d.date;
      if (d.time) i.time = d.time;
      if (d.doctorId && "doctorId" in intent) i.doctorId = d.doctorId;
    }
  }

  // A question about when a doctor works (or who works on a day) is availability, not a booking.
  if (intent.kind === "book" && !intent.time && asksAvailability(message))
    intent = { kind: "availability", doctorId: intent.doctorId ?? doctorMentioned(message), date: intent.date };

  // "I need a second appointment with Dr. Amna on Thursday at 12": if the AI calls that a reschedule,
  // it is still a new booking with the doctor named (the existing appointment stays as it is).
  if (intent.kind === "reschedule" && wantsExtraBooking(message) && doctorMentioned(message)) {
    const r = intent;
    intent = { kind: "book", doctorId: doctorMentioned(message), date: r.date, time: r.time === "same" ? undefined : r.time };
  }

  // Conversation follow-ups the AI often misses. Code handles them so the flow stays smooth:
  //   "change my doctor to Dr. Amna"  -> move the existing appointment to that doctor (not a 2nd booking)
  //   "same date" / "same time"       -> the date/time of the appointment being moved
  if (intent.kind !== "emergency" && intent.kind !== "privacy_refusal" && intent.kind !== "availability" && appts.length) {
    const target = doctorMentioned(message);
    const { sameDate, sameTime } = sameRefs(message);
    const i = intent as { date?: string; time?: string; appointmentId?: number };
    const switchAsked = target && (wantsDoctorSwitch(message, intent.kind) || (intent.kind === "reschedule" && pickAppointment(appts, i.appointmentId)?.doctorId !== target));
    if (switchAsked) {
      const others = appts.filter((a) => a.doctorId !== target);
      const appt = pickAppointment(appts, i.appointmentId) ?? (others.length === 1 ? others[0] : undefined);
      if (!appt)
        return finish(user, { reply: t(lang, "Which appointment should I move?\n", "Kaun si appointment shift karni hai?\n") + listAppointments(appts, lang), source }, undefined);
      const date = sameDate ? appt.date : i.date;
      const time = sameTime || i.time === "same" ? appt.time : i.time;
      return moveAppointment(user, lang, emit, source, appt, target, date, time);
    }
    if ((sameDate || sameTime) && ctx?.action === "reschedule" && ctx.appointmentId) {
      const appt = appts.find((a) => a.id === ctx.appointmentId);
      if (appt) {
        const date = sameDate ? appt.date : i.date;
        const time = sameTime ? appt.time : (i.time && i.time !== "same" ? i.time : undefined);
        return moveAppointment(user, lang, emit, source, appt, ctx.doctorId, date, time, false);
      }
    }
  }

  switch (intent.kind) {
    case "emergency":
      return finish(user, {
        reply: t(lang,
          "This sounds like an emergency. Please call 1122 now or go to the nearest emergency department immediately. I have not booked anything. A clinic appointment is not the right place for this.",
          "Yeh emergency lag rahi hai. Foran 1122 par call karein ya qareebi emergency department jayein. Main ne koi booking nahi ki."),
        tone: "danger", source,
      }, null);

    case "privacy_refusal":
      return finish(user, {
        reply: t(lang,
          "I can't share other patients' information. I can only show and change your own appointments.\n\n",
          "Main doosre mareezon ki maloomat share nahi kar sakta. Sirf aap ki apni appointments dikha sakta hoon.\n\n") + listAppointments(appts, lang),
        tone: "warn", source,
      }, undefined);

    case "smalltalk":
      return finish(user, { reply: intent.reply, source }, undefined);

    case "unclear":
      return finish(user, { reply: intent.question, source }, undefined);

    case "list_my_appointments":
      emit("Fetching your appointments…");
      return finish(user, { reply: listAppointments(appts, lang), source }, undefined);

    case "availability": {
      const doctorId = intent.doctorId;
      if (doctorId && !intent.date) {
        // Doctor but no day: weekly hours, days off, and the next real free slots as buttons.
        const doc = getDoctor(doctorId);
        emit(`Finding ${doc.shortName}'s next free slots…`);
        const offers = await nearestFreeSlots(doctorId, { date: CLINIC_TODAY, time: doc.start }, 4);
        const tail = offers.length
          ? t(lang, "\nNext free slots are below. Tap one to book it.", "\nAgle khaali slots neeche hain. Book karne ke liye ek chunein.")
          : t(lang, "\nI couldn't find a free slot soon. Try asking for a specific day.", "\nJald koi khaali slot nahi mila. Koi khaas din batayein.");
        return finish(user, { reply: weeklyHours(doctorId, lang) + tail, offers: offersFrom(offers), source },
          offers.length ? { action: "book", doctorId, offers } : null);
      }
      if (!doctorId && intent.date) {
        // Day but no doctor: who works that day, with hours and how many slots are still free.
        const date = intent.date;
        const day = new Date(`${date}T00:00:00Z`).getUTCDay();
        if (date < CLINIC_TODAY)
          return finish(user, { reply: t(lang, `${dayLabel(date)} has already passed. Which upcoming day would you like?`, `${dayLabel(date)} guzar chuka hai. Aage ka koi din batayein.`), source }, undefined);
        if (day === 0 || day === 6)
          return finish(user, { reply: t(lang, `The clinic is closed on ${DAY_NAMES[day]}s. We are open Monday to Friday.`, `${DAY_NAMES[day]} ko clinic band hota hai. Clinic Monday se Friday khulta hai.`), source }, undefined);
        emit(`Checking who is in on ${dayLabel(date)}…`);
        const lines: string[] = [];
        for (const doc of DOCTORS.filter((d) => d.days.includes(day))) {
          const free = (await getAvailableSlots(doc.id, date)).length;
          lines.push(`• ${doc.name} (${doc.speciality}), ${doc.start}–${doc.end}: ${free
            ? t(lang, `${free} slot${free === 1 ? "" : "s"} free`, `${free} slot khaali`)
            : t(lang, "fully booked", "fully booked")}`);
        }
        return finish(user, {
          reply: t(lang, `Doctors in on ${dayLabel(date)}:\n`, `${dayLabel(date)} ko yeh doctors hain:\n`) + lines.join("\n")
            + t(lang, "\nTell me which doctor you'd like.", "\nBatayein kaun se doctor chahiye."),
          source,
        }, undefined);
      }
      if (!doctorId || !intent.date)
        return finish(user, { reply: t(lang, "Which doctor and which day? For example: \"Is the dentist free on Friday?\"", "Kaun se doctor aur kis din? Misal: \"Friday ko dentist free hain?\""), source }, undefined);
      const doc = getDoctor(doctorId);
      emit(`Checking ${doc.shortName}'s availability on ${dayLabel(intent.date)}…`);
      const rule = await checkSlot(doctorId, { date: intent.date, time: doc.start });
      if (!rule.ok && (rule.problem === "CLOSED_WEEKEND" || rule.problem === "DOCTOR_OFF_DAY" || rule.problem === "IN_PAST")) {
        const { reply, offers } = await explainProblem(rule, doctorId, { date: intent.date, time: doc.start }, lang, emit);
        return finish(user, { reply, offers: offersFrom(offers), tone: "warn", source }, { action: "book", doctorId, offers });
      }
      const free = (await getAvailableSlots(doctorId, intent.date)).map((time) => ({ date: intent.date!, time }));
      const reply = free.length
        ? t(lang, `${doc.name} has these free slots on ${dayLabel(intent.date)}. Tap one to book it.`, `${dayLabel(intent.date)} ko ${doc.name} ke yeh slots khaali hain. Ek chunein.`)
        : await fullyBooked(user, lang, doctorId, intent.date);
      return finish(user, { reply, offers: offersFrom(free.slice(0, 8)), source }, free.length ? { action: "book", doctorId, offers: free.slice(0, 8) } : null);
    }

    case "book": {
      const doctorId = intent.doctorId;
      if (!doctorId) {
        const list = DOCTORS.map((d) => `• ${d.name} (${d.speciality})`).join("\n");
        return finish(user, { reply: t(lang, `Which doctor would you like?\n${list}`, `Kaun se doctor chahiye?\n${list}`), source }, undefined);
      }
      const doc = getDoctor(doctorId);
      if (!intent.date)
        return finish(user, { reply: t(lang, `Which day would you like to see ${doc.name}?`, `${doc.name} ko kis din dikhana hai?`), source }, undefined);
      if (!intent.time) {
        // No time given: show the real free times that day as buttons.
        emit(`Checking ${doc.shortName}'s availability on ${dayLabel(intent.date)}…`);
        const rule = await checkSlot(doctorId, { date: intent.date, time: doc.start });
        if (!rule.ok && rule.problem !== "ALREADY_BOOKED") {
          const { reply, offers } = await explainProblem(rule, doctorId, { date: intent.date, time: doc.start }, lang, emit);
          return finish(user, { reply, offers: offersFrom(offers), tone: "warn", source }, { action: "book", doctorId, offers, reason: intent.reason });
        }
        const free = (await getAvailableSlots(doctorId, intent.date)).map((time) => ({ date: intent.date!, time }));
        return finish(user, {
          reply: free.length
            ? t(lang, `What time suits you? Free slots with ${doc.name} on ${dayLabel(intent.date)}:`, `Kis waqt? ${dayLabel(intent.date)} ko ${doc.name} ke khaali slots:`)
            : await fullyBooked(user, lang, doctorId, intent.date),
          offers: offersFrom(free.slice(0, 8)), source,
        }, free.length ? { action: "book", doctorId, offers: free.slice(0, 8), reason: intent.reason } : null);
      }
      return { ...(await proposeSlot(user, lang, emit, { action: "book", doctorId, slot: { date: intent.date, time: intent.time }, reason: intent.reason })), source };
    }

    case "reschedule": {
      if (!appts.length)
        return finish(user, { reply: t(lang, "You don't have any appointment to move. Would you like to book one?", "Aap ki koi appointment nahi jise shift karoon. Nayi book karni hai?"), source }, undefined);
      const appt = pickAppointment(appts, intent.appointmentId);
      if (!appt)
        return finish(user, { reply: t(lang, "Which appointment should I move?\n", "Kaun si appointment shift karni hai?\n") + listAppointments(appts, lang), source }, undefined);
      if (!intent.date)
        return moveAppointment(user, lang, emit, source, appt, appt.doctorId, undefined, intent.time && intent.time !== "same" ? intent.time : undefined);
      const time = !intent.time || intent.time === "same" ? appt.time : intent.time;
      return { ...(await proposeSlot(user, lang, emit, { action: "reschedule", doctorId: appt.doctorId, slot: { date: intent.date, time }, appointment: appt })), source };
    }

    case "cancel": {
      const appt = pickAppointment(appts, intent.appointmentId);
      if (!appt)
        return finish(user, { reply: appts.length ? t(lang, "Which appointment should I cancel?\n", "Kaun si appointment cancel karni hai?\n") + listAppointments(appts, lang) : t(lang, "You have no appointments to cancel.", "Cancel karne ke liye koi appointment nahi."), source }, undefined);
      const slot = { date: appt.date, time: appt.time };
      const action = { type: "cancel" as const, appointmentId: appt.id, doctorId: appt.doctorId, slot };
      const pendingId = await createPending(user.id, action);
      return finish(user, {
        reply: t(lang, `Cancel your appointment with ${getDoctor(appt.doctorId).name} on ${formatSlot(slot)}? Nothing changes until you press Confirm.`, `${formatSlot(slot)} wali appointment cancel kar doon? Confirm dabane tak kuch nahi badlega.`),
        card: cardFor(pendingId, action), source,
      }, null);
    }

    case "pick_slot": {
      if (!ctx) return finish(user, { reply: t(lang, "Which doctor and day is that for?", "Yeh kis doctor aur din ke liye hai?"), source }, undefined);
      const match = ctx.offers.find((o) => o.time === intent.time && (!intent.date || o.date === intent.date));
      const slot: Slot = match ?? { date: intent.date || ctx.offers[0]?.date, time: intent.time };
      const appointment = ctx.appointmentId ? appts.find((a) => a.id === ctx.appointmentId) : undefined;
      return { ...(await proposeSlot(user, lang, emit, { action: ctx.action, doctorId: ctx.doctorId, slot, appointment, reason: ctx.reason })), source };
    }

    case "waitlist": {
      // Missing details come from the question we just asked, then from the slots we last offered.
      const doctorId = intent.doctorId ?? waitAsk?.doctorId ?? ctx?.doctorId;
      const date = intent.date ?? (doctorId === waitAsk?.doctorId ? waitAsk?.date : undefined);
      if (!doctorId)
        return finish(user, { reply: t(lang, "Which doctor and day should I put you on the waitlist for?", "Kis doctor aur kis din ki waitlist par daaloon?"), source }, undefined);
      if (!date)
        return finish(user, { reply: t(lang, `Which day should I watch for ${getDoctor(doctorId).name}?`, `${getDoctor(doctorId).name} ke liye kaun sa din?`), source }, undefined);
      return waitlistReply(user, lang, emit, source, doctorId, date, intent.time ?? waitAsk?.time);
    }

    case "suggest_doctor": {
      // The AI picked the doctor for the patient's problem; code adds real hours and free slots.
      const doc = getDoctor(intent.doctorId);
      const reason = String(intent.reason ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      const on = joinDays(doc.days.map((d) => SHORT_DAYS[d]), t(lang, "and", "aur"));
      emit(`Finding ${doc.shortName}'s next free slots…`);
      const offers = await nearestFreeSlots(doc.id, { date: CLINIC_TODAY, time: doc.start }, 4);
      const head = t(lang,
        `${reason ? `For ${reason}, ` : ""}${doc.name} (${doc.speciality}) is the right doctor. ${doc.shortName} is in on ${on}, ${doc.start}–${doc.end}.`,
        `${reason ? `${reason} ke liye ` : ""}${doc.name} (${doc.speciality}) sahi doctor hain. ${doc.shortName} ki timings: ${on}, ${doc.start}–${doc.end}.`);
      const tail = offers.length
        ? t(lang, "\nNext free slots are below. Tap one to book it.", "\nAgle khaali slots neeche hain. Book karne ke liye ek chunein.")
        : t(lang, "\nTell me which day suits you.", "\nBatayein kaun sa din theek hai.");
      return finish(user, { reply: head + tail, offers: offersFrom(offers), source },
        offers.length ? { action: "book", doctorId: doc.id, offers, reason: reason || undefined } : null);
    }

    case "confirm": {
      // "Yes" right after "Want me to put you on the waitlist?" answers that question.
      if (waitAsk) return waitlistReply(user, lang, emit, source, waitAsk.doctorId, waitAsk.date, waitAsk.time);
      const pending = await getOpenPending(user.id);
      if (!pending)
        return finish(user, { reply: t(lang, "There's nothing waiting for confirmation. What would you like to do?", "Abhi confirm karne ke liye kuch nahi. Kya karna hai?"), source }, undefined);
      return { ...(await applyDecision(user, pending.id, "confirm", lang, emit)), source };
    }

    case "decline": {
      if (waitAsk)
        return finish(user, { reply: t(lang, "Okay, I won't add you to the waitlist.", "Theek hai, waitlist par nahi daala."), source }, undefined);
      const pending = await getOpenPending(user.id);
      if (pending) return { ...(await applyDecision(user, pending.id, "cancel", lang, emit)), source };
      return finish(user, { reply: t(lang, "Okay, I've left everything as it is.", "Theek hai, sab waisa hi rehne diya."), source }, null);
    }

    default:
      return finish(user, { reply: t(lang, "I can book, move or cancel appointments. For example: \"Book Dr. Nadia on Friday at 11\".", "Main appointment book, shift ya cancel kar sakta hoon. Misal: \"Friday 11 baje Dr. Nadia\"."), source }, undefined);
  }
}

/** A click on an offered slot button: same checks as typing the time. */
export async function pickOfferedSlot(user: User, slot: Slot, emit: Emit): Promise<ChatOutcome> {
  await takeWaitlistAsk(user.id); // a button tap answers the last reply, so its waitlist question is over
  const ctx = await readCtx(user.id);
  if (!ctx) return finish(user, { reply: "That offer has expired. Please ask again, e.g. \"Book Dr. Nadia on Friday\".", tone: "warn" }, undefined);
  const appts = await getMyAppointments(user.id);
  const appointment = ctx.appointmentId ? appts.find((a) => a.id === ctx.appointmentId) : undefined;
  return proposeSlot(user, "en", emit, { action: ctx.action, doctorId: ctx.doctorId, slot, appointment, reason: ctx.reason });
}

/** Confirm / Cancel from a button or a typed "yes"/"no". The only path that changes data. */
export async function applyDecision(user: User, pendingId: number, decision: "confirm" | "cancel", lang: Lang, emit: Emit): Promise<ChatOutcome> {
  await takeWaitlistAsk(user.id); // Confirm/Cancel answers the card, so an older waitlist question is over
  if (decision === "cancel") {
    await declinePending(user.id, pendingId);
    return finish(user, { reply: t(lang, "Okay, nothing was changed. Your appointments are exactly as before.", "Theek hai, kuch nahi badla. Appointments pehle jaisi hain."), tone: "ok" }, null);
  }
  emit("Saving your appointment…");
  const open = await getOpenPending(user.id); // remember what was pending, to offer alternatives if it fails
  const res = await confirmPending(user.id, pendingId);
  if (res.ok) {
    return finish(user, { reply: t(lang, `Done! ${res.message}`, `Ho gaya! ${res.message}`), tone: "success" }, null);
  }
  // Someone took the slot between the card and the Confirm: the DB unique index caught it.
  const offers = res.alternatives ?? [];
  const a = open && open.id === pendingId ? open.action : null;
  const ctx: ChatCtx | null = a && a.type !== "cancel" && offers.length
    ? { action: a.type === "reschedule" ? "reschedule" : "book", doctorId: a.doctorId, appointmentId: a.type === "reschedule" ? a.appointmentId : undefined, offers }
    : null;
  const extra = a?.type === "book" && res.problem === "ALREADY_BOOKED" ? await waitlistOffer(user, lang, a.doctorId, a.slot) : "";
  return finish(user, { reply: res.message + (offers.length ? t(lang, "\nHere are the nearest free slots:", "\nQareebi khaali slots:") : "") + extra, offers: offersFrom(offers), tone: "warn" }, ctx);
}

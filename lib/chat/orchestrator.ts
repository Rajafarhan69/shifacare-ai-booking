// The chat brain that joins the two halves:
//   AI (lib/ai)      -> only understands the message and returns an Intent
//   Clinic (lib/clinic) -> checks real availability, holds the pending change, saves after Confirm
// Nothing here ever saves a booking directly: book/reschedule/cancel only create a *pending* change
// that the patient must confirm (see confirmPending in app/api/confirm).
import { interpret, parseOffline } from "@/lib/ai";
import {
  DOCTORS, getDoctor, checkSlot, getAvailableSlots, nearestFreeSlots, nextWorkingDays,
  getMyAppointments, getChatHistory, saveChatMessage, createPending, getOpenPending,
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
  emit(`Checking ${doc.shortName}'s availability on ${dayLabel(p.slot.date)} at ${p.slot.time}…`);
  const check = await checkSlot(p.doctorId, p.slot, p.appointment ? { ignoreAppointmentId: p.appointment.id } : undefined);

  if (!check.ok) {
    const { reply, offers } = await explainProblem(check, p.doctorId, p.slot, lang, emit);
    return finish(user, { reply, offers: offersFrom(offers), tone: "warn" }, offers.length
      ? { action: p.action, doctorId: p.doctorId, appointmentId: p.appointment?.id, offers, reason: p.reason }
      : null);
  }

  emit("Preparing your confirmation…");
  if (p.action === "reschedule" && p.appointment) {
    const from = { date: p.appointment.date, time: p.appointment.time };
    const pendingId = await createPending(user.id, { type: "reschedule", appointmentId: p.appointment.id, doctorId: p.doctorId, from, to: p.slot });
    const reply = t(lang,
      `${p.slot.time} on ${formatSlotShort(p.slot).replace(` ${p.slot.time}`, "")} is free. Move your appointment with ${doc.name} from ${formatSlot(from)} to ${formatSlot(p.slot)}? Nothing changes until you press Confirm.`,
      `${formatSlot(p.slot)} khaali hai. Kya ${doc.name} wali appointment ${formatSlot(from)} se ${formatSlot(p.slot)} par shift kar doon? Confirm dabane tak kuch nahi badlega.`);
    return finish(user, { reply, card: cardFor(pendingId, { type: "reschedule", appointmentId: p.appointment.id, doctorId: p.doctorId, from, to: p.slot }) }, null);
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

export async function handleMessage(user: User, message: string, emit: Emit): Promise<ChatOutcome> {
  await saveChatMessage(user.id, { role: "user", content: message });
  const [appts, history, ctx] = await Promise.all([getMyAppointments(user.id), getChatHistory(user.id, 12), readCtx(user.id)]);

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
  const intent = result.intent;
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
        : t(lang, `${doc.name} is fully booked on ${dayLabel(intent.date)}.`, `${dayLabel(intent.date)} ko ${doc.name} fully booked hain.`);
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
            : t(lang, `${doc.name} is fully booked on ${dayLabel(intent.date)}. Try another day?`, `${dayLabel(intent.date)} ko ${doc.name} fully booked hain. Koi aur din?`),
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
        return finish(user, { reply: t(lang, `To which day should I move your ${formatSlot({ date: appt.date, time: appt.time })} appointment?`, `${formatSlot({ date: appt.date, time: appt.time })} wali appointment kis din shift karoon?`), source }, undefined);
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

    case "confirm": {
      const pending = await getOpenPending(user.id);
      if (!pending)
        return finish(user, { reply: t(lang, "There's nothing waiting for confirmation. What would you like to do?", "Abhi confirm karne ke liye kuch nahi. Kya karna hai?"), source }, undefined);
      return { ...(await applyDecision(user, pending.id, "confirm", lang, emit)), source };
    }

    case "decline": {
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
  const ctx = await readCtx(user.id);
  if (!ctx) return finish(user, { reply: "That offer has expired. Please ask again, e.g. \"Book Dr. Nadia on Friday\".", tone: "warn" }, undefined);
  const appts = await getMyAppointments(user.id);
  const appointment = ctx.appointmentId ? appts.find((a) => a.id === ctx.appointmentId) : undefined;
  return proposeSlot(user, "en", emit, { action: ctx.action, doctorId: ctx.doctorId, slot, appointment, reason: ctx.reason });
}

/** Confirm / Cancel from a button or a typed "yes"/"no". The only path that changes data. */
export async function applyDecision(user: User, pendingId: number, decision: "confirm" | "cancel", lang: Lang, emit: Emit): Promise<ChatOutcome> {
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
  return finish(user, { reply: res.message + (offers.length ? t(lang, "\nHere are the nearest free slots:", "\nQareebi khaali slots:") : ""), offers: offersFrom(offers), tone: "warn" }, ctx);
}

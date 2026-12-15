// Everything that reads or changes bookings. The AI never calls the database: the app calls
// these with the patient id from the login session.
import bcrypt from "bcryptjs";
import { CLINIC_NOW_TIME, CLINIC_TODAY } from "../config";
import type {
  Appointment, ChangeLogEntry, ChatMessage, DoctorId, PendingAction, Role, Slot, SlotCheck, SlotProblem, User,
} from "../types";
import { query, seedAppointments, transaction, type Query } from "./db";
import { getDoctor } from "./doctors";
import { addDays, allSlotsFor, checkSlotRules, formatSlot, toMinutes } from "./rules";
import { closeWaitlistFor, offerFreedSlot } from "./waitlist";

const rulesNow = (doctorId: DoctorId, slot: Slot) => checkSlotRules(doctorId, slot, CLINIC_TODAY, CLINIC_NOW_TIME);

// Never says who holds the slot: that would leak another patient's booking.
const takenMessage = (doctorId: DoctorId, slot: Slot) =>
  `${getDoctor(doctorId).name} is already booked on ${formatSlot(slot)}.`;

// ---------- Availability ----------

async function bookedTimes(doctorId: DoctorId, date: string, ignoreId = 0): Promise<Set<string>> {
  const rows = await query<{ time: string }>(
    `SELECT time FROM appointments WHERE doctor_id=$1 AND date=$2 AND status='BOOKED' AND id<>$3`,
    [doctorId, date, ignoreId]);
  return new Set(rows.map((r) => r.time));
}

export async function checkSlot(
  doctorId: DoctorId, slot: Slot, opts?: { ignoreAppointmentId?: number },
): Promise<SlotCheck> {
  const check = rulesNow(doctorId, slot);
  if (!check.ok) return check;
  const taken = await bookedTimes(doctorId, slot.date, opts?.ignoreAppointmentId);
  return taken.has(slot.time)
    ? { ok: false, problem: "ALREADY_BOOKED", message: takenMessage(doctorId, slot) }
    : check;
}

export async function getAvailableSlots(doctorId: DoctorId, date: string): Promise<string[]> {
  const taken = await bookedTimes(doctorId, date);
  return allSlotsFor(doctorId, date).filter((time) => !taken.has(time) && rulesNow(doctorId, { date, time }).ok);
}

/** The next days this doctor works, after fromDate (never before today). */
export async function nextWorkingDays(doctorId: DoctorId, fromDate: string, count = 3): Promise<string[]> {
  const days: string[] = [];
  let date = fromDate < CLINIC_TODAY ? CLINIC_TODAY : addDays(fromDate, 1);
  // 60-day limit so a bad doctor id or date can never loop forever.
  for (let i = 0; i < 60 && days.length < count; i++, date = addDays(date, 1)) {
    if (allSlotsFor(doctorId, date).length > 0) days.push(date);
  }
  return days;
}

/** Free slots closest to what was asked: same day first, then the following working days. */
export async function nearestFreeSlots(doctorId: DoctorId, near: Slot, count = 3): Promise<Slot[]> {
  const distance = (time: string) => Math.abs(toMinutes(time) - toMinutes(near.time));
  const days = [near.date, ...(await nextWorkingDays(doctorId, near.date, 10))];
  const found: Slot[] = [];
  for (const date of days) {
    const times = await getAvailableSlots(doctorId, date);
    times.sort((a, b) => distance(a) - distance(b) || a.localeCompare(b));
    found.push(...times.map((time) => ({ date, time })));
    if (found.length >= count) break;
  }
  return found.slice(0, count);
}

// ---------- Appointments and change log ----------

interface AppointmentRow {
  id: number; doctor_id: DoctorId; patient_id: number; patient_name: string;
  date: string; time: string; status: Appointment["status"]; reason: string | null;
}

const toAppointment = (r: AppointmentRow): Appointment => ({
  id: r.id, doctorId: r.doctor_id, patientId: r.patient_id, patientName: r.patient_name,
  date: r.date, time: r.time, status: r.status, reason: r.reason,
});

const SELECT_APPOINTMENTS =
  `SELECT a.*, u.name AS patient_name FROM appointments a JOIN users u ON u.id = a.patient_id`;

export async function getMyAppointments(patientId: number): Promise<Appointment[]> {
  const rows = await query<AppointmentRow>(
    `${SELECT_APPOINTMENTS} WHERE a.patient_id=$1 AND a.status='BOOKED' ORDER BY a.date, a.time`, [patientId]);
  return rows.map(toAppointment);
}

/** For reception only: the app must check the role before calling this. */
export async function getAllAppointments(filter: { doctorId?: DoctorId; date?: string } = {}): Promise<Appointment[]> {
  const rows = await query<AppointmentRow>(
    `${SELECT_APPOINTMENTS}
     WHERE ($1::text IS NULL OR a.doctor_id=$1) AND ($2::text IS NULL OR a.date=$2)
     ORDER BY a.date, a.time, a.id`,
    [filter.doctorId ?? null, filter.date ?? null]);
  return rows.map(toAppointment);
}

export async function getChangeLog(limit = 50): Promise<ChangeLogEntry[]> {
  const rows = await query<{
    id: number; appointment_id: number; action: ChangeLogEntry["action"];
    old_date: string | null; old_time: string | null; new_date: string | null; new_time: string | null;
    doctor_id: DoctorId; patient_name: string; changed_by: string; at: Date;
  }>(
    `SELECT c.*, u.name AS patient_name FROM change_log c JOIN users u ON u.id = c.patient_id
     ORDER BY c.id DESC LIMIT $1`, [limit]);
  const slot = (date: string | null, time: string | null) => (date && time ? { date, time } : null);
  return rows.map((r) => ({
    id: r.id, appointmentId: r.appointment_id, action: r.action,
    oldSlot: slot(r.old_date, r.old_time), newSlot: slot(r.new_date, r.new_time),
    doctorId: r.doctor_id, patientName: r.patient_name, by: r.changed_by,
    at: new Date(r.at).toISOString(),
  }));
}

// ---------- Pending actions: nothing changes until the patient presses Confirm ----------

export async function createPending(patientId: number, action: PendingAction): Promise<number> {
  return transaction(async (q) => {
    // Only the newest card can be confirmed, so an old "yes" cannot apply an old request.
    await q(`UPDATE pending_actions SET status='CANCELLED' WHERE patient_id=$1 AND status='OPEN'`, [patientId]);
    const [row] = await q<{ id: number }>(
      `INSERT INTO pending_actions (patient_id, action) VALUES ($1,$2) RETURNING id`,
      [patientId, JSON.stringify(action)]);
    return row.id;
  });
}

export async function getOpenPending(patientId: number): Promise<{ id: number; action: PendingAction } | null> {
  const [row] = await query<{ id: number; action: string }>(
    `SELECT id, action FROM pending_actions WHERE patient_id=$1 AND status='OPEN' ORDER BY id DESC LIMIT 1`,
    [patientId]);
  return row ? { id: row.id, action: JSON.parse(row.action) as PendingAction } : null;
}

export async function declinePending(patientId: number, pendingId: number): Promise<void> {
  await query(`UPDATE pending_actions SET status='DECLINED' WHERE id=$1 AND patient_id=$2 AND status='OPEN'`,
    [pendingId, patientId]);
}

type Failure = { ok: false; problem: SlotProblem | "NOT_FOUND"; message: string; alternatives?: Slot[] };
type ConfirmResult = { ok: true; appointment: Appointment; message: string } | Failure;

const notFound: Failure = {
  ok: false, problem: "NOT_FOUND",
  message: "That request is no longer available. Please tell me again what you would like to change.",
};

export async function confirmPending(patientId: number, pendingId: number): Promise<ConfirmResult> {
  let action: PendingAction | undefined;
  let result: ConfirmResult;
  try {
    result = await transaction(async (q) => {
      // Claim the card first: wrong patient, or a second click on Confirm, finds nothing.
      const [pending] = await q<{ action: string }>(
        `UPDATE pending_actions SET status='CONFIRMED'
         WHERE id=$1 AND patient_id=$2 AND status='OPEN' RETURNING action`, [pendingId, patientId]);
      if (!pending) return notFound;
      action = JSON.parse(pending.action) as PendingAction;
      return applyAction(q, patientId, action);
    });
  } catch (error) {
    // 23505 = unique index violation: someone else got the slot first. The transaction rolled back.
    if ((error as { code?: string }).code !== "23505" || !action || action.type === "cancel") throw error;
    await declinePending(patientId, pendingId);
    const slot = action.type === "book" ? action.slot : action.to;
    result = { ok: false, problem: "ALREADY_BOOKED", message: takenMessage(targetDoctor(action), slot) };
  }

  // Offer other times. Done after the transaction because these use their own queries.
  if (!result.ok && result.problem !== "NOT_FOUND" && action && action.type !== "cancel") {
    const wanted = action.type === "book" ? action.slot : action.to;
    result = { ...result, alternatives: await nearestFreeSlots(targetDoctor(action), wanted) };
  }
  return result;
}

/** The doctor the appointment ends up with (a reschedule may also switch doctor). */
function targetDoctor(action: PendingAction): DoctorId {
  return action.type === "reschedule" ? (action.toDoctorId ?? action.doctorId) : action.doctorId;
}

async function applyAction(q: Query, patientId: number, action: PendingAction): Promise<ConfirmResult> {
  if (action.type === "book") {
    const check = rulesNow(action.doctorId, action.slot);
    if (!check.ok) return check;
    const [{ id }] = await q<{ id: number }>(
      `INSERT INTO appointments (doctor_id, patient_id, date, time, reason) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [action.doctorId, patientId, action.slot.date, action.slot.time, action.reason ?? null]);
    await logChange(q, id, "BOOKED", null, action.slot, action.doctorId, patientId);
    await closeWaitlistFor(q, patientId, action.doctorId, action.slot.date); // they got a slot that day
    return done(q, id, `Booked: ${getDoctor(action.doctorId).name}, ${formatSlot(action.slot)}.`);
  }

  // Reschedule and cancel: the appointment must belong to this patient and still be where the card said.
  const [current] = await q<AppointmentRow>(
    `SELECT * FROM appointments WHERE id=$1 AND patient_id=$2 AND status='BOOKED' FOR UPDATE`,
    [action.appointmentId, patientId]);
  const shown = action.type === "reschedule" ? action.from : action.slot;
  if (!current || current.doctor_id !== action.doctorId || current.date !== shown.date || current.time !== shown.time) {
    return notFound;
  }
  const name = getDoctor(current.doctor_id).name;

  if (action.type === "cancel") {
    await q(`UPDATE appointments SET status='CANCELLED' WHERE id=$1`, [current.id]);
    await logChange(q, current.id, "CANCELLED", shown, null, current.doctor_id, patientId);
    await offerFreedSlot(q, current.doctor_id, shown, patientId); // first patient on the waitlist hears about it
    return done(q, current.id, `Cancelled your appointment with ${name} on ${formatSlot(shown)}.`);
  }

  const target = action.toDoctorId ?? current.doctor_id;
  const check = rulesNow(target, action.to);
  if (!check.ok) return check;
  // Moving the same row frees the old slot and takes the new one in a single step.
  // If the new doctor's slot is taken, the unique index throws 23505 and everything rolls back.
  await q(`UPDATE appointments SET doctor_id=$1, date=$2, time=$3 WHERE id=$4`, [target, action.to.date, action.to.time, current.id]);
  await logChange(q, current.id, "RESCHEDULED", shown, action.to, target, patientId);
  await offerFreedSlot(q, current.doctor_id, shown, patientId); // the old slot is free now
  await closeWaitlistFor(q, patientId, target, action.to.date);
  if (target !== current.doctor_id)
    return done(q, current.id, `Moved your appointment from ${name}, ${formatSlot(shown)}, to ${getDoctor(target).name}, ${formatSlot(action.to)}.`);
  return done(q, current.id, `Moved your appointment with ${name} from ${formatSlot(shown)} to ${formatSlot(action.to)}.`);
}

async function logChange(
  q: Query, appointmentId: number, action: ChangeLogEntry["action"],
  from: Slot | null, to: Slot | null, doctorId: DoctorId, patientId: number,
) {
  await q(
    `INSERT INTO change_log
       (appointment_id, action, old_date, old_time, new_date, new_time, doctor_id, patient_id, changed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'patient')`,
    [appointmentId, action, from?.date ?? null, from?.time ?? null, to?.date ?? null, to?.time ?? null, doctorId, patientId]);
}

async function done(q: Query, appointmentId: number, message: string): Promise<ConfirmResult> {
  const [row] = await q<AppointmentRow>(`${SELECT_APPOINTMENTS} WHERE a.id=$1`, [appointmentId]);
  return { ok: true, appointment: toAppointment(row), message };
}

// ---------- Chat memory ----------

export async function saveChatMessage(patientId: number, msg: ChatMessage): Promise<void> {
  await query(`INSERT INTO chat_messages (patient_id, role, content) VALUES ($1,$2,$3)`,
    [patientId, msg.role, msg.content]);
}

export async function getChatHistory(patientId: number, limit = 20): Promise<ChatMessage[]> {
  const rows = await query<{ role: ChatMessage["role"]; content: string; at: Date }>(
    `SELECT role, content, at FROM chat_messages WHERE patient_id=$1 ORDER BY id DESC LIMIT $2`,
    [patientId, limit]);
  return rows.reverse().map((r) => ({ role: r.role, content: r.content, at: new Date(r.at).toISOString() }));
}

// ---------- Reception ----------

export async function resetDemoData(): Promise<void> {
  await transaction(async (q) => {
    // Fixed table names, not user input. Waitlist, its open question and running-late notices go too.
    const tables = ["pending_actions", "chat_messages", "change_log", "waitlist", "waitlist_ask", "doctor_delay", "appointments"];
    for (const table of tables) {
      await q(`DELETE FROM ${table}`); // fixed table names, not user input
    }
    await seedAppointments(q);
  });
}

// ---------- Login ----------

interface UserRow {
  id: number; email: string; name: string; role: Role; doctor_id: DoctorId | null; password_hash: string;
}

// The password hash never leaves this file.
const toUser = (r: UserRow): User => ({ id: r.id, email: r.email, name: r.name, role: r.role, doctorId: r.doctor_id });

export async function verifyLogin(email: string, password: string): Promise<User | null> {
  const [row] = await query<UserRow>(`SELECT * FROM users WHERE email=$1`, [email.trim().toLowerCase()]);
  return row && (await bcrypt.compare(password, row.password_hash)) ? toUser(row) : null;
}

export async function getUserById(id: number): Promise<User | null> {
  const [row] = await query<UserRow>(`SELECT * FROM users WHERE id=$1`, [id]);
  return row ? toUser(row) : null;
}

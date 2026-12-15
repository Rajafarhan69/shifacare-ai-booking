// Waitlist: a patient asks to be told when a slot with a doctor on a day frees up.
// When a booking is cancelled or moved away, the first WAITING patient for that doctor and date
// (and time, if they named one) gets a notice. The notice only offers the slot: nothing is booked
// until they ask for it and press Confirm, like any other booking.
import { CLINIC_NOW_TIME, CLINIC_TODAY } from "../config";
import type { DoctorId, Slot } from "../types";
import { query, transaction, type Query } from "./db";
import { getDoctor } from "./doctors";
import { checkSlotRules, formatSlot } from "./rules";

export interface Notice {
  id: number;
  text: string;
  offer?: { doctorId: DoctorId; date: string; time: string };
}

export type JoinResult =
  | { ok: true; id: number; already: boolean }
  | { ok: false; message: string };

/** Puts the patient in line. Repeating the same request does not add a second entry. */
export async function joinWaitlist(patientId: number, doctorId: DoctorId, date: string, time?: string | null): Promise<JoinResult> {
  // The day must be one the doctor works and not in the past; a named time must be a real slot.
  const probe = checkSlotRules(doctorId, { date, time: time ?? getDoctor(doctorId).start }, CLINIC_TODAY, CLINIC_NOW_TIME);
  const pastDayOnly = !time && !probe.ok && probe.problem === "IN_PAST" && date === CLINIC_TODAY;
  if (!probe.ok && !pastDayOnly) return { ok: false, message: probe.message };

  return transaction(async (q) => {
    const [same] = await q<{ id: number }>(
      `SELECT id FROM waitlist WHERE patient_id=$1 AND doctor_id=$2 AND date=$3 AND time IS NOT DISTINCT FROM $4
         AND status IN ('WAITING','OFFERED')`, [patientId, doctorId, date, time ?? null]);
    if (same) return { ok: true, id: same.id, already: true };
    const [row] = await q<{ id: number }>(
      `INSERT INTO waitlist (patient_id, doctor_id, date, time) VALUES ($1,$2,$3,$4) RETURNING id`,
      [patientId, doctorId, date, time ?? null]);
    return { ok: true, id: row.id, already: false };
  });
}

/**
 * Called inside the cancel/reschedule transaction with the slot that just became free.
 * Gives it to the first patient in line (oldest request), never to the patient who freed it.
 */
export async function offerFreedSlot(q: Query, doctorId: DoctorId, slot: Slot, freedBy: number): Promise<void> {
  await q(
    `UPDATE waitlist SET status='OFFERED', offered_time=$3
     WHERE id = (SELECT id FROM waitlist
                 WHERE doctor_id=$1 AND date=$2 AND (time IS NULL OR time=$3) AND status='WAITING' AND patient_id<>$4
                 ORDER BY created_at, id LIMIT 1)`,
    [doctorId, slot.date, slot.time, freedBy]);
}

/** Called when the patient books (or moves to) a slot: their waitlist entries for that doctor/day are done. */
export async function closeWaitlistFor(q: Query, patientId: number, doctorId: DoctorId, date: string): Promise<void> {
  await q(`UPDATE waitlist SET status='DONE' WHERE patient_id=$1 AND doctor_id=$2 AND date=$3 AND status IN ('WAITING','OFFERED')`,
    [patientId, doctorId, date]);
}

/**
 * The patient's open notices. A slot that was taken again before they saw it goes back to WAITING
 * (they keep their place in line), so a notice never offers a slot that isn't free.
 */
export async function getNotices(patientId: number): Promise<Notice[]> {
  const rows = await query<{ id: number; doctor_id: DoctorId; date: string; offered_time: string }>(
    `SELECT id, doctor_id, date, offered_time FROM waitlist WHERE patient_id=$1 AND status='OFFERED' ORDER BY id`, [patientId]);
  const notices: Notice[] = [];
  for (const r of rows) {
    const slot = { date: r.date, time: r.offered_time };
    const [taken] = await query(
      `SELECT 1 FROM appointments WHERE doctor_id=$1 AND date=$2 AND time=$3 AND status='BOOKED'`, [r.doctor_id, r.date, r.offered_time]);
    if (taken || !checkSlotRules(r.doctor_id, slot, CLINIC_TODAY, CLINIC_NOW_TIME).ok) {
      await query(`UPDATE waitlist SET status='WAITING', offered_time=NULL WHERE id=$1`, [r.id]);
      continue;
    }
    notices.push({
      id: r.id,
      text: `Good news: a slot with ${getDoctor(r.doctor_id).name} just opened up on ${formatSlot(slot)}. `
        + "Would you like it? Nothing is booked until you confirm.",
      offer: { doctorId: r.doctor_id, date: r.date, time: r.offered_time },
    });
  }
  return notices;
}

/** "No thanks": the notice goes away and the patient leaves this waitlist entry. */
export async function dismissNotice(patientId: number, noticeId: number): Promise<boolean> {
  const rows = await query(`UPDATE waitlist SET status='DONE' WHERE id=$1 AND patient_id=$2 AND status<>'DONE' RETURNING id`,
    [noticeId, patientId]);
  return rows.length > 0;
}

// ---------- "Shall I put you on the waitlist?" asked in the last reply ----------

export async function setWaitlistAsk(patientId: number, doctorId: DoctorId, date: string, time?: string | null): Promise<void> {
  await query(
    `INSERT INTO waitlist_ask (patient_id, doctor_id, date, time) VALUES ($1,$2,$3,$4)
     ON CONFLICT (patient_id) DO UPDATE SET doctor_id=EXCLUDED.doctor_id, date=EXCLUDED.date, time=EXCLUDED.time`,
    [patientId, doctorId, date, time ?? null]);
}

/** Reads and forgets the question: it only applies to the very next message. */
export async function takeWaitlistAsk(patientId: number): Promise<{ doctorId: DoctorId; date: string; time: string | null } | null> {
  const [row] = await query<{ doctor_id: DoctorId; date: string; time: string | null }>(
    `DELETE FROM waitlist_ask WHERE patient_id=$1 RETURNING doctor_id, date, time`, [patientId]);
  return row ? { doctorId: row.doctor_id, date: row.date, time: row.time } : null;
}

// The clinic's day at a glance: who is in, running-late notices, and reception numbers.
// Everything uses CLINIC_TODAY, never the server clock.
import { CLINIC_TODAY } from "../config";
import type { DoctorId } from "../types";
import { query } from "./db";
import { DOCTORS, getDoctor } from "./doctors";
import { getAvailableSlots } from "./engine";
import { allSlotsFor, weekdayOf } from "./rules";

export const MAX_DELAY_MINUTES = 240;

/** Reception: "Dr. Nadia is running 15 min late today". 0 clears it. */
export async function setDoctorDelay(doctorId: DoctorId, minutes: number, date = CLINIC_TODAY): Promise<void> {
  getDoctor(doctorId); // throws for an unknown doctor
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_DELAY_MINUTES)
    throw new RangeError(`minutes must be a whole number from 0 to ${MAX_DELAY_MINUTES}`);
  if (minutes === 0) {
    await query(`DELETE FROM doctor_delay WHERE doctor_id=$1 AND date=$2`, [doctorId, date]);
    return;
  }
  await query(
    `INSERT INTO doctor_delay (doctor_id, date, minutes) VALUES ($1,$2,$3)
     ON CONFLICT (doctor_id, date) DO UPDATE SET minutes=EXCLUDED.minutes`, [doctorId, date, minutes]);
}

export async function getDoctorDelay(doctorId: DoctorId, date = CLINIC_TODAY): Promise<number> {
  const [row] = await query<{ minutes: number }>(`SELECT minutes FROM doctor_delay WHERE doctor_id=$1 AND date=$2`, [doctorId, date]);
  return row?.minutes ?? 0;
}

export interface DoctorToday {
  doctorId: DoctorId;
  name: string;
  speciality: string;
  inToday: boolean;
  start: string;
  end: string;
  freeToday: number;
  delayMinutes: number;
}

/** Public: no patient data, only who works today, hours, free slot count and delay. */
export async function clinicToday(): Promise<DoctorToday[]> {
  const day = weekdayOf(CLINIC_TODAY);
  return Promise.all(DOCTORS.map(async (d) => {
    const inToday = d.days.includes(day);
    return {
      doctorId: d.id, name: d.name, speciality: d.speciality, inToday, start: d.start, end: d.end,
      freeToday: inToday ? (await getAvailableSlots(d.id, CLINIC_TODAY)).length : 0,
      delayMinutes: inToday ? await getDoctorDelay(d.id) : 0,
    };
  }));
}

export interface Insights {
  byDoctor: { doctorId: DoctorId; booked: number }[];
  byHour: { time: string; booked: number }[];
  cancelledToday: number;
  waitlistCount: number;
}

/**
 * Reception numbers from real data:
 *  byDoctor / byHour: upcoming BOOKED appointments (from the clinic date on), every slot time shown, even at 0
 *  cancelledToday:    cancellations logged today (Asia/Karachi), from the change log
 *  waitlistCount:     patients still waiting or with an open offer
 */
export async function getInsights(): Promise<Insights> {
  const booked = await query<{ doctor_id: DoctorId; time: string; n: number }>(
    `SELECT doctor_id, time, COUNT(*)::int AS n FROM appointments
     WHERE status='BOOKED' AND date >= $1 GROUP BY doctor_id, time`, [CLINIC_TODAY]);
  const byDoctor = DOCTORS.map((d) => ({
    doctorId: d.id, booked: booked.filter((r) => r.doctor_id === d.id).reduce((s, r) => s + r.n, 0),
  }));
  // Every slot time any doctor offers (10:00 ... 17:30), from the timetable on a normal week.
  const times = new Set<string>();
  for (const d of DOCTORS) for (const date of ["2026-12-14", "2026-12-15"]) allSlotsFor(d.id, date).forEach((t) => times.add(t));
  booked.forEach((r) => times.add(r.time));
  const byHour = [...times].sort().map((time) => ({
    time, booked: booked.filter((r) => r.time === time).reduce((s, r) => s + r.n, 0),
  }));
  const [{ n: cancelledToday }] = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM change_log
     WHERE action='CANCELLED' AND (at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date`);
  const [{ n: waitlistCount }] = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM waitlist WHERE status IN ('WAITING','OFFERED')`);
  return { byDoctor, byHour, cancelledToday, waitlistCount };
}

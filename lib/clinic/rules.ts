// Pure booking rules: no database, no clock. "today" and "now" are passed in so tests are exact.
import type { Doctor, DoctorId, Slot, SlotCheck, SlotProblem } from "../types";
import { DOCTORS } from "./doctors";

export const SLOT_MINUTES = 30;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Dates are handled in UTC only so the server's timezone can never shift the weekday.
const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
export const weekdayOf = (date: string) => toUtc(date).getUTCDay();

export function addDays(date: string, n: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// Rejects things like "2026-02-30", which JavaScript would silently roll into March.
const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUtc(s).getTime()) && addDays(s, 0) === s;
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

// ["Monday","Wednesday","Friday"] -> "Monday, Wednesday and Friday"
const listDays = (days: number[]) => {
  const names = days.map((d) => WEEKDAYS[d]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
};
const workingHours = (d: Doctor) => `${listDays(d.days)}, ${d.start}-${d.end}`;

const fail = (problem: SlotProblem, message: string): SlotCheck => ({ ok: false, problem, message });

export function checkSlotRules(doctorId: DoctorId, slot: Slot, today: string, nowTime: string): SlotCheck {
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return fail("UNKNOWN_DOCTOR", "We do not have that doctor at this clinic.");
  if (!isDate(slot.date) || !isTime(slot.time)) return fail("NOT_ON_SLOT", "That is not a valid date and time.");

  const day = weekdayOf(slot.date);
  if (day === 0 || day === 6) {
    return fail("CLOSED_WEEKEND", `The clinic is closed on ${WEEKDAYS[day]}s. ${doctor.name} works ${workingHours(doctor)}.`);
  }
  if (!doctor.days.includes(day)) {
    return fail("DOCTOR_OFF_DAY", `${doctor.name} does not work on ${WEEKDAYS[day]}s. ${doctor.shortName} works ${workingHours(doctor)}.`);
  }

  const min = toMinutes(slot.time);
  const last = toTime(toMinutes(doctor.end) - SLOT_MINUTES);
  if (min < toMinutes(doctor.start) || min >= toMinutes(doctor.end)) {
    return fail("OUTSIDE_HOURS", `${doctor.name} sees patients from ${doctor.start} to ${doctor.end}; the last appointment starts at ${last}.`);
  }
  if ((min - toMinutes(doctor.start)) % SLOT_MINUTES !== 0) {
    return fail("NOT_ON_SLOT", "Appointments start on the hour or half hour, for example 11:00 or 11:30.");
  }
  if (slot.date < today || (slot.date === today && slot.time < nowTime)) {
    return fail("IN_PAST", "That time has already passed. Please choose a later one.");
  }
  return { ok: true };
}

/** Every slot the doctor offers that day, booked or not. */
export function allSlotsFor(doctorId: DoctorId, date: string): string[] {
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor || !isDate(date) || !doctor.days.includes(weekdayOf(date))) return [];
  const slots: string[] = [];
  for (let m = toMinutes(doctor.start); m + SLOT_MINUTES <= toMinutes(doctor.end); m += SLOT_MINUTES) {
    slots.push(toTime(m));
  }
  return slots;
}

/** "Friday 18 December 2026 at 11:00" */
export function formatSlot(slot: Slot): string {
  const d = toUtc(slot.date);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} at ${slot.time}`;
}

/** "Fri 18 Dec 11:00" */
export function formatSlotShort(slot: Slot): string {
  const d = toUtc(slot.date);
  return `${WEEKDAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${slot.time}`;
}

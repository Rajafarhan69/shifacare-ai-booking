// Public, patient-free facts about the clinic for the marketing pages (timetable only, no bookings).
import { DOCTORS } from "./clinic/doctors";
import { CLINIC_TODAY } from "./config";

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Weekday (0=Sun) of a YYYY-MM-DD date, without using the real clock. */
export function weekday(date: string) {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

export function clinicToday() {
  const wd = weekday(CLINIC_TODAY);
  const label = new Date(CLINIC_TODAY + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return {
    date: CLINIC_TODAY, label,
    doctors: DOCTORS.map((d) => {
      const inToday = d.days.includes(wd);
      // Next working day name, for "off today · back Wed".
      let back = "";
      for (let i = 1; i <= 7 && !inToday; i++) if (d.days.includes((wd + i) % 7)) { back = DAY_SHORT[(wd + i) % 7]; break; }
      return { id: d.id, name: d.name, shortName: d.shortName, speciality: d.speciality, days: d.days.map((x) => DAY_SHORT[x]), start: d.start, end: d.end, inToday, back };
    }),
  };
}

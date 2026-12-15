"use client";
// Appointment slip actions: add to calendar (.ics made in the browser) and share on WhatsApp (a share link, no API).
import type { Appointment } from "@/lib/types";

const NAMES: Record<string, string> = { nadia: "Dr. Nadia Rehman (General Physician)", kashif: "Dr. Kashif Mir (Dentist)", amna: "Dr. Amna Farooq (Paediatrician)" };

function label(a: Appointment) {
  const d = new Date(a.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return `${d}, ${a.time}`;
}

/** Times are clinic-local (Pakistan, UTC+5, no daylight saving), so convert to UTC for the calendar file. */
function icsTime(date: string, time: string, addMin = 0) {
  const [h, m] = time.split(":").map(Number);
  const t = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), h - 5, m + addMin));
  return t.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
}

function downloadIcs(a: Appointment) {
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ShifaCare//Booking//EN", "BEGIN:VEVENT",
    `UID:shifacare-${a.id}-${a.date}-${a.time.replace(":", "")}@shifacare`, `DTSTAMP:${icsTime(a.date, a.time)}`,
    `DTSTART:${icsTime(a.date, a.time)}`, `DTEND:${icsTime(a.date, a.time, 30)}`,
    `SUMMARY:ShifaCare: ${NAMES[a.doctorId] ?? a.doctorId}`, "LOCATION:ShifaCare Family Clinic, Islamabad",
    "DESCRIPTION:Please arrive 10 minutes early. To move or cancel, just ask Sehat.",
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:ShifaCare appointment in 1 hour", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url; link.download = `shifacare-${a.date}-${a.time.replace(":", "")}.ics`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SlipActions({ a }: { a: Appointment }) {
  const msg = `My ShifaCare appointment: ${NAMES[a.doctorId] ?? a.doctorId}, ${label(a)}. ShifaCare Family Clinic, Islamabad.`;
  return (
    <div className="slip-acts">
      <button type="button" onClick={() => downloadIcs(a)}>📅 Add to calendar</button>
      <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
    </div>
  );
}

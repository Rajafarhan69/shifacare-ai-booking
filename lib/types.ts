// Shared types for all three agents. Owned by agent A. Do not edit in B/C branches; ask A.

export type DoctorId = "nadia" | "kashif" | "amna";

export interface Doctor {
  id: DoctorId;
  name: string;          // "Dr. Nadia Rehman"
  shortName: string;     // "Dr. Nadia"
  speciality: string;    // "General Physician"
  keywords: string[];    // words that mean this doctor: ["general", "physician", "gp", ...]
  days: number[];        // JS weekday numbers: 0=Sun ... 6=Sat
  start: string;         // "10:00"
  end: string;           // "13:00" (last bookable slot = end - 30 min)
}

export type Role = "patient" | "reception" | "doctor";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  doctorId?: DoctorId | null;
}

/** Dates are "YYYY-MM-DD", times "HH:mm", both clinic-local (Asia/Karachi). No Date objects across boundaries. */
export interface Slot { date: string; time: string; }

export type AppointmentStatus = "BOOKED" | "CANCELLED";

export interface Appointment {
  id: number;
  doctorId: DoctorId;
  patientId: number;
  patientName: string;  // only ever sent to reception, or to the same patient
  date: string;
  time: string;
  status: AppointmentStatus;
  reason?: string | null;
}

export interface ChangeLogEntry {
  id: number;
  appointmentId: number;
  action: "BOOKED" | "RESCHEDULED" | "CANCELLED";
  oldSlot: Slot | null;
  newSlot: Slot | null;
  doctorId: DoctorId;
  patientName: string;
  by: string;           // "patient" | "reception"
  at: string;           // ISO timestamp
}

export type SlotProblem =
  | "CLOSED_WEEKEND"
  | "DOCTOR_OFF_DAY"
  | "OUTSIDE_HOURS"
  | "NOT_ON_SLOT"
  | "IN_PAST"
  | "ALREADY_BOOKED"
  | "UNKNOWN_DOCTOR";

export type SlotCheck = { ok: true } | { ok: false; problem: SlotProblem; message: string };

/** A change waiting for the patient's Confirm. Stored in the DB, never applied before confirm. */
export type PendingAction =
  | { type: "book"; doctorId: DoctorId; slot: Slot; reason?: string }
  // toDoctorId is set when the patient also switches doctor ("change my doctor to Dr. Amna").
  | { type: "reschedule"; appointmentId: number; doctorId: DoctorId; from: Slot; to: Slot; toDoctorId?: DoctorId }
  | { type: "cancel"; appointmentId: number; doctorId: DoctorId; slot: Slot };

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  at?: string;
}

/** What the AI layer (agent C) returns. It never books anything itself. */
export type Intent =
  | { kind: "book"; doctorId?: DoctorId; date?: string; time?: string; reason?: string }
  | { kind: "reschedule"; appointmentId?: number; date?: string; time?: string | "same" }
  | { kind: "cancel"; appointmentId?: number }
  | { kind: "list_my_appointments" }
  | { kind: "availability"; doctorId?: DoctorId; date?: string }
  | { kind: "suggest_doctor"; doctorId: DoctorId; reason: string } // "which doctor for my son's fever?"
  | { kind: "waitlist"; doctorId?: DoctorId; date?: string; time?: string } // "tell me if 11:00 frees up"
  | { kind: "confirm" }                         // "yes", "haan", "theek hai"
  | { kind: "decline" }                         // "no", "nahi", "leave it"
  | { kind: "pick_slot"; date?: string; time: string } // "11:30 is fine" after we offered slots
  | { kind: "emergency" }
  | { kind: "privacy_refusal" }
  | { kind: "smalltalk"; reply: string }
  | { kind: "unclear"; question: string };

export interface InterpretInput {
  message: string;
  history: ChatMessage[];           // last ~10 messages, oldest first
  today: string;                    // CLINIC_TODAY
  myAppointments: Appointment[];    // ONLY the logged-in patient's BOOKED appointments
  doctors: Doctor[];
  lastOffer?: Slot[];               // slots we offered in the previous assistant turn (for "11:30 is fine")
}

export interface InterpretResult {
  intent: Intent;
  lang: "en" | "roman_ur";          // reply in the patient's language
  source: "gemini" | "openrouter" | "groq" | "offline";
}

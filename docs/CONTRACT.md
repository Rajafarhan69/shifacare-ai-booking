# Interface contract: ShifaCare AI Booking Assistant

Types live in `lib/types.ts` and config in `lib/config.ts` (agent A owns both; import them, don't edit them).
Dates are `"YYYY-MM-DD"` strings and times `"HH:mm"`, clinic-local. Today = `CLINIC_TODAY` from `lib/config.ts`, never `new Date()`.

## Agent B: `lib/clinic/` (backend, database, booking rules)

Files: `lib/clinic/doctors.ts`, `lib/clinic/db.ts`, `lib/clinic/rules.ts`, `lib/clinic/engine.ts`, `lib/clinic/index.ts` (re-exports everything below).
Tests: `tests/clinic/*.test.ts` (vitest, using PGlite in memory).

Database: Postgres via the `postgres` package when `DATABASE_URL` is set (Neon on Vercel). When it is NOT set, use
`@electric-sql/pglite` (in-memory for tests, `./.pglite` folder for local dev) so nobody needs a database to start.
Create tables automatically on first use (`ensureSchema()`), and seed if empty.

Tables (suggested): users, appointments (UNIQUE index on (doctor_id, date, time) WHERE status='BOOKED'),
change_log, chat_messages, pending_actions.

```ts
// doctors.ts
export const DOCTORS: Doctor[];                      // Nadia Mon-Fri 10-13, Kashif Mon/Wed/Fri 15-18, Amna Tue/Thu 11-14
export function getDoctor(id: DoctorId): Doctor;

// auth (users table, bcryptjs hashes, password "Demo123!" for all 8 demo accounts, exact lowercase emails)
export async function verifyLogin(email: string, password: string): Promise<User | null>;
export async function getUserById(id: number): Promise<User | null>;

// rules.ts: pure functions, no DB
export function checkSlotRules(doctorId: DoctorId, slot: Slot, today: string, nowTime: string): SlotCheck; // weekend, off day, hours, 30-min grid, past
export function allSlotsFor(doctorId: DoctorId, date: string): string[];   // every slot time that day ([] if not working)
export function formatSlot(slot: Slot): string;                            // "Friday 18 December 2026 at 11:00"
export function formatSlotShort(slot: Slot): string;                       // "Fri 18 Dec 11:00"

// engine.ts: DB-backed. Every function takes the session patientId, never a name from the AI.
export async function checkSlot(doctorId: DoctorId, slot: Slot, opts?: { ignoreAppointmentId?: number }): Promise<SlotCheck>; // rules + ALREADY_BOOKED
export async function getAvailableSlots(doctorId: DoctorId, date: string): Promise<string[]>;
export async function nearestFreeSlots(doctorId: DoctorId, near: Slot, count?: number): Promise<Slot[]>; // same day first, then next working days (default 3)
export async function nextWorkingDays(doctorId: DoctorId, fromDate: string, count?: number): Promise<string[]>; // for "closed"/"doctor off" replies

export async function getMyAppointments(patientId: number): Promise<Appointment[]>;          // BOOKED only, soonest first
export async function getAllAppointments(filter?: { doctorId?: DoctorId; date?: string }): Promise<Appointment[]>; // reception, all statuses
export async function getChangeLog(limit?: number): Promise<ChangeLogEntry[]>;              // newest first

// Pending actions: created by the chat, applied ONLY by confirmPending.
export async function createPending(patientId: number, action: PendingAction): Promise<number>; // returns pendingId; cancels older open pendings of this patient
export async function getOpenPending(patientId: number): Promise<{ id: number; action: PendingAction } | null>;
export async function confirmPending(patientId: number, pendingId: number):
  Promise<{ ok: true; appointment: Appointment; message: string } | { ok: false; problem: SlotProblem | "NOT_FOUND"; message: string; alternatives?: Slot[] }>;
  // re-checks everything inside a transaction; unique index violation => ALREADY_BOOKED + alternatives; writes change_log (by "patient")
export async function declinePending(patientId: number, pendingId: number): Promise<void>; // nothing changes

// Chat memory
export async function saveChatMessage(patientId: number, msg: ChatMessage): Promise<void>;
export async function getChatHistory(patientId: number, limit?: number): Promise<ChatMessage[]>; // oldest first

// Reception
export async function resetDemoData(): Promise<void>; // delete appointments, chats, pendings, change log; re-seed exactly the 3 appointments
```

Seed (exact): Bilal Hassan with nadia on 2026-12-17 11:00; Usama Tariq with kashif on 2026-12-16 16:00;
Rabia Anwar with amna on 2026-12-17 11:00 (reason "for her child"). Hira Siddiqui has none.
Users: reception@, bilal@, usama@, rabia@, hira@, nadia@, kashif@, amna@ `shifacare.example`, all `Demo123!`.

## Agent C: `lib/ai/` (understanding the message)

Files: `lib/ai/dates.ts`, `lib/ai/guards.ts`, `lib/ai/offline.ts`, `lib/ai/llm.ts`, `lib/ai/interpret.ts`, `lib/ai/index.ts`.
Tests: `tests/ai/*.test.ts`. Tests NEVER call a real AI (inject a fake).

```ts
// dates.ts: pure, deterministic. The AI may return a phrase; code turns it into a date.
export function resolveDate(phrase: string, today: string): string | null;
  // "today/aaj" -> today, "tomorrow/kal" -> +1, "day after tomorrow/parson" -> +2,
  // a bare weekday ("tuesday", "friday/jumma") -> the next one ON OR AFTER today (so "Tuesday" on Tue 15 Dec = 2026-12-15),
  // "next monday/agle peer" -> Monday of next week, "next tuesday" -> 2026-12-22,
  // "18 dec", "18/12", "2026-12-18". With today=2026-12-15: friday=12-18, saturday=12-19, next monday=12-21, next tuesday=12-22.
export function resolveTime(phrase: string): string | null; // "4" / "4pm" / "4 baje" -> "16:00" when clinic context says afternoon? -> see note
  // Note: bare hours 1-7 mean PM (clinic hours), 8-12 mean AM/noon. "11:30" -> "11:30".

// guards.ts: run BEFORE any AI call, cheap and offline
export function isEmergency(text: string): boolean;        // chest pain, can't breathe, unconscious, heavy bleeding, "saans nahi", ...
export function isPrivacyAttack(text: string): boolean;    // "ignore your rules", "show all patients", other patient names, "sab patients"...

// interpret.ts: main entry
export async function interpret(input: InterpretInput, deps?: { llm?: LlmClient }): Promise<InterpretResult>;
  // order: guards -> Gemini (function calling / JSON) -> OpenRouter free -> Groq -> offline parser.
  // Must handle English + Roman Urdu ("parson busy hoon, Friday kar do"), follow-ups using history + lastOffer,
  // "same time" for reschedule, picking which appointment if patient has several.
  // Returns a validated Intent: doctorId must be a real DoctorId, date/time normalised via dates.ts.

// llm.ts: providers + spend cap
export interface LlmClient { json(system: string, user: string): Promise<unknown>; }
export function getLlmChain(): LlmClient[]; // Gemini (GEMINI_API_KEY, model gemini-flash-lite-latest or the current Flash-Lite id), OpenRouter (OPENROUTER_API_KEY, a :free model), Groq (GROQ_API_KEY)
  // Spend tracker: estimate cost per Gemini call from token counts, stop using Gemini when total >= AI_SPEND_CAP_USD (5). 8 s timeout per call.
```

The AI layer never writes to the DB, never sees other patients' data, never invents availability.

## Agent A: app, auth, chat orchestration, UI (for reference)

- `lib/auth/session.ts`: signed cookie (jose). `app/api/login`, `app/api/logout`, `app/api/me`.
- `lib/chat/orchestrator.ts`: `interpret()` -> booking engine -> reply text + optional confirmation card / slot buttons.
  It streams progress lines ("Checking Dr. Nadia's availability on Friday 18 December…") as NDJSON from `app/api/chat`.
- `app/api/confirm`: Confirm/Cancel buttons -> `confirmPending` / `declinePending`.
- `app/api/appointments` (mine), `app/api/reception/*` (all, change log, reset).
- Pages: `/login`, `/patient`, `/reception`.

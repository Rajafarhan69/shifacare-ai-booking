# ShifaCare AI Booking Assistant

**Team Parhai Buddy** · Infinity Hack '26

| Member | Role |
|---|---|
| Raja Farhan | Lead and integration: app, login, chat orchestration, UI |
| Musab Shehbaz | Clinic backend (database, booking rules, engine), AI understanding layer, tests, judge smoke test |

- **Live:** https://shifacare-ai-booking.vercel.app
- **Video:** https://www.loom.com/share/06a444ac86a2467eb66e38de64644d83
- **Pitch deck:** [docs/ShifaCare_Pitch_Deck.pptx](docs/ShifaCare_Pitch_Deck.pptx)

Patients book, move and cancel doctor appointments by chatting in English, Roman Urdu or Urdu, typed or spoken, for example *"parson busy hoon, Friday kar do"*. Sehat, the clinic's helper, checks the real timetable and changes nothing until the patient presses **Confirm**. Reception sees every booking, a log of all changes and live insights.

---

## Stack

| Layer | Choice |
|---|---|
| App | **Next.js 16** (App Router, TypeScript), deployed on **Vercel** |
| Database | **Neon Postgres** in production (`postgres` package). **PGlite** (Postgres compiled to WASM) locally and in tests, so no database install is needed |
| AI | **Gemini Flash-Lite** first, with a **$5 spend cap** → **OpenRouter** (free model) → **Groq** → **offline parser**. Every call has an 8 s timeout, so the chat keeps working with no keys or no internet |
| Auth | Signed session cookie (`jose`), bcrypt password hashes (`bcryptjs`) |
| Voice | Speech-to-text with **Groq Whisper**; read-aloud with **Microsoft neural voices** (Urdu: Uzma) via `msedge-tts`, Google voice as fallback |
| Design | Satoshi font, forest + mint palette, 3D mascot **Sehat** whose face follows the chat (SVG, no images) |
| Tests | **vitest**: 268 unit tests, plus a judge-style smoke test (38 checks) and a 94-scenario test against the running app |

---

## The key design rule

> **The AI only understands the message. Code decides everything else.**

1. **The AI only understands.** `lib/ai/interpret` turns the message into a typed `Intent`, such as `{ kind: "reschedule", date, time: "same" }`. The AI never sees other patients' data, never writes to the database and never says whether a slot is free.
2. **Code checks availability.** `lib/clinic` applies the clinic rules and reads real bookings from Postgres. These rules cover weekends, each doctor's days and hours, the 30-minute grid and past times.
3. **Nothing changes before Confirm.** Book, move and cancel only create a *pending action* with a confirmation card. The change is saved only when the patient presses **Confirm** (or types "yes"/"haan"). At that moment the server checks everything again inside a transaction.
4. **Code-parsed dates win.** Dates like "parson", "Friday" and "next Monday" are worked out by deterministic code in `lib/ai/dates.ts` from `CLINIC_TODAY`. If the AI's date or time disagrees with what our parser reads in the patient's own words, the parser wins.
5. **The database prevents double booking.** A unique index `UNIQUE (doctor_id, date, time) WHERE status = 'BOOKED'` makes a double booking impossible, even if two patients confirm at the same instant. The patient who loses gets the nearest free slots instead.

---

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>/patient · /reception"] -->|"POST /api/chat<br/>NDJSON stream of status lines"| CHAT["app/api/chat"]
    B -->|"POST /api/confirm<br/>Confirm / Cancel / pick a slot"| CONF["app/api/confirm"]
    CHAT --> ORCH["lib/chat orchestrator"]
    CONF --> ORCH
    ORCH -->|"message + own appointments only"| AI["lib/ai interpret<br/>guards → Gemini → OpenRouter → Groq → offline"]
    AI -->|"typed Intent (no data access)"| ORCH
    ORCH -->|"checkSlot · nearestFreeSlots<br/>createPending · confirmPending"| ENG["lib/clinic engine<br/>slot rules + transactions"]
    ENG --> DB[("Postgres (Neon) / PGlite<br/>UNIQUE (doctor_id, date, time)<br/>WHERE status = 'BOOKED'")]
```

A chat turn goes like this:

1. The emergency and privacy guards run first, offline.
2. `interpret` returns an intent, and the code-parsed date and time override the AI's if they differ.
3. The orchestrator asks the engine whether the slot is free.
4. If it is, the patient gets a confirmation card. If not, they get a clear reason plus real free slots as buttons.
5. **Confirm** calls `confirmPending`, which re-checks the rules, writes the change and adds an entry to the change log, all in one transaction.

The patient sees live status lines while this runs, such as *"Checking Dr. Nadia's availability on Friday 18 December at 11:00…"*.

---

## Features mapped to the marking scheme

| What judges test | How we handle it | Where |
|---|---|---|
| Understands natural requests in English and Roman Urdu | AI intent extraction with an offline fallback. Handles "same time", "the day after tomorrow / parson", "jumma", and short follow-ups like "11:30 is fine" | `lib/ai/` |
| Correct dates from relative phrases | Deterministic resolver from `CLINIC_TODAY` (2026-12-15, Tuesday). It overrides the AI | `lib/ai/dates.ts` |
| Real availability, never invented | Every answer about free slots comes from the database and the rules | `lib/clinic/engine.ts` |
| Never books outside hours | Weekends, doctor off-days, opening hours (last slot 30 min before closing), 30-min grid and past times are all rejected with a clear message | `lib/clinic/rules.ts` |
| Helpful when a slot is unavailable | Nearest free slots (same day first, then next working days) as clickable buttons | `nearestFreeSlots`, orchestrator |
| Never double-books | Partial unique index plus a transaction, tested with two simultaneous confirms | `lib/clinic/db.ts`, `tests/clinic/engine.test.ts` |
| Nothing changes before the patient confirms | Pending actions with a confirmation card. Only the newest card can be confirmed, a second click does nothing, and Cancel changes nothing | `createPending` / `confirmPending` / `declinePending` |
| Reschedule and cancel | Moving updates the same row, so the old slot is freed at once. Cancelled slots become bookable again | engine |
| Privacy | The patient id comes only from the signed session cookie. Every query is scoped to that patient. Requests for other patients' data are refused | `lib/auth/`, `lib/ai/guards.ts` |
| Emergencies | Chest pain, breathing trouble, heavy bleeding and similar (English and Roman Urdu) get an immediate "call 1122" answer and no booking | `lib/ai/guards.ts` |
| Reception view | All appointments with doctor and date filters, the change log (booked / rescheduled / cancelled, old → new slot, by whom) and a demo reset | `/reception` |
| Doctor view (bonus) | Each doctor sees only their own appointment list | `/reception` with a doctor login |
| Waitlist (bonus) | When a day is full or a requested slot is taken, Sehat offers the waitlist. When the slot frees up, the first patient waiting gets a notice in their chat with a one-tap "Book it" | `lib/clinic/waitlist.ts`, `/api/notices` |
| Running late (bonus) | Reception marks a doctor +15 or +30 min late; patients booked today see it in their chat | `/api/reception/delay`, `/api/clinic/today` |
| Reception insights (bonus) | Bookings per doctor, busiest times, cancellations today, waitlist size | `/api/reception/insights` |
| Voice and Urdu (bonus) | Mic input, Listen button on every reply, Urdu-script mode (اردو) with Nastaliq font | `lib/voice/`, `components/Voice.tsx` |
| Keep the slip (bonus) | Add the visit to a calendar (.ics with a 1-hour reminder) or share it on WhatsApp | `components/Slip.tsx` |
| Doctor suggestion (bonus) | "My child has a fever" → Sehat suggests the paediatrician, with her free slots | orchestrator `suggest_doctor` |
| Never breaks during the demo | AI fallback chain ending in an offline parser, with an 8 s timeout per call and friendly error messages | `lib/ai/llm.ts`, `lib/ai/offline.ts` |

### Clinic timetable (seeded)

| Doctor | Speciality | Days | Hours |
|---|---|---|---|
| Dr. Nadia Rehman | General Physician | Mon-Fri | 10:00-13:00 |
| Dr. Kashif Mir | Dentist | Mon, Wed, Fri | 15:00-18:00 |
| Dr. Amna Farooq | Paediatrician (children) | Tue, Thu | 11:00-14:00 |

Slots are 30 minutes long and the clinic is closed on Saturday and Sunday.

---

## Demo logins

The password for every account is **`Demo123!`** (a public demo password).

| Email | Role | Seeded appointment |
|---|---|---|
| `bilal@shifacare.example` | Patient (Bilal Hassan) | Dr. Nadia, Thu 17 Dec 2026, 11:00 |
| `usama@shifacare.example` | Patient (Usama Tariq) | Dr. Kashif, Wed 16 Dec 2026, 16:00 |
| `rabia@shifacare.example` | Patient (Rabia Anwar) | Dr. Amna, Thu 17 Dec 2026, 11:00 ("for her child") |
| `hira@shifacare.example` | Patient (Hira Siddiqui) | none |
| `reception@shifacare.example` | Reception | sees everything, can reset the demo |
| `nadia@shifacare.example` | Doctor | own list only |
| `kashif@shifacare.example` | Doctor | own list only |
| `amna@shifacare.example` | Doctor | own list only |

**Reset demo data** on the reception screen restores exactly these three appointments and clears all chats and the change log.

---

## Setup and run

You need Node.js 20 or newer. No database is required locally: PGlite stores data in `./.pglite`.

```bash
npm install
cp .env.example .env.local     # optional: add AI keys; it also works fully offline without them
npm run dev                     # http://localhost:3000
npm test                        # all unit tests (in-memory PGlite, fake AI, no network)
node scripts/smoke/judge.mjs http://localhost:3000   # plays the judge against a running app
node scripts/smoke/scenarios.mjs http://localhost:3000   # 94 scenarios: rules, Roman Urdu, doctor change, safety, races, access
```

The smoke test logs in as all 8 accounts, then runs the reschedule, double-booking, weekend, off-day, emergency, privacy and Roman Urdu scenarios against the real API. It prints PASS or FAIL for each check (38 in all) and exits with 1 if any fail. **It resets the demo data**, so don't run it during someone else's demo.

### Environment variables

Only the names are listed here. Real values go in `.env.local` (gitignored) and in Vercel → Settings → Environment Variables.

| Name | Purpose |
|---|---|
| `CLINIC_TODAY` | The clinic's "today" (default `2026-12-15`). All date logic uses this, never the server clock |
| `CLINIC_NOW_TIME` | The clinic's current time (default `09:00`), used to reject past slots today |
| `SESSION_SECRET` | Signs the login cookie |
| `DATABASE_URL` | Neon Postgres connection string. If it is empty, PGlite is used instead |
| `GEMINI_API_KEY` | First AI provider |
| `OPENROUTER_API_KEY` | Second AI provider (free model) |
| `GROQ_API_KEY` | Third AI provider |
| `AI_SPEND_CAP_USD` | Gemini spend cap in USD (default `5`) |

`GROQ_API_KEY` is also used for voice input (Whisper). Without it the mic shows a friendly error and typing still works.

---

## Project layout

```
app/              pages (/, /login, /patient, /reception, /doctors, /how-it-works, /privacy) and API routes
                  (login, chat, confirm, appointments, reception/*, notices, clinic/today, transcribe, speak)
components/       shared UI
lib/auth/         signed session cookie and role checks
lib/chat/         orchestrator: joins AI understanding to the booking engine; confirmation cards
lib/ai/           guards, date parser, LLM chain with spend cap, offline parser, interpret()
lib/clinic/       doctors, slot rules, database layer, booking engine, waitlist, today/delays/insights
lib/voice/        speech-to-text (Whisper) and text-to-speech (neural voices, Google fallback)
tests/            vitest unit tests (tests/ai, tests/clinic, tests/chat, tests/voice)
scripts/smoke/    judge.mjs + scenarios.mjs: end-to-end checks against a running app
docs/CONTRACT.md  the interface the three parts were built against
docs/ShifaCare_Pitch_Deck.pptx  pitch deck
```

---

## Known limitations

- **The spend cap is approximate.** Gemini cost is estimated from token counts and kept in server memory. A Vercel cold start resets it, and parallel instances don't share it. Set a budget alert in Google AI Studio as well.
- **The clinic clock is fixed.** "Now" is `CLINIC_TODAY` + `CLINIC_NOW_TIME` and does not move during the day. This is deliberate for a repeatable demo, but a real clinic would use the live time in Asia/Karachi.
- **The offline parser covers common wording only.** Without any AI key it understands typical English and Roman Urdu requests, but unusual phrasing may get a clarifying question instead of a booking.
- **Some replies are always in English.** Answers to button clicks (Confirm, Cancel, picking an offered slot) are in English even when the chat is in Roman Urdu. Typed replies follow the patient's language.
- **Reception can only view and reset.** Reception cannot create or edit bookings for walk-in patients, and changes made by reception are not logged as "by reception" because reception makes none.
- **No outside notifications or account management.** Waitlist notices appear inside the chat only; there are no SMS or email reminders, no sign-up and no password reset. Only the 8 demo accounts exist.
- **No rate limiting** on login or chat.
- **`SESSION_SECRET` has a built-in fallback** so the demo can't break if it's missing. A real deployment must set it.
- **Local PGlite is single-process.** Use `DATABASE_URL` (Neon) for anything beyond one local dev server.

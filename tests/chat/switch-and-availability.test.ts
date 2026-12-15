// Extra booking vs. doctor switch, and availability questions with only a doctor or only a day.
// interpret() is the real offline parser, unless a test forces the intent an online AI might return.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Intent, InterpretInput, User } from "@/lib/types";

let forced: Intent | null = null;

vi.mock("@/lib/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai")>();
  const { detectLanguage } = await import("@/lib/ai/offline");
  return {
    ...real,
    interpret: vi.fn(async (input: InterpretInput) => ({
      intent: forced ?? (real.parseOffline(input) as Intent),
      lang: detectLanguage(input.message),
      source: "offline" as const,
    })),
  };
});

const { handleMessage } = await import("@/lib/chat/orchestrator");
const { clearAllCtx, readCtx } = await import("@/lib/chat/ctx");
const clinic = await import("@/lib/clinic");

const login = async (name: string) => (await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!")) as User;
const say = (user: User, message: string) => handleMessage(user, message, () => {});
const slotsOf = (offers: { slot: { date: string; time: string } }[] = []) => offers.map((o) => `${o.slot.date} ${o.slot.time}`);

beforeEach(async () => {
  forced = null;
  await clinic.resetDemoData();
  await clearAllCtx();
}, 60_000); // the first run starts PGlite, slow when many test files run in parallel

describe("an extra appointment is a new booking, not a doctor switch", () => {
  it("'Book another appointment with Dr. Amna…' gives a book card and keeps Bilal's Nadia booking", async () => {
    const bilal = await login("bilal");
    const out = await say(bilal, "Book another appointment with Dr. Amna on Thursday at 12 for my son");
    expect(out.card).toMatchObject({ type: "book", title: "Book this appointment?" });
    expect((await clinic.getOpenPending(bilal.id))?.action).toMatchObject({
      type: "book", doctorId: "amna", slot: { date: "2026-12-17", time: "12:00" },
    });

    expect((await say(bilal, "yes")).tone).toBe("success");
    const mine = await clinic.getMyAppointments(bilal.id);
    expect(mine.map((a) => `${a.doctorId} ${a.date} ${a.time}`)).toEqual(["nadia 2026-12-17 11:00", "amna 2026-12-17 12:00"]);
  });

  it("'I also need a dentist appointment…' gives a book card with Dr. Kashif", async () => {
    const bilal = await login("bilal");
    const out = await say(bilal, "I also need a dentist appointment on Friday at 4, a different problem");
    expect(out.card).toMatchObject({ type: "book" });
    expect((await clinic.getOpenPending(bilal.id))?.action).toMatchObject({
      type: "book", doctorId: "kashif", slot: { date: "2026-12-18", time: "16:00" },
    });
  });

  it("still blocks the switch if the AI calls an extra booking a reschedule", async () => {
    const bilal = await login("bilal");
    forced = { kind: "reschedule", date: "2026-12-17", time: "12:00" };
    const out = await say(bilal, "I need a second appointment with Dr. Amna on Thursday at 12");
    expect(out.card?.title).not.toBe("Change doctor and time?");
  });
});

describe("a real doctor switch still works", () => {
  it("offline: 'change my doctor to Dr. Amna' moves the appointment", async () => {
    const out = await say(await login("bilal"), "Can I change my doctor to Dr. Amna?");
    expect(out.reply).toMatch(/move your .* appointment from Dr\. Nadia Rehman to Dr\. Amna Farooq/);
  });

  it("an online AI that labels it 'book' still gets a switch, not a second booking", async () => {
    const bilal = await login("bilal");
    forced = { kind: "book", doctorId: "amna", date: "2026-12-17", time: "12:00" };
    const out = await say(bilal, "Please switch my doctor to Dr. Amna, Thursday at 12");
    expect(out.card).toMatchObject({ type: "reschedule", title: "Change doctor and time?" });
  });
});

describe("availability with a doctor but no day", () => {
  it.each([
    "what time is Dr. Amna unavailable",
    "When is Dr. Amna free?",
  ])("'%s' gives weekly hours, days off and next free slots", async (message) => {
    const hira = await login("hira");
    const out = await say(hira, message);
    expect(out.card ?? null).toBeNull();
    expect(out.reply).toContain("Dr. Amna Farooq works Tue and Thu, 11:00–14:00. Dr. Amna isn't in on Mon, Wed, Fri or weekends.");
    // Today (Tue 15 Dec) from 11:00: real free slots, soonest first.
    expect(slotsOf(out.offers)).toEqual(["2026-12-15 11:00", "2026-12-15 11:30", "2026-12-15 12:00", "2026-12-15 12:30"]);
    expect(await readCtx(hira.id)).toMatchObject({ action: "book", doctorId: "amna" });
  });

  it("'when is the dentist free' works for a speciality", async () => {
    const out = await say(await login("hira"), "when is the dentist free");
    expect(out.reply).toContain("Dr. Kashif Mir works Mon, Wed and Fri, 15:00–18:00. Dr. Kashif isn't in on Tue, Thu or weekends.");
    expect(out.offers?.[0].slot).toEqual({ date: "2026-12-16", time: "15:00" });
  });

  it("Dr. Nadia (Mon-Fri) is only off at weekends", async () => {
    const out = await say(await login("hira"), "What are Dr. Nadia's hours?");
    expect(out.reply).toContain("Dr. Nadia isn't in on weekends.");
  });

  it("'Dr Amna ke timings' answers in Roman Urdu", async () => {
    const out = await say(await login("hira"), "Dr Amna ke timings kya hain");
    expect(out.reply).toContain("Dr. Amna Farooq ki timings: Tue aur Thu, 11:00–14:00. Mon, Wed, Fri aur weekend ko chhutti hai.");
    expect(out.offers?.length).toBe(4);
  });

  it("an offered slot can then be booked by typing its time", async () => {
    const hira = await login("hira");
    await say(hira, "When is Dr. Amna free?");
    const pick = await say(hira, "11:30");
    expect(pick.card).toMatchObject({ type: "book" });
    expect((await clinic.getOpenPending(hira.id))?.action).toMatchObject({ doctorId: "amna", slot: { date: "2026-12-15", time: "11:30" } });
  });

  it("does not affect a booking that names no day", async () => {
    const out = await say(await login("hira"), "Book Dr. Amna");
    expect(out.reply).toMatch(/Which day/);
  });
});

describe("availability with a day but no doctor", () => {
  it("'who is free on Thursday' lists the doctors working that day", async () => {
    const out = await say(await login("hira"), "who is free on Thursday");
    expect(out.card ?? null).toBeNull();
    expect(out.reply).toContain("Doctors in on Thursday 17 December:");
    // Thursday: Nadia (6 slots, Bilal has 11:00) and Amna (6 slots, Rabia has 11:00). Kashif is off.
    expect(out.reply).toContain("• Dr. Nadia Rehman (General Physician), 10:00–13:00: 5 slots free");
    expect(out.reply).toContain("• Dr. Amna Farooq (Paediatrician (children)), 11:00–14:00: 5 slots free");
    expect(out.reply).not.toContain("Kashif");
  });

  it("Saturday says the clinic is closed", async () => {
    const out = await say(await login("hira"), "who is available on Saturday");
    expect(out.reply).toMatch(/closed on Saturdays/);
  });

  it("answers in Roman Urdu", async () => {
    const out = await say(await login("hira"), "jumma ko kaun free hai");
    expect(out.reply).toContain("Friday 18 December ko yeh doctors hain:");
    expect(out.reply).toContain("Dr. Kashif Mir");
    expect(out.reply).not.toContain("Amna");
  });
});

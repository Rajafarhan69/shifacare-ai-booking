// Chat flows for the waitlist and "which doctor should I see?" (suggest_doctor).
// interpret() is the real offline parser, unless a test forces the intent the online AI would return.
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

const { handleMessage, pickOfferedSlot } = await import("@/lib/chat/orchestrator");
const { clearAllCtx } = await import("@/lib/chat/ctx");
const clinic = await import("@/lib/clinic");

const login = async (name: string) => (await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!")) as User;
const say = (user: User, message: string, intent: Intent | null = null) => {
  forced = intent;
  return handleMessage(user, message, () => {});
};
const slotsOf = (offers: { slot: { date: string; time: string } }[] = []) => offers.map((o) => `${o.slot.date} ${o.slot.time}`);

// Fill Dr. Amna's Tuesday 22 December (6 slots) with other patients' bookings.
async function fillAmnaTuesday() {
  const others = [await login("bilal"), await login("usama"), await login("rabia")];
  for (const [i, time] of ["11:00", "11:30", "12:00", "12:30", "13:00", "13:30"].entries()) {
    await clinic.query(`INSERT INTO appointments (doctor_id, patient_id, date, time) VALUES ('amna',$1,'2026-12-22',$2)`, [others[i % 3].id, time]);
  }
}

beforeEach(async () => {
  forced = null;
  await clinic.resetDemoData();
  await clearAllCtx();
}, 60_000);

describe("fully booked -> waitlist", () => {
  it("asks about the waitlist, and a typed 'yes' joins it", async () => {
    await fillAmnaTuesday();
    const hira = await login("hira");
    const full = await say(hira, "Book Dr. Amna on 22 December");
    expect(full.reply).toContain("Dr. Amna Farooq is fully booked on Tuesday 22 December. Want me to put you on the waitlist?");
    expect(full.card ?? null).toBeNull();

    const yes = await say(hira, "yes");
    expect(yes.reply).toMatch(/^Done\. You're on the waitlist for Dr\. Amna Farooq on Tuesday 22 December \(any time\)/);
    expect((await clinic.getInsights()).waitlistCount).toBe(1);
    expect(await clinic.getOpenPending(hira.id)).toBeNull(); // nothing booked
  });

  it("'no' leaves the patient off the waitlist", async () => {
    await fillAmnaTuesday();
    const hira = await login("hira");
    await say(hira, "Is Dr. Amna free on 22 December?");
    expect((await say(hira, "no")).reply).toMatch(/won't add you to the waitlist/);
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("the question expires after one message", async () => {
    await fillAmnaTuesday();
    const hira = await login("hira");
    await say(hira, "Book Dr. Amna on 22 December");
    await say(hira, "hello");
    expect((await say(hira, "yes")).reply).toMatch(/nothing waiting/i);
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("asks in Roman Urdu too", async () => {
    await fillAmnaTuesday();
    const out = await say(await login("hira"), "22 December ko Dr. Amna ki appointment chahiye");
    expect(out.reply).toContain("Kya aap ko waitlist par daal doon?");
  });

  it("the patient on the waitlist gets a notice when a slot is cancelled", async () => {
    await fillAmnaTuesday();
    const hira = await login("hira");
    await say(hira, "Book Dr. Amna on 22 December");
    await say(hira, "haan");
    const usama = await login("usama");
    const mine = (await clinic.getMyAppointments(usama.id)).find((a) => a.doctorId === "amna")!;
    await clinic.confirmPending(usama.id, await clinic.createPending(usama.id,
      { type: "cancel", appointmentId: mine.id, doctorId: "amna", slot: { date: mine.date, time: mine.time } }));
    expect((await clinic.getNotices(hira.id))[0].offer).toEqual({ doctorId: "amna", date: "2026-12-22", time: mine.time });
  });
});

describe("taken slot -> waitlist for that exact time", () => {
  it("offers alternatives AND the waitlist; 'yes' joins for that time, and a cancellation brings a notice", async () => {
    const hira = await login("hira");
    const taken = await say(hira, "Book Dr. Nadia on Thursday at 11"); // Bilal's slot
    expect(taken.reply).toMatch(/already booked/);
    expect(taken.reply).toContain("Or, if you'd rather have 11:00, want me to put you on the waitlist?");
    expect(taken.offers?.length).toBeGreaterThan(0);

    const yes = await say(hira, "yes");
    expect(yes.reply).toContain("You're on the waitlist for Dr. Nadia Rehman on Thursday 17 December (at 11:00)");

    const bilal = await login("bilal");
    const [a] = await clinic.getMyAppointments(bilal.id);
    await clinic.confirmPending(bilal.id, await clinic.createPending(bilal.id,
      { type: "cancel", appointmentId: a.id, doctorId: "nadia", slot: { date: a.date, time: a.time } }));
    expect((await clinic.getNotices(hira.id))[0].offer).toEqual({ doctorId: "nadia", date: "2026-12-17", time: "11:00" });
  });

  it("picking an offered time instead still books normally, without joining the waitlist", async () => {
    const hira = await login("hira");
    await say(hira, "Book Dr. Nadia on Thursday at 11");
    const pick = await say(hira, "11:30");
    expect(pick.card).toMatchObject({ type: "book" });
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("tapping an offered slot button ends the waitlist question, so 'yes' confirms the new card", async () => {
    const hira = await login("hira");
    const taken = await say(hira, "Book Dr. Nadia on Thursday at 11");
    const tap = await pickOfferedSlot(hira, taken.offers![0].slot, () => {});
    expect(tap.card).toMatchObject({ type: "book" });
    expect((await say(hira, "yes")).tone).toBe("success");
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("asks in Roman Urdu", async () => {
    const out = await say(await login("hira"), "Thursday 11 baje Dr. Nadia se appointment chahiye");
    expect(out.reply).toContain("Ya agar aap ko 11:00 hi chahiye, to kya waitlist par daal doon?");
  });

  it("the patient who loses a same-moment race is offered the waitlist too", async () => {
    const [hira, rabia] = [await login("hira"), await login("rabia")];
    await say(hira, "Book Dr. Nadia on Friday at 11");
    await say(rabia, "Book Dr. Nadia on Friday at 11");
    const results = await Promise.all([say(hira, "yes"), say(rabia, "yes")]);
    const loser = results.find((r) => r.tone !== "success")!;
    expect(loser.reply).toContain("want me to put you on the waitlist?");
  });

  it("is not offered when moving an appointment (a notice would create a second booking)", async () => {
    const [hira, usama] = [await login("hira"), await login("usama")];
    await clinic.query(`INSERT INTO appointments (doctor_id, patient_id, date, time) VALUES ('kashif',$1,'2026-12-18','16:00')`, [hira.id]);
    const out = await say(usama, "Move my appointment to Friday at 4");
    expect(out.reply).toMatch(/already booked/);
    expect(out.reply).not.toMatch(/waitlist/);
  });
});

describe("waitlist intent", () => {
  it("joins for a taken time", async () => {
    const hira = await login("hira");
    const out = await say(hira, "tell me if Dr. Nadia's Thursday 11:00 frees up", { kind: "waitlist", doctorId: "nadia", date: "2026-12-17", time: "11:00" });
    expect(out.reply).toContain("You're on the waitlist for Dr. Nadia Rehman on Thursday 17 December (at 11:00)");
    const again = await say(hira, "same again", { kind: "waitlist", doctorId: "nadia", date: "2026-12-17", time: "11:00" });
    expect(again.reply).toMatch(/already on the waitlist/);
  });

  it("offers a booking instead when the time is actually free", async () => {
    const out = await say(await login("hira"), "waitlist me for 11:30", { kind: "waitlist", doctorId: "nadia", date: "2026-12-17", time: "11:30" });
    expect(out.card).toMatchObject({ type: "book" });
  });

  it("offers free slots instead when the day still has room", async () => {
    const out = await say(await login("hira"), "put me on Dr. Nadia's waitlist for Thursday", { kind: "waitlist", doctorId: "nadia", date: "2026-12-17" });
    expect(out.reply).toMatch(/No need to wait/);
    expect(out.offers?.length).toBeGreaterThan(0);
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("asks for the doctor or day when missing, and explains an impossible day", async () => {
    const hira = await login("hira");
    expect((await say(hira, "waitlist please", { kind: "waitlist" })).reply).toMatch(/Which doctor and day/);
    expect((await say(hira, "waitlist for the dentist", { kind: "waitlist", doctorId: "kashif" })).reply).toMatch(/Which day/);
    expect((await say(hira, "dentist Tuesday waitlist", { kind: "waitlist", doctorId: "kashif", date: "2026-12-22" })).reply)
      .toMatch(/does not work on Tuesdays/);
  });
});

describe("suggest_doctor", () => {
  it("names the doctor, their days and real free slots as buttons", async () => {
    const hira = await login("hira");
    const out = await say(hira, "which doctor for my son's fever?", { kind: "suggest_doctor", doctorId: "amna", reason: "your son's fever" });
    expect(out.reply).toContain("For your son's fever, Dr. Amna Farooq (Paediatrician (children)) is the right doctor. Dr. Amna is in on Tue and Thu, 11:00–14:00.");
    expect(slotsOf(out.offers)).toEqual(["2026-12-15 11:00", "2026-12-15 11:30", "2026-12-15 12:00", "2026-12-15 12:30"]);
    // The offered slots are remembered, so "11:30" books with Dr. Amna.
    const pick = await say(hira, "11:30");
    expect((await clinic.getOpenPending(hira.id))?.action).toMatchObject({ type: "book", doctorId: "amna", slot: { date: "2026-12-15", time: "11:30" } });
    expect(pick.card).toMatchObject({ type: "book" });
  });

  it("answers in Roman Urdu", async () => {
    const out = await say(await login("hira"), "daant mein dard hai, kaun sa doctor?", { kind: "suggest_doctor", doctorId: "kashif", reason: "daant ke dard" });
    expect(out.reply).toContain("daant ke dard ke liye Dr. Kashif Mir (Dentist) sahi doctor hain. Dr. Kashif ki timings: Mon, Wed aur Fri, 15:00–18:00.");
  });
});

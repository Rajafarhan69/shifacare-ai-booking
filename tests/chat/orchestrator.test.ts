// Multi-turn conversations through the real orchestrator and a real (in-memory PGlite) database.
// Only the AI is replaced: interpret() uses the real offline parser, so tests are deterministic
// and never call a network AI.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Intent, InterpretInput, User } from "@/lib/types";

vi.mock("@/lib/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai")>();
  const { detectLanguage } = await import("@/lib/ai/offline");
  return {
    ...real,
    interpret: vi.fn(async (input: InterpretInput) => ({
      intent: real.parseOffline(input) as Intent,
      lang: detectLanguage(input.message),
      source: "offline" as const,
    })),
  };
});

const { handleMessage, applyDecision, pickOfferedSlot } = await import("@/lib/chat/orchestrator");
const { clearAllCtx } = await import("@/lib/chat/ctx");
const clinic = await import("@/lib/clinic");

const login = async (name: string) => (await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!")) as User;
const say = (user: User, message: string) => handleMessage(user, message, () => {});
const booked = async () => (await clinic.getAllAppointments()).filter((a) => a.status === "BOOKED");
const slotsOf = (offers: { slot: { date: string; time: string } }[] = []) => offers.map((o) => `${o.slot.date} ${o.slot.time}`);

// Reset like the reception button does: seed bookings back, chats, pendings and offered slots cleared.
// 60 s: the first run starts PGlite (WASM Postgres), slow when many test files run in parallel.
beforeEach(async () => {
  await clinic.resetDemoData();
  await clearAllCtx();
}, 60_000);

describe("change doctor -> same date -> pick slot -> confirm", () => {
  it("moves Bilal's appointment to Dr. Amna without creating a second booking", async () => {
    const bilal = await login("bilal"); // seeded: Dr. Nadia, Thu 2026-12-17 11:00

    const ask = await say(bilal, "Can I change my doctor to Dr. Amna?");
    expect(ask.card ?? null).toBeNull();
    expect(ask.reply).toMatch(/Dr\. Amna Farooq/);

    // Same Thursday. 11:00 is Rabia's, so Dr. Amna's other times that day are offered.
    const sameDate = await say(bilal, "same date please");
    expect(sameDate.card ?? null).toBeNull();
    const offered = slotsOf(sameDate.offers);
    expect(offered).toContain("2026-12-17 11:30");
    expect(offered).not.toContain("2026-12-17 11:00");

    const pick = await say(bilal, "11:30 is fine");
    expect(pick.card).toMatchObject({ type: "reschedule", title: "Change doctor and time?" });
    // Nothing moves before Confirm.
    expect(await clinic.getMyAppointments(bilal.id)).toMatchObject([{ doctorId: "nadia", date: "2026-12-17", time: "11:00" }]);

    const done = await applyDecision(bilal, pick.card!.pendingId, "confirm", "en", () => {});
    expect(done.tone).toBe("success");

    const mine = await clinic.getMyAppointments(bilal.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ doctorId: "amna", date: "2026-12-17", time: "11:30" });
    // Dr. Nadia's old slot is free again, and the clinic still has 3 bookings in total.
    expect(await clinic.getAvailableSlots("nadia", "2026-12-17")).toContain("11:00");
    expect(await booked()).toHaveLength(3);
    expect(await clinic.getChangeLog()).toMatchObject([{ action: "RESCHEDULED", doctorId: "amna" }]);
  });
});

describe("moving to the slot you already have", () => {
  it("is refused with no card and nothing pending", async () => {
    const bilal = await login("bilal");
    const out = await say(bilal, "Move my appointment to Thursday at 11");
    expect(out.card ?? null).toBeNull();
    expect(out.reply).toMatch(/already your appointment/i);
    expect(await clinic.getOpenPending(bilal.id)).toBeNull();
    expect(await clinic.getChangeLog()).toEqual([]);
  });
});

describe("move with no day, then 'same time on friday'", () => {
  it("offers slots first, then gives a reschedule card for Friday 11:00", async () => {
    const bilal = await login("bilal");

    const first = await say(bilal, "Move my appointment");
    expect(first.card ?? null).toBeNull();
    expect(first.offers?.length).toBeGreaterThan(0);

    const second = await say(bilal, "same time on friday");
    expect(second.card).toMatchObject({ type: "reschedule" });
    const pending = await clinic.getOpenPending(bilal.id);
    expect(pending?.action).toMatchObject({ type: "reschedule", to: { date: "2026-12-18", time: "11:00" } });
  });
});

describe("two patients confirm the same slot at once", () => {
  it("books only one of them; the other gets alternatives", async () => {
    const [hira, usama] = [await login("hira"), await login("usama")];
    const a = await say(hira, "Book Dr. Nadia on Friday at 11");
    const b = await say(usama, "Book Dr. Nadia on Friday at 11");
    expect(a.card).toMatchObject({ type: "book" });
    expect(b.card).toMatchObject({ type: "book" });

    const results = await Promise.all([say(hira, "yes"), say(usama, "yes")]);
    expect(results.filter((r) => r.tone === "success")).toHaveLength(1);
    const loser = results.find((r) => r.tone !== "success")!;
    expect(loser.reply).toMatch(/already booked/i);
    expect(loser.offers?.length).toBeGreaterThan(0);

    const friday = (await booked()).filter((x) => x.doctorId === "nadia" && x.date === "2026-12-18" && x.time === "11:00");
    expect(friday).toHaveLength(1);
  });

  it("lets the loser book an offered alternative", async () => {
    const [hira, usama] = [await login("hira"), await login("usama")];
    await say(hira, "Book Dr. Nadia on Friday at 11");
    await say(usama, "Book Dr. Nadia on Friday at 11");
    await say(hira, "yes");
    const lost = await say(usama, "yes");
    const card = (await pickOfferedSlot(usama, lost.offers![0].slot, () => {})).card;
    expect(card).toMatchObject({ type: "book" });
    expect((await say(usama, "yes")).tone).toBe("success");
    expect(await clinic.getMyAppointments(usama.id)).toHaveLength(2); // his seeded one + the new one
  });
});

describe("typed yes / haan / no", () => {
  it("'yes' confirms the open card", async () => {
    const hira = await login("hira");
    await say(hira, "Book Dr. Nadia on Friday at 11");
    const out = await say(hira, "yes");
    expect(out.tone).toBe("success");
    expect(await clinic.getMyAppointments(hira.id)).toMatchObject([{ doctorId: "nadia", date: "2026-12-18", time: "11:00" }]);
  });

  it("'haan' confirms and answers in Roman Urdu", async () => {
    const hira = await login("hira");
    await say(hira, "Friday 11 baje Dr. Nadia se appointment chahiye");
    expect(await clinic.getOpenPending(hira.id)).not.toBeNull();
    const out = await say(hira, "haan");
    expect(out.tone).toBe("success");
    expect(out.reply).toMatch(/^Ho gaya/);
    expect(await clinic.getMyAppointments(hira.id)).toHaveLength(1);
  });

  it("'no' declines and changes nothing", async () => {
    const bilal = await login("bilal");
    const card = await say(bilal, "Move my appointment to Friday same time");
    expect(card.card).toMatchObject({ type: "reschedule" });
    const out = await say(bilal, "no");
    expect(out.reply).toMatch(/nothing was changed/i);
    expect(await clinic.getOpenPending(bilal.id)).toBeNull();
    expect(await clinic.getMyAppointments(bilal.id)).toMatchObject([{ date: "2026-12-17", time: "11:00" }]);
    expect(await clinic.getChangeLog()).toEqual([]);
  });

  it("'yes' with nothing pending changes nothing", async () => {
    const hira = await login("hira");
    const out = await say(hira, "yes");
    expect(out.reply).toMatch(/nothing waiting/i);
    expect(await clinic.getMyAppointments(hira.id)).toEqual([]);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import * as clinic from "../../lib/clinic";
import type { PendingAction, Slot } from "../../lib/types";

const id = async (name: string) => (await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!"))!.id;
const friday: Slot = { date: "2026-12-18", time: "11:00" };
const book: PendingAction = { type: "book", doctorId: "nadia", slot: friday };

// Compare bookings without database ids, which change after a reset.
const snapshot = async () =>
  (await clinic.getAllAppointments()).map((a) =>
    [a.patientName, a.doctorId, a.date, a.time, a.status, a.reason].join("|"));

const SEED = [
  "Usama Tariq|kashif|2026-12-16|16:00|BOOKED|",
  "Bilal Hassan|nadia|2026-12-17|11:00|BOOKED|",
  "Rabia Anwar|amna|2026-12-17|11:00|BOOKED|for her child",
];

async function confirm(patientId: number, action: PendingAction) {
  return clinic.confirmPending(patientId, await clinic.createPending(patientId, action));
}

async function moveOf(patientId: number, to: Slot): Promise<PendingAction> {
  const [a] = await clinic.getMyAppointments(patientId);
  return { type: "reschedule", appointmentId: a.id, doctorId: a.doctorId, from: { date: a.date, time: a.time }, to };
}

// 60 s: the first run starts PGlite (WASM Postgres), slow when many test files run in parallel.
beforeEach(() => clinic.resetDemoData(), 60_000);

describe("seed and login", () => {
  it("has exactly the three seeded appointments, none for Hira", async () => {
    expect(await snapshot()).toEqual(SEED);
    expect(await clinic.getMyAppointments(await id("hira"))).toEqual([]);
  });

  it("logs in all 8 demo accounts and nothing else", async () => {
    for (const name of ["reception", "bilal", "usama", "rabia", "hira", "nadia", "kashif", "amna"]) {
      const user = await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!");
      expect(user).not.toBeNull();
      expect(user).not.toHaveProperty("password_hash");
      expect(await clinic.getUserById(user!.id)).toEqual(user);
    }
    expect(await clinic.query("SELECT id FROM users")).toHaveLength(8);
    expect(await clinic.verifyLogin("bilal@shifacare.example", "wrong")).toBeNull();
  });

  it("reset restores the seed and clears history", async () => {
    const hira = await id("hira");
    await confirm(hira, book);
    await clinic.saveChatMessage(hira, { role: "user", content: "hi" });
    await clinic.resetDemoData();
    expect(await snapshot()).toEqual(SEED);
    expect(await clinic.getChangeLog()).toEqual([]);
    expect(await clinic.getChatHistory(hira)).toEqual([]);
  });
});

describe("booking", () => {
  it("changes nothing before confirm, then books and logs", async () => {
    const hira = await id("hira");
    const pendingId = await clinic.createPending(hira, book);
    expect(await snapshot()).toEqual(SEED);
    expect(await clinic.confirmPending(hira, pendingId)).toMatchObject({ ok: true, appointment: { patientName: "Hira Siddiqui" } });
    expect(await clinic.getChangeLog()).toMatchObject([{ action: "BOOKED", newSlot: friday, by: "patient" }]);
    // A second click on the same card does nothing.
    expect(await clinic.confirmPending(hira, pendingId)).toMatchObject({ ok: false, problem: "NOT_FOUND" });
  });

  it("never double-books when two patients confirm at once", async () => {
    const [hira, bilal] = [await id("hira"), await id("bilal")];
    const p1 = await clinic.createPending(hira, book);
    const p2 = await clinic.createPending(bilal, book);
    const results = await Promise.all([clinic.confirmPending(hira, p1), clinic.confirmPending(bilal, p2)]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const failed = results.find((r) => !r.ok)!;
    expect(failed).toMatchObject({ problem: "ALREADY_BOOKED" });
    expect(!failed.ok && failed.alternatives).toEqual([
      { date: "2026-12-18", time: "10:30" },
      { date: "2026-12-18", time: "11:30" },
      { date: "2026-12-18", time: "10:00" },
    ]);
    expect((await clinic.getAllAppointments({ date: friday.date }))).toHaveLength(1);
    expect(await clinic.getChangeLog()).toHaveLength(1);
  });

  it("re-checks the rules at confirm time", async () => {
    const result = await confirm(await id("hira"), { type: "book", doctorId: "kashif", slot: { date: "2026-12-22", time: "16:00" } });
    expect(result).toMatchObject({ ok: false, problem: "DOCTOR_OFF_DAY" });
    expect(await snapshot()).toEqual(SEED);
  });

  it("frees the old slot on reschedule", async () => {
    const bilal = await id("bilal");
    const old: Slot = { date: "2026-12-17", time: "11:00" };
    expect(await confirm(bilal, await moveOf(bilal, friday))).toMatchObject({ ok: true });
    expect(await clinic.checkSlot("nadia", old)).toEqual({ ok: true });
    expect(await clinic.checkSlot("nadia", friday)).toMatchObject({ problem: "ALREADY_BOOKED" });
    expect(await clinic.getChangeLog()).toMatchObject([{ action: "RESCHEDULED", oldSlot: old, newSlot: friday }]);
  });

  it("keeps the old booking when the new slot is taken", async () => {
    const [hira, bilal] = [await id("hira"), await id("bilal")];
    await confirm(hira, book);
    expect(await confirm(bilal, await moveOf(bilal, friday))).toMatchObject({ ok: false, problem: "ALREADY_BOOKED" });
    expect(await clinic.getMyAppointments(bilal)).toMatchObject([{ date: "2026-12-17", time: "11:00" }]);
    expect(await clinic.getOpenPending(bilal)).toBeNull();
  });

  it("cancels and frees the slot", async () => {
    const usama = await id("usama");
    const [a] = await clinic.getMyAppointments(usama);
    const slot = { date: a.date, time: a.time };
    expect(await confirm(usama, { type: "cancel", appointmentId: a.id, doctorId: a.doctorId, slot })).toMatchObject({ ok: true });
    expect(await clinic.getMyAppointments(usama)).toEqual([]);
    expect(await clinic.getAvailableSlots("kashif", slot.date)).toContain(slot.time);
    expect(await clinic.getChangeLog()).toMatchObject([{ action: "CANCELLED", oldSlot: slot, newSlot: null }]);
  });

  it("changes nothing on decline", async () => {
    const hira = await id("hira");
    const pendingId = await clinic.createPending(hira, book);
    await clinic.declinePending(hira, pendingId);
    expect(await clinic.confirmPending(hira, pendingId)).toMatchObject({ problem: "NOT_FOUND" });
    expect(await snapshot()).toEqual(SEED);
  });

  it("only keeps the newest pending request", async () => {
    const hira = await id("hira");
    const older = await clinic.createPending(hira, book);
    const newer = await clinic.createPending(hira, { ...book, slot: { date: "2026-12-18", time: "12:00" } });
    expect((await clinic.getOpenPending(hira))!.id).toBe(newer);
    expect(await clinic.confirmPending(hira, older)).toMatchObject({ problem: "NOT_FOUND" });
  });
});

describe("privacy", () => {
  it("does not let one patient confirm or move another's", async () => {
    const [hira, bilal] = [await id("hira"), await id("bilal")];

    const bilalPending = await clinic.createPending(bilal, book);
    expect(await clinic.confirmPending(hira, bilalPending)).toMatchObject({ problem: "NOT_FOUND" });
    await clinic.declinePending(hira, bilalPending);
    expect((await clinic.getOpenPending(bilal))!.id).toBe(bilalPending);

    // Hira forges a move of Bilal's appointment.
    expect(await confirm(hira, await moveOf(bilal, friday))).toMatchObject({ problem: "NOT_FOUND" });
    expect(await snapshot()).toEqual(SEED);
  });

  it("keeps chats separate and in order", async () => {
    const [hira, bilal] = [await id("hira"), await id("bilal")];
    await clinic.saveChatMessage(hira, { role: "user", content: "one" });
    await clinic.saveChatMessage(hira, { role: "assistant", content: "two" });
    expect((await clinic.getChatHistory(hira)).map((m) => m.content)).toEqual(["one", "two"]);
    expect(await clinic.getChatHistory(bilal)).toEqual([]);
  });
});

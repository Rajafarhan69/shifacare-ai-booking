// Waitlist, running-late and the clinic-today / insights numbers, on in-memory PGlite.
import { beforeEach, describe, expect, it } from "vitest";
import * as clinic from "../../lib/clinic";
import type { DoctorId, PendingAction } from "../../lib/types";

const id = async (name: string) => (await clinic.verifyLogin(`${name}@shifacare.example`, "Demo123!"))!.id;
const confirm = async (patientId: number, action: PendingAction) =>
  clinic.confirmPending(patientId, await clinic.createPending(patientId, action));
const bookDirect = (patientId: number, doctorId: DoctorId, date: string, time: string) =>
  clinic.query(`INSERT INTO appointments (doctor_id, patient_id, date, time) VALUES ($1,$2,$3,$4)`, [doctorId, patientId, date, time]);

async function cancelBilal() {
  const bilal = await id("bilal");
  const [a] = await clinic.getMyAppointments(bilal); // Dr. Nadia, Thu 17 Dec 11:00
  return confirm(bilal, { type: "cancel", appointmentId: a.id, doctorId: a.doctorId, slot: { date: a.date, time: a.time } });
}

beforeEach(() => clinic.resetDemoData(), 60_000);

describe("waitlist", () => {
  it("offers a cancelled slot to the first patient waiting for that doctor and day", async () => {
    const [hira, usama] = [await id("hira"), await id("usama")];
    expect(await clinic.joinWaitlist(hira, "nadia", "2026-12-17")).toMatchObject({ ok: true, already: false });
    expect(await clinic.joinWaitlist(usama, "nadia", "2026-12-17")).toMatchObject({ ok: true });
    expect(await clinic.getNotices(hira)).toEqual([]); // nothing until a slot frees up

    expect(await cancelBilal()).toMatchObject({ ok: true });
    const [notice] = await clinic.getNotices(hira);
    expect(notice).toMatchObject({ offer: { doctorId: "nadia", date: "2026-12-17", time: "11:00" } });
    expect(notice.text).toContain("Dr. Nadia Rehman");
    expect(notice.text).toContain("Thursday 17 December 2026 at 11:00");
    expect(await clinic.getNotices(usama)).toEqual([]); // second in line waits
  });

  it("respects a named time and the doctor", async () => {
    const hira = await id("hira");
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17", "12:00");
    await clinic.joinWaitlist(hira, "amna", "2026-12-17");
    await cancelBilal(); // frees Nadia 11:00, not 12:00, and not Amna
    expect(await clinic.getNotices(hira)).toEqual([]);
  });

  it("offers the old slot when someone reschedules away", async () => {
    const [hira, bilal] = [await id("hira"), await id("bilal")];
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17", "11:00");
    const [a] = await clinic.getMyAppointments(bilal);
    await confirm(bilal, { type: "reschedule", appointmentId: a.id, doctorId: "nadia", from: { date: a.date, time: a.time }, to: { date: "2026-12-18", time: "11:00" } });
    expect((await clinic.getNotices(hira))[0].offer).toEqual({ doctorId: "nadia", date: "2026-12-17", time: "11:00" });
  });

  it("never offers a slot to the patient who freed it", async () => {
    const bilal = await id("bilal");
    await clinic.joinWaitlist(bilal, "nadia", "2026-12-17");
    await cancelBilal();
    expect(await clinic.getNotices(bilal)).toEqual([]);
  });

  it("puts the patient back in line if the slot is taken before they see the notice", async () => {
    const [hira, rabia] = [await id("hira"), await id("rabia")];
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17");
    await cancelBilal();
    await bookDirect(rabia, "nadia", "2026-12-17", "11:00");
    expect(await clinic.getNotices(hira)).toEqual([]);
    expect((await clinic.getInsights()).waitlistCount).toBe(1); // still waiting
  });

  it("closes the waitlist when the patient books that doctor and day", async () => {
    const hira = await id("hira");
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17");
    await cancelBilal();
    const [notice] = await clinic.getNotices(hira);
    expect(await confirm(hira, { type: "book", doctorId: "nadia", slot: { date: notice.offer!.date, time: notice.offer!.time } }))
      .toMatchObject({ ok: true });
    expect(await clinic.getNotices(hira)).toEqual([]);
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
  });

  it("does not add the same request twice, and refuses impossible days", async () => {
    const hira = await id("hira");
    const first = await clinic.joinWaitlist(hira, "nadia", "2026-12-17", "11:00");
    expect(await clinic.joinWaitlist(hira, "nadia", "2026-12-17", "11:00")).toEqual({ ...first, already: true });
    expect(await clinic.joinWaitlist(hira, "kashif", "2026-12-22")).toMatchObject({ ok: false }); // Tuesday
    expect(await clinic.joinWaitlist(hira, "nadia", "2026-12-19")).toMatchObject({ ok: false }); // Saturday
    expect(await clinic.joinWaitlist(hira, "nadia", "2026-12-14")).toMatchObject({ ok: false }); // past
    expect(await clinic.joinWaitlist(hira, "nadia", "2026-12-17", "11:15")).toMatchObject({ ok: false });
  });

  it("lets a patient dismiss only their own notices", async () => {
    const [hira, usama] = [await id("hira"), await id("usama")];
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17");
    await cancelBilal();
    const [notice] = await clinic.getNotices(hira);
    expect(await clinic.dismissNotice(usama, notice.id)).toBe(false);
    expect(await clinic.getNotices(hira)).toHaveLength(1);
    expect(await clinic.dismissNotice(hira, notice.id)).toBe(true);
    expect(await clinic.getNotices(hira)).toEqual([]);
  });

  it("remembers the waitlist question for one message only", async () => {
    const hira = await id("hira");
    await clinic.setWaitlistAsk(hira, "amna", "2026-12-22");
    expect(await clinic.takeWaitlistAsk(hira)).toEqual({ doctorId: "amna", date: "2026-12-22", time: null });
    expect(await clinic.takeWaitlistAsk(hira)).toBeNull();
  });
});

describe("running late, clinic today and insights", () => {
  it("sets, changes and clears a delay for today", async () => {
    await clinic.setDoctorDelay("nadia", 15);
    await clinic.setDoctorDelay("nadia", 30);
    expect(await clinic.getDoctorDelay("nadia")).toBe(30);
    await clinic.setDoctorDelay("nadia", 0);
    expect(await clinic.getDoctorDelay("nadia")).toBe(0);
    await expect(clinic.setDoctorDelay("nadia", -5)).rejects.toThrow();
    await expect(clinic.setDoctorDelay("nadia", 1.5)).rejects.toThrow();
  });

  it("clinic today (Tuesday) shows Nadia and Amna in, Kashif off, and no patient data", async () => {
    await clinic.setDoctorDelay("amna", 15);
    const today = await clinic.clinicToday();
    expect(today).toEqual([
      { doctorId: "nadia", name: "Dr. Nadia Rehman", speciality: "General Physician", inToday: true, start: "10:00", end: "13:00", freeToday: 6, delayMinutes: 0 },
      { doctorId: "kashif", name: "Dr. Kashif Mir", speciality: "Dentist", inToday: false, start: "15:00", end: "18:00", freeToday: 0, delayMinutes: 0 },
      { doctorId: "amna", name: "Dr. Amna Farooq", speciality: "Paediatrician (children)", inToday: true, start: "11:00", end: "14:00", freeToday: 6, delayMinutes: 15 },
    ]);
    expect(JSON.stringify(today)).not.toMatch(/bilal|usama|rabia|hira/i);
  });

  it("insights count real bookings, cancellations and the waitlist", async () => {
    await clinic.joinWaitlist(await id("hira"), "amna", "2026-12-17");
    await cancelBilal();
    const ins = await clinic.getInsights();
    expect(ins.byDoctor).toEqual([{ doctorId: "nadia", booked: 0 }, { doctorId: "kashif", booked: 1 }, { doctorId: "amna", booked: 1 }]);
    expect(ins.byHour.find((h) => h.time === "11:00")).toEqual({ time: "11:00", booked: 1 });
    expect(ins.byHour.find((h) => h.time === "16:00")).toEqual({ time: "16:00", booked: 1 });
    expect(ins.byHour[0]).toEqual({ time: "10:00", booked: 0 });
    expect(ins.byHour.at(-1)).toEqual({ time: "17:30", booked: 0 });
    expect(ins.cancelledToday).toBe(1);
    expect(ins.waitlistCount).toBe(1);
  });

  it("reset clears the waitlist, open questions and delays", async () => {
    const hira = await id("hira");
    await clinic.joinWaitlist(hira, "nadia", "2026-12-17");
    await clinic.setWaitlistAsk(hira, "amna", "2026-12-22");
    await clinic.setDoctorDelay("nadia", 15);
    await clinic.resetDemoData();
    expect((await clinic.getInsights()).waitlistCount).toBe(0);
    expect(await clinic.takeWaitlistAsk(hira)).toBeNull();
    expect(await clinic.getDoctorDelay("nadia")).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { allSlotsFor, checkSlotRules, formatSlot, formatSlotShort } from "../../lib/clinic";
import type { DoctorId } from "../../lib/types";

const check = (doctor: DoctorId, date: string, time: string) =>
  checkSlotRules(doctor, { date, time }, "2026-12-15", "09:00");

describe("slot rules", () => {
  it("is closed on Saturday", () => {
    expect(check("nadia", "2026-12-19", "11:00")).toMatchObject({ ok: false, problem: "CLOSED_WEEKEND" });
  });

  it("knows Dr. Kashif does not work on Tuesdays", () => {
    expect(check("kashif", "2026-12-22", "16:00")).toEqual({
      ok: false,
      problem: "DOCTOR_OFF_DAY",
      message: "Dr. Kashif Mir does not work on Tuesdays. Dr. Kashif works Monday, Wednesday and Friday, 15:00-18:00.",
    });
  });

  it("allows 12:30 for Dr. Nadia but not 13:00", () => {
    expect(check("nadia", "2026-12-18", "12:30")).toEqual({ ok: true });
    expect(check("nadia", "2026-12-18", "13:00")).toMatchObject({ problem: "OUTSIDE_HOURS" });
  });

  it("rejects 11:15", () => {
    expect(check("nadia", "2026-12-18", "11:15")).toMatchObject({ problem: "NOT_ON_SLOT" });
  });

  it("rejects the past, including earlier today", () => {
    expect(check("nadia", "2026-12-14", "11:00")).toMatchObject({ problem: "IN_PAST" });
    expect(checkSlotRules("nadia", { date: "2026-12-15", time: "10:00" }, "2026-12-15", "11:00"))
      .toMatchObject({ problem: "IN_PAST" });
  });

  it("rejects dates that do not exist", () => {
    expect(check("nadia", "2027-02-30", "11:00").ok).toBe(false);
  });

  it("lists and formats slots", () => {
    expect(allSlotsFor("amna", "2026-12-17")).toEqual(["11:00", "11:30", "12:00", "12:30", "13:00", "13:30"]);
    expect(allSlotsFor("amna", "2026-12-18")).toEqual([]);
    expect(formatSlot({ date: "2026-12-18", time: "11:00" })).toBe("Friday 18 December 2026 at 11:00");
    expect(formatSlotShort({ date: "2026-12-18", time: "11:00" })).toBe("Fri 18 Dec 11:00");
  });
});

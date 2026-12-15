import { describe, expect, it } from "vitest";
import { resolveDate, resolveTime } from "../../lib/ai/dates";

const today = "2026-12-15";

describe("resolveDate", () => {
  it.each([
    ["today", "15"], ["aaj", "15"], ["tomorrow", "16"], ["kal", "16"],
    ["day after tomorrow", "17"], ["parson", "17"], ["parso", "17"],
    ["Wednesday", "16"], ["budh", "16"], ["Thursday", "17"], ["jumerat", "17"],
    ["Friday", "18"], ["jumma", "18"], ["Saturday", "19"], ["hafta", "19"],
    ["Sunday", "20"], ["itwar", "20"], ["next Monday", "21"], ["agle peer", "21"],
    ["agle pir", "21"], ["next Tuesday", "22"], ["agle mangal", "22"],
    ["18 dec", "18"], ["18 December", "18"], ["18/12", "18"], ["2026-12-18", "18"],
  ])("resolves %s", (phrase, day) => {
    expect(resolveDate(phrase, today)).toBe(`2026-12-${day}`);
  });

  it("handles calendar rollover and weekdays on or after today", () => {
    expect(resolveDate("parso", "2026-12-31")).toBe("2027-01-02");
    expect(resolveDate("Tuesday", today)).toBe(today);
    expect(resolveDate("mangal", today)).toBe(today);
    expect(resolveDate("Friday", "2026-12-19")).toBe("2026-12-25");
    expect(resolveDate("next Friday", today)).toBe("2026-12-25");
    expect(resolveDate("29/2/2028", today)).toBe("2028-02-29");
    expect(resolveDate("2026-02-29", today)).toBeNull();
    expect(resolveDate("31 April", today)).toBeNull();
  });
});

describe("resolveTime", () => {
  it.each([
    ["4", "16:00"], ["4pm", "16:00"], ["4 baje", "16:00"], ["char baje", "16:00"],
    ["1", "13:00"], ["7", "19:00"], ["8", "08:00"], ["12", "12:00"],
    ["11:30", "11:30"], ["saarhe gyarah", "11:30"], ["4:30pm", "16:30"],
    ["4 a.m.", "04:00"], ["04:00", "04:00"], ["12am", "00:00"], ["17:30", "17:30"],
  ])("resolves %s", (phrase, time) => {
    expect(resolveTime(phrase)).toBe(time);
  });

  it.each(["24:00", "13pm", "11:60", "nothing"])("rejects %s", (phrase) => {
    expect(resolveTime(phrase)).toBeNull();
  });
});

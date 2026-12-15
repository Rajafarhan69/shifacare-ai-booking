import { afterEach, expect, it, vi } from "vitest";
import { detectLanguage, toUrduScript } from "../../lib/ai";
import * as providers from "../../lib/ai/llm";

afterEach(() => vi.restoreAllMocks());

it.each([
  ["   ", "english"], ["When is my visit?", "english"], ["hai", "english"],
  ["مجھے بخار ہے", "urdu"], ["ہے", "english"], ["کیا abcdefg", "urdu"],
  ["کیا abcdefgh", "english"], ["Mujhe bukhar hai", "roman_urdu"],
  ["ji acha one two three four five six seven eight", "roman_urdu"],
  ["ji acha one two three four five six seven eight nine", "english"],
])("detects voice language for %s", (text, expected) => {
  expect(detectLanguage(text)).toBe(expected);
});

it("retries failures and non-Urdu output, then caches the successful script", async () => {
  const gemini = vi.fn().mockRejectedValue(new Error("timeout"));
  const router = vi.fn().mockResolvedValue({ text: "۱۲۳؟" });
  const groq = vi.fn().mockResolvedValue({ text: "  کل 11 بجے  " });
  vi.spyOn(providers, "getLlmChain").mockReturnValue([
    { source: "gemini", json: gemini }, { source: "openrouter", json: router }, { source: "groq", json: groq },
  ]);
  expect(await toUrduScript("kal 11 baje")).toBe("کل 11 بجے");
  expect(await toUrduScript("kal 11 baje")).toBe("کل 11 بجے");
  expect(gemini).toHaveBeenCalledWith(expect.stringContaining("word for word"), "kal 11 baje");
  expect(router).toHaveBeenCalledOnce();
  expect(groq).toHaveBeenCalledOnce();
});

it("throws without Urdu letters and leaves failures retryable", async () => {
  const json = vi.fn().mockResolvedValueOnce({ text: "hello" }).mockResolvedValueOnce({ text: "سلام" });
  vi.spyOn(providers, "getLlmChain").mockReturnValue([{ source: "gemini", json }]);
  await expect(toUrduScript("salam")).rejects.toThrow(/Urdu/);
  expect(await toUrduScript("salam")).toBe("سلام");
});

it("evicts the least recently used entry after 64 successful results", async () => {
  const json = vi.fn().mockResolvedValue({ text: "وقت" });
  vi.spyOn(providers, "getLlmChain").mockReturnValue([{ source: "gemini", json }]);
  for (let i = 0; i < 64; i++) await toUrduScript("waqt " + i);
  await toUrduScript("waqt 0");
  await toUrduScript("waqt 64");
  await toUrduScript("waqt 0");
  expect(json).toHaveBeenCalledTimes(65);
  await toUrduScript("waqt 1");
  expect(json).toHaveBeenCalledTimes(66);
});

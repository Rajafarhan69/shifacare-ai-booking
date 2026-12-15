import { afterEach, expect, it, vi } from "vitest";

const { generateContent, createCompletion } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  createCompletion: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: createCompletion } };
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("skips unconfigured providers and stops using Gemini after its estimated spend reaches the cap", async () => {
  vi.stubEnv("GEMINI_API_KEY", undefined);
  vi.stubEnv("OPENROUTER_API_KEY", undefined);
  vi.stubEnv("GROQ_API_KEY", undefined);
  vi.stubEnv("AI_SPEND_CAP_USD", "5");
  const { getLlmChain } = await import("../../lib/ai/llm");
  expect(getLlmChain()).toEqual([]);

  vi.stubEnv("GEMINI_API_KEY", "test-gemini");
  vi.stubEnv("OPENROUTER_API_KEY", "test-openrouter");
  vi.stubEnv("GROQ_API_KEY", "test-groq");
  generateContent.mockResolvedValue({
    text: '{"kind":"unclear","question":"What day?"}',
    usageMetadata: { promptTokenCount: 10_000_000, candidatesTokenCount: 400_000, thoughtsTokenCount: 400_000 },
  });
  createCompletion.mockResolvedValue({ choices: [{ message: { content: '{"kind":"decline"}' } }] });
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const chain = getLlmChain();
  expect(chain.map((client) => client.source)).toEqual(["gemini", "openrouter", "groq"]);

  await expect(chain[0].json("system", "patient")).resolves.toEqual({ kind: "unclear", question: "What day?" });
  expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({
    config: expect.objectContaining({ abortSignal: expect.any(AbortSignal), responseMimeType: "application/json" }),
  }));
  expect(log).toHaveBeenCalledWith(expect.stringContaining("$5.000000"));
  expect(getLlmChain().map((client) => client.source)).toEqual(["openrouter", "groq"]);
  await expect(chain[0].json("system", "patient")).rejects.toThrow("Gemini spend cap reached");
  expect(generateContent).toHaveBeenCalledOnce();

  await expect(chain[1].json("system", "patient")).resolves.toEqual({ kind: "decline" });
  expect(createCompletion).toHaveBeenCalledWith(
    expect.objectContaining({ model: expect.stringMatching(/:free$/), response_format: { type: "json_object" } }),
    { signal: expect.any(AbortSignal) },
  );
});

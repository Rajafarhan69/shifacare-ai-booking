import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { AI_SPEND_CAP_USD } from "../config";
import type { InterpretResult } from "../types";

export interface LlmClient {
  json(system: string, user: string): Promise<unknown>;
}

type Provider = Exclude<InterpretResult["source"], "offline">;
type ProviderClient = LlmClient & { source: Provider };

const timeoutMs = 8_000;
const geminiModel = "gemini-3.5-flash-lite";
// USD per million tokens for this model's standard text requests.
const geminiInputRate = 0.30;
const geminiOutputRate = 2.50;
let geminiSpendUsd = 0;

function gemini(apiKey: string): ProviderClient {
  return {
    source: "gemini",
    async json(system, user) {
      if (geminiSpendUsd >= AI_SPEND_CAP_USD) throw new Error("Gemini spend cap reached");
      // No server-side deadline: Gemini rejects deadlines under 10 s. Our own 8 s abort below still applies.
      const client = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } });
      const response = await client.models.generateContent({
        model: geminiModel,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          abortSignal: AbortSignal.timeout(timeoutMs),
          maxOutputTokens: 512,
        },
      });
      const usage = response.usageMetadata;
      const input = usage?.promptTokenCount ?? 0;
      const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
      geminiSpendUsd += (input * geminiInputRate + output * geminiOutputRate) / 1_000_000;
      console.info(`[ShifaCare AI] Gemini estimated total spend: $${geminiSpendUsd.toFixed(6)}`);
      return JSON.parse(response.text ?? "");
    },
  };
}

function compatible(source: "openrouter" | "groq", apiKey: string, baseURL: string, model: string): ProviderClient {
  return {
    source,
    async json(system, user) {
      const client = new OpenAI({ apiKey, baseURL, timeout: timeoutMs, maxRetries: 0 });
      const response = await client.chat.completions.create({
        model,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_object" },
        max_completion_tokens: 512,
        ...(source === "groq" ? { reasoning_effort: "low" as const } : {}),
      }, { signal: AbortSignal.timeout(timeoutMs) });
      return JSON.parse(response.choices[0]?.message.content ?? "");
    },
  };
}

export function getLlmChain(): ProviderClient[] {
  const chain: ProviderClient[] = [];
  const { GEMINI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY } = process.env;
  if (GEMINI_API_KEY && geminiSpendUsd < AI_SPEND_CAP_USD) chain.push(gemini(GEMINI_API_KEY));
  if (OPENROUTER_API_KEY) chain.push(compatible("openrouter", OPENROUTER_API_KEY,
    "https://openrouter.ai/api/v1", "google/gemma-4-26b-a4b-it:free"));
  if (GROQ_API_KEY) chain.push(compatible("groq", GROQ_API_KEY,
    "https://api.groq.com/openai/v1", "openai/gpt-oss-20b"));
  return chain;
}

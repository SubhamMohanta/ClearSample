import { ApiError } from "@google/genai";
import { describe, expect, it } from "vitest";
import { toErrorResponse } from "@/lib/api-handler";
import { parseEnv } from "@/lib/env";
import { chatRequestSchema, MAX_HISTORY_TURNS } from "@/modules/ai/assistant.service";
import {
  AiProviderError,
  AiRateLimitError,
  MockAiProvider,
  mapGeminiError,
} from "@/modules/ai/provider";
import { executeTool, getToolDeclarations, TOOL_NAMES } from "@/modules/ai/tools";

const base = {
  DATABASE_URL: "postgresql://user:pw@localhost:5432/db",
  AUTH_SECRET: "0123456789abcdef0123456789abcdef",
};

describe("AI environment variables", () => {
  it("defaults to the mock provider without a Gemini key", () => {
    const env = parseEnv(base);
    expect(env.AI_PROVIDER).toBe("mock");
    expect(env.GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(env.GEMINI_EMBEDDING_MODEL).toBe("gemini-embedding-001");
  });

  it("defaults to Gemini when a key is set, and an empty key counts as unset", () => {
    expect(parseEnv({ ...base, GEMINI_API_KEY: "test-key" }).AI_PROVIDER).toBe("gemini");
    expect(parseEnv({ ...base, GEMINI_API_KEY: "" }).AI_PROVIDER).toBe("mock");
  });

  it("lets AI_PROVIDER=mock override a configured key", () => {
    expect(parseEnv({ ...base, GEMINI_API_KEY: "k", AI_PROVIDER: "mock" }).AI_PROVIDER).toBe("mock");
  });

  it("requires a key when Gemini is chosen explicitly", () => {
    expect(() => parseEnv({ ...base, AI_PROVIDER: "gemini" })).toThrow(/GEMINI_API_KEY/);
    expect(() => parseEnv({ ...base, AI_PROVIDER: "openai" })).toThrow(/AI_PROVIDER/);
  });

  it("never prints the key in an error", () => {
    try {
      parseEnv({ GEMINI_API_KEY: "super-secret-gemini-key" });
      expect.unreachable("parseEnv should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("super-secret-gemini-key");
    }
  });
});

describe("Gemini error mapping", () => {
  it("maps a 429 to AiRateLimitError with the suggested retry delay", () => {
    const error = mapGeminiError(
      new ApiError({
        status: 429,
        message: '{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"retryDelay":"31s"}]}}',
      }),
    );
    expect(error).toBeInstanceOf(AiRateLimitError);
    expect((error as AiRateLimitError).retryAfterSeconds).toBe(31);
  });

  it("recognises a quota message even without a status", () => {
    expect(mapGeminiError(new Error("RESOURCE_EXHAUSTED: quota exceeded"))).toBeInstanceOf(
      AiRateLimitError,
    );
  });

  it("maps other failures to a 503 AiProviderError", () => {
    const error = mapGeminiError(new ApiError({ status: 500, message: "internal" }));
    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).statusCode).toBe(503);
  });

  it("turns AiRateLimitError into a friendly HTTP 429, not a 500", async () => {
    const response = toErrorResponse(new AiRateLimitError(20));
    expect(response.status).toBe(429);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.message).toMatch(/try again/i);
    expect(body.error.details).toEqual({ retryAfterSeconds: 20 });
  });
});

describe("tool argument validation (no database needed)", () => {
  const guest = { userId: null, role: null };
  const producer = { userId: "6f1b8c2e-1111-4a5b-9c3d-000000000001", role: "PRODUCER" as const };

  it("declares exactly the four read-only tools", () => {
    expect([...TOOL_NAMES].sort()).toEqual([
      "explain_licensing_workflow",
      "get_my_licensing_requests",
      "search_samples",
      "summarize_request_terms",
    ]);
    expect(getToolDeclarations()).toHaveLength(4);
  });

  it("refuses an unknown tool", async () => {
    expect(await executeTool("approve_request", {}, producer)).toMatchObject({
      ok: false,
      error: "UNKNOWN_TOOL",
    });
  });

  it("refuses a userId or role smuggled into the arguments", async () => {
    for (const args of [{ userId: "someone-else" }, { role: "ADMIN" }, { status: "PENDING", producerId: "x" }]) {
      expect(await executeTool("get_my_licensing_requests", args, producer)).toMatchObject({
        ok: false,
        error: "INVALID_ARGUMENTS",
      });
    }
  });

  it("rejects malformed arguments safely", async () => {
    const cases: Array<[string, unknown]> = [
      ["summarize_request_terms", { requestId: "not-a-uuid" }],
      ["summarize_request_terms", {}],
      ["search_samples", { minBpm: "fast" }],
      ["search_samples", { minBpm: 150, maxBpm: 90 }],
      ["search_samples", { limit: 500 }],
      ["explain_licensing_workflow", { question: "" }],
      ["get_my_licensing_requests", { status: "DONE" }],
      ["search_samples", "a string instead of an object"],
    ];
    for (const [name, args] of cases) {
      const result = await executeTool(name, args, producer);
      expect(result, name).toMatchObject({ ok: false, error: "INVALID_ARGUMENTS" });
    }
  });

  it("refuses private tools for guests before touching any data", async () => {
    expect(await executeTool("get_my_licensing_requests", {}, guest)).toMatchObject({
      ok: false,
      error: "AUTH_REQUIRED",
    });
    expect(
      await executeTool("summarize_request_terms", { requestId: producer.userId }, guest),
    ).toMatchObject({ ok: false, error: "AUTH_REQUIRED" });
  });
});

describe("chat request validation", () => {
  it("keeps only the last 6 history turns", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `turn ${i}`,
    }));
    const parsed = chatRequestSchema.parse({ message: "hi", history });
    expect(parsed.history).toHaveLength(MAX_HISTORY_TURNS);
    expect(parsed.history[0]?.content).toBe("turn 4");
  });

  it("rejects empty, oversized and unexpected input", () => {
    expect(chatRequestSchema.safeParse({ message: "  " }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: "x".repeat(2001) }).success).toBe(false);
    expect(chatRequestSchema.safeParse({ message: "hi", userId: "x" }).success).toBe(false);
    expect(
      chatRequestSchema.safeParse({ message: "hi", history: [{ role: "system", content: "x" }] })
        .success,
    ).toBe(false);
  });
});

describe("MockAiProvider", () => {
  it("replays a script, including errors", async () => {
    const provider = new MockAiProvider({
      script: [{ text: "first" }, { error: new AiRateLimitError() }],
    });
    const input = { systemInstruction: "", messages: [], tools: [] };
    expect((await provider.generateWithTools(input)).text).toBe("first");
    await expect(provider.generateWithTools(input)).rejects.toBeInstanceOf(AiRateLimitError);
  });

  it("chooses a tool from the question and reports token usage", async () => {
    const provider = new MockAiProvider();
    const turn = await provider.generateWithTools({
      systemInstruction: "",
      messages: [{ role: "user", text: "How does a counteroffer work?" }],
      tools: getToolDeclarations(),
    });
    expect(turn.toolCalls[0]?.name).toBe("explain_licensing_workflow");
    expect(turn.usage.totalTokens).toBeGreaterThan(0);
  });
});

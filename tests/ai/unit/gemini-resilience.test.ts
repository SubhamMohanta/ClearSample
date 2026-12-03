import { ApiError, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/env";
import {
  AiProviderError,
  AiRateLimitError,
  classifyUpstreamError,
  describeUpstreamError,
  EMBEDDING_DIMENSIONS,
  GeminiProvider,
  type GeminiModelsClient,
  type GeminiProviderOptions,
} from "@/modules/ai/provider";

/** Real error bodies, as the Gemini API returns them. */
const overloaded = () =>
  new ApiError({
    status: 503,
    message:
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
  });
const internal = () =>
  new ApiError({ status: 500, message: '{"error":{"code":500,"message":"Internal error.","status":"INTERNAL"}}' });
const quota = () =>
  new ApiError({
    status: 429,
    message: '{"error":{"code":429,"message":"Quota exceeded.","status":"RESOURCE_EXHAUSTED"}}',
  });
const badRequest = () =>
  new ApiError({
    status: 400,
    message: '{"error":{"code":400,"message":"Invalid thinking level.","status":"INVALID_ARGUMENT"}}',
  });
const forbidden = () =>
  new ApiError({
    status: 403,
    message: '{"error":{"code":403,"message":"API key not valid.","status":"PERMISSION_DENIED"}}',
  });

function answer(text: string): GenerateContentResponse {
  return {
    candidates: [{ content: { role: "model", parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
  } as GenerateContentResponse;
}

type Step = Error | GenerateContentResponse;

/** A fake SDK client that replays `steps`, recording which model each call used. */
function setup(steps: Step[], options: Partial<GeminiProviderOptions> = {}) {
  const models: string[] = [];
  const requests: GenerateContentParameters[] = [];
  const sleeps: number[] = [];
  const logs: { message: string; details: Record<string, unknown> }[] = [];
  let clock = 1_000_000;

  const client: GeminiModelsClient = {
    async generateContent(params) {
      models.push(params.model);
      requests.push(params);
      const step = steps.shift();
      if (!step) throw new Error("The test ran out of scripted responses.");
      if (step instanceof Error) throw step;
      return step;
    },
    async embedContent(params) {
      models.push(params.model);
      const step = steps.shift();
      if (step instanceof Error) throw step;
      const count = Array.isArray(params.contents) ? params.contents.length : 1;
      return { embeddings: Array.from({ length: count }, () => ({ values: new Array(EMBEDDING_DIMENSIONS).fill(1) })) };
    },
  };

  const provider = new GeminiProvider({
    apiKey: "test-key",
    chatModel: "primary-model",
    embeddingModel: "embedding-model",
    fallbackModel: "fallback-model",
    client,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    random: () => 0.5, // no jitter: delays equal their base value
    now: () => clock,
    logUpstreamErrors: true,
    logError: (message, details) => logs.push({ message, details }),
    ...options,
  });

  return {
    provider,
    models,
    requests,
    sleeps,
    logs,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const input = { systemInstruction: "system", messages: [{ role: "user" as const, text: "hi" }], tools: [] };

describe("GeminiProvider retries", () => {
  it("retries a transient 503 and succeeds on the same model", async () => {
    const { provider, models, sleeps } = setup([overloaded(), answer("hello")]);

    const turn = await provider.generateWithTools(input);

    expect(turn.text).toBe("hello");
    expect(turn.model).toBe("primary-model");
    expect(models).toEqual(["primary-model", "primary-model"]);
    expect(sleeps).toEqual([1000]);
  });

  it("backs off about 1s then about 2.5s across two retries, for 503 and 500", async () => {
    const { provider, models, sleeps } = setup([overloaded(), internal(), answer("third time")]);

    expect((await provider.generateWithTools(input)).text).toBe("third time");
    expect(models).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2500]);
  });

  it("adds jitter of at most 25% either way", async () => {
    const low = setup([overloaded(), overloaded(), answer("ok")], { random: () => 0 });
    await low.provider.generateWithTools(input);
    expect(low.sleeps).toEqual([750, 1875]);

    const high = setup([overloaded(), overloaded(), answer("ok")], { random: () => 1 });
    await high.provider.generateWithTools(input);
    expect(high.sleeps).toEqual([1250, 3125]);
  });

  it("retries a request that never got an HTTP answer (timeout, network)", async () => {
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const { provider, models } = setup([timeout, answer("ok")]);

    expect((await provider.generateWithTools(input)).text).toBe("ok");
    expect(models).toEqual(["primary-model", "primary-model"]);
  });

  it("does not retry or fall back on a 400 or 403", async () => {
    for (const error of [badRequest(), forbidden()]) {
      const { provider, models, sleeps } = setup([error, answer("never reached")]);

      await expect(provider.generateWithTools(input)).rejects.toBeInstanceOf(AiProviderError);
      expect(models).toEqual(["primary-model"]);
      expect(sleeps).toEqual([]);
    }
  });

  it("retries transient failures when embedding, without switching model", async () => {
    const { provider, models, sleeps } = setup([overloaded()]);

    const [vector] = await provider.embedText(["hello"], "query");

    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(models).toEqual(["embedding-model", "embedding-model"]);
    expect(sleeps).toEqual([1000]);
  });
});

describe("GeminiProvider fallback model", () => {
  it("uses the fallback when the primary stays unavailable after its retries", async () => {
    const { provider, models, sleeps } = setup([overloaded(), overloaded(), overloaded(), answer("from fallback")]);

    const turn = await provider.generateWithTools(input);

    expect(turn.text).toBe("from fallback");
    expect(turn.model).toBe("fallback-model");
    expect(models).toEqual(["primary-model", "primary-model", "primary-model", "fallback-model"]);
    expect(sleeps).toEqual([1000, 2500]);
    expect(turn.usage).toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15 });
  });

  it("goes straight to the fallback on a 429 quota error, without retrying the primary", async () => {
    const { provider, models, sleeps } = setup([quota(), answer("from fallback")]);

    const turn = await provider.generateWithTools(input);

    expect(turn.model).toBe("fallback-model");
    expect(models).toEqual(["primary-model", "fallback-model"]);
    expect(sleeps).toEqual([]);
  });

  it("sends the same request to the fallback, with low thinking", async () => {
    const { provider, requests } = setup([quota(), answer("ok")]);
    await provider.generateWithTools(input);

    const [primary, fallback] = requests;
    expect(fallback?.contents).toEqual(primary?.contents);
    expect(fallback?.config?.systemInstruction).toBe("system");
    expect(primary?.config?.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(fallback?.config?.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
  });

  it("skips the primary for a minute after a failover, then tries it again", async () => {
    const { provider, models, advance } = setup([quota(), answer("fallback 1"), answer("fallback 2"), answer("primary back")]);

    await provider.generateWithTools(input);
    // The next tool hop does not pay for the primary's retries again.
    expect((await provider.generateWithTools(input)).model).toBe("fallback-model");
    advance(60_001);
    expect((await provider.generateWithTools(input)).model).toBe("primary-model");

    expect(models).toEqual(["primary-model", "fallback-model", "fallback-model", "primary-model"]);
  });

  it("does not retry a model that already hung: a slow timeout goes straight to the fallback", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const models: string[] = [];
    // Use one shared clock for both the provider and the hanging request.
    let clock = 0;
    const provider = new GeminiProvider({
      apiKey: "k",
      chatModel: "primary-model",
      embeddingModel: "e",
      fallbackModel: "fallback-model",
      now: () => clock,
      sleep: async () => {},
      client: {
        embedContent: async () => ({}),
        generateContent: async (params) => {
          models.push(params.model);
          if (params.model === "primary-model") {
            clock += 20_000;
            throw timeout;
          }
          return answer("from fallback");
        },
      },
    });

    const turn = await provider.generateWithTools(input);
    expect(turn.model).toBe("fallback-model");
    expect(models).toEqual(["primary-model", "fallback-model"]);
  });

  it("tries the fallback only once, and reports 503 when both models are overloaded", async () => {
    const { provider, models } = setup([overloaded(), overloaded(), overloaded(), overloaded()]);

    const error = await provider.generateWithTools(input).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).statusCode).toBe(503);
    expect((error as AiProviderError).providerStatus).toBe(503);
    expect(models).toEqual(["primary-model", "primary-model", "primary-model", "fallback-model"]);
  });

  it("reports a friendly 429 when quota is the reason on either model", async () => {
    const both = setup([quota(), quota()]);
    await expect(both.provider.generateWithTools(input)).rejects.toBeInstanceOf(AiRateLimitError);

    const primaryOnly = setup([quota(), overloaded()]);
    await expect(primaryOnly.provider.generateWithTools(input)).rejects.toBeInstanceOf(AiRateLimitError);
  });

  it("has no fallback when none is configured or it equals the primary", async () => {
    for (const fallbackModel of [undefined, "primary-model"]) {
      const { provider, models } = setup([quota(), answer("never reached")], { fallbackModel });
      await expect(provider.generateWithTools(input)).rejects.toBeInstanceOf(AiRateLimitError);
      expect(models).toEqual(["primary-model"]);
    }
  });
});

describe("upstream error logging", () => {
  it("logs the exact status, code and message of every failed attempt", async () => {
    const { provider, logs } = setup([overloaded(), answer("ok")]);
    await provider.generateWithTools(input);

    expect(logs).toEqual([
      {
        message: "generateContent failed",
        details: {
          model: "primary-model",
          attempt: 1,
          status: 503,
          code: "UNAVAILABLE",
          message: "This model is currently experiencing high demand.",
          next: "retry",
        },
      },
    ]);
  });

  it("logs the failover and the model it switched to", async () => {
    const { provider, logs } = setup([quota(), answer("ok")]);
    await provider.generateWithTools(input);

    expect(logs.at(-1)).toEqual({
      message: "falling back to another model",
      details: { from: "primary-model", to: "fallback-model", because: "quota" },
    });
  });

  it("writes to console.error by default, and stays silent when logging is off", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const loud = setup([badRequest()], { logError: undefined });
      await loud.provider.generateWithTools(input).catch(() => {});
      expect(spy).toHaveBeenCalledWith(
        "[ai:gemini] generateContent failed",
        expect.objectContaining({ status: 400, code: "INVALID_ARGUMENT", message: "Invalid thinking level." }),
      );

      spy.mockClear();
      const quiet = setup([badRequest()], { logError: undefined, logUpstreamErrors: false });
      await quiet.provider.generateWithTools(input).catch(() => {});
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("never logs the API key", async () => {
    const { provider, logs } = setup([forbidden()]);
    await provider.generateWithTools(input).catch(() => {});
    expect(JSON.stringify(logs)).not.toContain("test-key");
  });
});

describe("describeUpstreamError and classifyUpstreamError", () => {
  it("reads Google's JSON error body", () => {
    expect(describeUpstreamError(overloaded())).toEqual({
      status: 503,
      code: "UNAVAILABLE",
      message: "This model is currently experiencing high demand.",
    });
  });

  it("reads network error codes", () => {
    const network = Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } });
    expect(describeUpstreamError(network)).toEqual({ status: undefined, code: "ECONNRESET", message: "fetch failed" });
  });

  it("classifies by status", () => {
    expect(classifyUpstreamError({ status: 503, message: "" })).toBe("transient");
    expect(classifyUpstreamError({ status: 500, message: "" })).toBe("transient");
    expect(classifyUpstreamError({ message: "fetch failed" })).toBe("transient");
    expect(classifyUpstreamError({ status: 429, message: "" })).toBe("quota");
    expect(classifyUpstreamError({ status: 400, message: "" })).toBe("client");
    expect(classifyUpstreamError({ status: 403, message: "" })).toBe("client");
    expect(classifyUpstreamError({ status: 404, message: "" })).toBe("client");
  });
});

describe("GEMINI_FALLBACK_MODEL", () => {
  const base = {
    DATABASE_URL: "postgresql://user:pw@localhost:5432/db",
    AUTH_SECRET: "0123456789abcdef0123456789abcdef",
  };

  it("defaults to gemini-3.5-flash-lite and can be overridden", () => {
    expect(parseEnv(base).GEMINI_FALLBACK_MODEL).toBe("gemini-3.5-flash-lite");
    expect(parseEnv({ ...base, GEMINI_FALLBACK_MODEL: "" }).GEMINI_FALLBACK_MODEL).toBe("gemini-3.5-flash-lite");
    expect(parseEnv({ ...base, GEMINI_FALLBACK_MODEL: "other" }).GEMINI_FALLBACK_MODEL).toBe("other");
  });
});

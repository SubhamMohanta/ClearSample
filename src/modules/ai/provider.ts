import {
  ApiError,
  type Content,
  type EmbedContentParameters,
  type EmbedContentResponse,
  FunctionCallingConfigMode,
  type GenerateContentParameters,
  type GenerateContentResponse,
  GoogleGenAI,
  type Part,
  ThinkingLevel,
} from "@google/genai";
import { getEnv } from "@/lib/env";
import { AppError, ERROR_CODES } from "@/lib/errors";

/**
 * The AI model provider behind the assistant.
 *
 * Everything else in src/modules/ai talks to the `AiProvider` interface, never
 * to a vendor SDK, so the provider can be swapped (or mocked in tests) without
 * touching the retrieval, tool or assistant code.
 *
 *   GeminiProvider  Google's Gemini API through the official @google/genai SDK.
 *   MockAiProvider  Deterministic and offline: no network, no API key, no cost.
 */

/** Every stored and compared vector has exactly this many dimensions. */
export const EMBEDDING_DIMENSIONS = 768;

// ─────────────────────────── Shared types ───────────────────────────

/** A tool the model may ask to call. `parameters` is a JSON Schema object. */
export type AiToolDeclaration = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type AiToolCall = {
  /** Provider-assigned id, echoed back with the result when present. */
  id?: string;
  name: string;
  args: Record<string, unknown>;
};

export type AiToolResult = {
  id?: string;
  name: string;
  response: Record<string, unknown>;
};

/**
 * One message of a conversation, in a provider-neutral shape.
 * A model message keeps the provider's own raw content in `raw`, so it can be
 * sent back exactly as received (Gemini requires its thought signatures to be
 * returned unchanged during multi-step function calling).
 */
export type AiMessage =
  | { role: "user"; text: string }
  | { role: "model"; text: string; toolCalls?: AiToolCall[]; raw?: unknown }
  | { role: "tool"; results: AiToolResult[] };

export type AiTokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type AiTurn = {
  text: string;
  toolCalls: AiToolCall[];
  usage: AiTokenUsage;
  /** Provider-native content of this turn, to be echoed back in the next request. */
  raw?: unknown;
  /** The model that actually answered, when it differs from `chatModel` (a fallback). */
  model?: string;
};

export type GenerateWithToolsInput = {
  systemInstruction: string;
  messages: AiMessage[];
  tools: AiToolDeclaration[];
  /**
   * "none" keeps the tools declared (the history may contain earlier calls)
   * but forbids new calls, forcing a plain text answer. Default "auto".
   */
  toolMode?: "auto" | "none";
};

/** Documents are embedded for storage; queries are embedded for searching. */
export type EmbeddingPurpose = "document" | "query";

export interface AiProvider {
  readonly name: "gemini" | "mock";
  readonly chatModel: string;
  readonly embeddingModel: string;
  /** Returns one L2-normalised, 768-dimensional vector per input text, in order. */
  embedText(texts: string[], purpose: EmbeddingPurpose): Promise<number[][]>;
  generateWithTools(input: GenerateWithToolsInput): Promise<AiTurn>;
}

// ─────────────────────────── Errors ───────────────────────────

/**
 * The provider refused because a quota or rate limit was reached. It is an
 * AppError with status 429, so the API returns a friendly 429 instead of a 500.
 */
export class AiRateLimitError extends AppError {
  readonly retryAfterSeconds?: number;

  constructor(retryAfterSeconds?: number) {
    super(
      429,
      ERROR_CODES.RATE_LIMITED,
      "The AI assistant is busy right now (its free usage quota was reached). Please try again in a minute.",
      retryAfterSeconds === undefined ? undefined : { retryAfterSeconds },
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** The provider's safety filter refused the prompt or the answer. */
export class AiBlockedError extends Error {
  constructor(readonly reason: string) {
    super(`The AI provider blocked the request (${reason}).`);
    this.name = "AiBlockedError";
  }
}

/** Any other provider failure (network, bad configuration, 5xx). Logged; the client sees 503. */
export class AiProviderError extends AppError {
  readonly providerStatus?: number;

  constructor(providerStatus?: number) {
    super(
      503,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      "The AI assistant is unavailable right now. Please try again later.",
    );
    this.providerStatus = providerStatus;
  }
}

/** Reads "retryDelay": "31s" from a Gemini quota error message, when present. */
function parseRetryDelaySeconds(message: string): number | undefined {
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
  return match?.[1] ? Math.ceil(Number(match[1])) : undefined;
}

/**
 * Converts anything the Gemini SDK throws into one of the typed errors above.
 * Exported for tests.
 */
export function mapGeminiError(error: unknown): Error {
  if (error instanceof AiRateLimitError || error instanceof AiProviderError) return error;
  if (error instanceof AiBlockedError) return error;

  const status = error instanceof ApiError ? error.status : undefined;
  const message = error instanceof Error ? error.message : String(error);

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return new AiRateLimitError(parseRetryDelaySeconds(message));
  }
  return new AiProviderError(status);
}

// ─────────────────────────── Vector helpers ───────────────────────────

/**
 * Scales a vector to length 1. Gemini only pre-normalises full 3072-dimension
 * embeddings; truncated ones (768 here) must be normalised before cosine
 * comparison. A zero vector is returned unchanged rather than divided by 0.
 */
export function l2Normalize(vector: readonly number[]): number[] {
  let sumOfSquares = 0;
  for (const value of vector) sumOfSquares += value * value;
  const length = Math.sqrt(sumOfSquares);
  if (length === 0 || !Number.isFinite(length)) return [...vector];
  return vector.map((value) => value / length);
}

/** Cosine similarity of two vectors of equal length. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) throw new Error("Vectors must have the same length.");
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}

function assertDimensions(vector: number[]): number[] {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected a ${EMBEDDING_DIMENSIONS}-dimension embedding, received ${vector.length}.`,
    );
  }
  return vector;
}

// ─────────────────────────── Gemini ───────────────────────────

/** Gemini accepts several texts per embedContent call; keep each call small. */
const GEMINI_EMBED_BATCH_SIZE = 20;

function toGeminiContents(messages: AiMessage[]): Content[] {
  return messages.map((message): Content => {
    if (message.role === "user") return { role: "user", parts: [{ text: message.text }] };
    if (message.role === "tool") {
      return {
        role: "user",
        parts: message.results.map(
          (result): Part => ({
            functionResponse: { id: result.id, name: result.name, response: result.response },
          }),
        ),
      };
    }
    // Echo the model's own content back untouched (keeps thought signatures).
    if (message.raw && typeof message.raw === "object") return message.raw as Content;
    const parts: Part[] = [];
    if (message.text) parts.push({ text: message.text });
    for (const call of message.toolCalls ?? []) {
      parts.push({ functionCall: { id: call.id, name: call.name, args: call.args } });
    }
    return { role: "model", parts };
  });
}

function readUsage(response: GenerateContentResponse): AiTokenUsage {
  const usage = response.usageMetadata;
  const promptTokens = usage?.promptTokenCount ?? 0;
  // Thinking tokens are billed as output, so they count as completion tokens.
  const completionTokens = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  return {
    promptTokens,
    completionTokens,
    totalTokens: usage?.totalTokenCount ?? promptTokens + completionTokens,
  };
}

/** The part of the Gemini SDK this provider uses. Tests pass a fake. */
export type GeminiModelsClient = {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
  embedContent(params: EmbedContentParameters): Promise<EmbedContentResponse>;
};

/** What the upstream API actually said, before it is wrapped in a friendly error. */
export type UpstreamErrorInfo = {
  /** HTTP status, when the API answered. */
  status?: number;
  /** Google's status word ("UNAVAILABLE", "RESOURCE_EXHAUSTED") or a network code ("ETIMEDOUT"). */
  code?: string;
  message: string;
};

/** Reads status, code and message out of anything the SDK or fetch throws. */
export function describeUpstreamError(error: unknown): UpstreamErrorInfo {
  const raw = error instanceof Error ? error.message : String(error);
  let status = error instanceof ApiError ? error.status : undefined;
  let code: string | undefined;
  let message = raw;

  // The SDK puts Google's JSON error body in the message.
  const jsonStart = raw.indexOf("{");
  if (jsonStart !== -1) {
    try {
      const body = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: unknown; status?: unknown; message?: unknown };
      };
      if (typeof body.error?.status === "string") code = body.error.status;
      if (typeof body.error?.message === "string") message = body.error.message;
      if (status === undefined && typeof body.error?.code === "number") status = body.error.code;
    } catch {
      // Not JSON: keep the raw message.
    }
  }
  if (!code && typeof error === "object" && error !== null) {
    const { name, code: errorCode, cause } = error as { name?: unknown; code?: unknown; cause?: unknown };
    const causeCode = (cause as { code?: unknown } | undefined)?.code;
    if (typeof errorCode === "string") code = errorCode;
    else if (typeof causeCode === "string") code = causeCode;
    else if (name === "AbortError" || name === "TimeoutError") code = "TIMEOUT";
  }
  return { status, code, message: message.slice(0, 1000) };
}

type UpstreamErrorKind =
  /** Overload, server error, timeout or network failure: worth trying again. */
  | "transient"
  /** Quota or rate limit: the same model will keep refusing; another model may not. */
  | "quota"
  /** A bad request, key or model name (400/401/403/404): retrying cannot help. */
  | "client";

export function classifyUpstreamError(info: UpstreamErrorInfo): UpstreamErrorKind {
  if (info.status === 429 || info.code === "RESOURCE_EXHAUSTED" || /quota/i.test(info.message)) {
    return "quota";
  }
  if (info.status !== undefined) return info.status >= 500 ? "transient" : "client";
  // No HTTP status: the request never completed (timeout, DNS, connection reset).
  return "transient";
}

export type GeminiProviderOptions = {
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  /** Tried once when the chat model stays overloaded or out of quota. */
  fallbackModel?: string;
  /** Logs the exact upstream error. Off in production. */
  logUpstreamErrors?: boolean;
  /** Extra attempts on the same model after a transient failure. Default 2. */
  maxRetries?: number;
  /** Base backoff before each retry, in ms. Default [1000, 2500]. */
  retryDelaysMs?: readonly number[];
  /** A single request is abandoned after this long. Default 20 s. */
  requestTimeoutMs?: number;
  /**
   * No further retry starts once a model has already used this much time, so
   * a hanging request goes to the fallback instead of hanging twice more.
   * Default 15 s.
   */
  retryBudgetMs?: number;
  /** After a failover, the fallback model is used directly for this long. Default 60 s. */
  failoverCooldownMs?: number;
  // Seams for tests.
  client?: GeminiModelsClient;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  logError?: (message: string, details: Record<string, unknown>) => void;
};

const DEFAULT_RETRY_DELAYS_MS = [1000, 2500] as const;

export class GeminiProvider implements AiProvider {
  readonly name = "gemini" as const;
  readonly chatModel: string;
  readonly embeddingModel: string;
  readonly fallbackModel: string | undefined;

  private readonly client: GeminiModelsClient;
  private readonly logUpstreamErrors: boolean;
  private readonly maxRetries: number;
  private readonly retryDelaysMs: readonly number[];
  private readonly requestTimeoutMs: number;
  private readonly retryBudgetMs: number;
  private readonly failoverCooldownMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly logError: (message: string, details: Record<string, unknown>) => void;
  /** While now() is before this, the chat model is skipped in favour of the fallback. */
  private primaryUnavailableUntil = 0;

  constructor(options: GeminiProviderOptions) {
    this.chatModel = options.chatModel;
    this.embeddingModel = options.embeddingModel;
    this.fallbackModel =
      options.fallbackModel && options.fallbackModel !== options.chatModel
        ? options.fallbackModel
        : undefined;
    this.logUpstreamErrors = options.logUpstreamErrors ?? false;
    this.maxRetries = options.maxRetries ?? 2;
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 20_000;
    this.retryBudgetMs = options.retryBudgetMs ?? 15_000;
    this.failoverCooldownMs = options.failoverCooldownMs ?? 60_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.logError =
      options.logError ?? ((message, details) => console.error(`[ai:gemini] ${message}`, details));
    // The SDK's own retries are off: retrying is done here, where it is logged and tested.
    this.client =
      options.client ??
      new GoogleGenAI({
        apiKey: options.apiKey,
        httpOptions: { timeout: this.requestTimeoutMs, retryOptions: { attempts: 1 } },
      }).models;
  }

  /** Backoff with +/-25% jitter, so parallel requests do not retry in step. */
  private retryDelay(retryIndex: number): number {
    const base =
      this.retryDelaysMs[Math.min(retryIndex, this.retryDelaysMs.length - 1)] ?? 1000;
    return Math.round(base * (0.75 + this.random() * 0.5));
  }

  /**
   * Runs one upstream call against one model, retrying transient failures.
   * Throws the last raw upstream error, with what kind of failure it was.
   */
  private async withRetries<T>(
    operation: string,
    model: string,
    call: () => Promise<T>,
    maxRetries = this.maxRetries,
  ): Promise<T> {
    const startedAt = this.now();
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (error instanceof AiBlockedError) throw error;
        const info = describeUpstreamError(error);
        const kind = classifyUpstreamError(info);
        const willRetry =
          kind === "transient" &&
          attempt < maxRetries &&
          this.now() - startedAt < this.retryBudgetMs;
        if (this.logUpstreamErrors) {
          this.logError(`${operation} failed`, {
            model,
            attempt: attempt + 1,
            status: info.status,
            code: info.code,
            message: info.message,
            next: willRetry ? "retry" : "give up on this model",
          });
        }
        if (!willRetry) throw new UpstreamFailure(error, info, kind);
        await this.sleep(this.retryDelay(attempt));
      }
    }
  }

  async embedText(texts: string[], purpose: EmbeddingPurpose): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += GEMINI_EMBED_BATCH_SIZE) {
      const batch = texts.slice(start, start + GEMINI_EMBED_BATCH_SIZE);
      let response: EmbedContentResponse;
      try {
        // No fallback model here: vectors from different models cannot be compared.
        response = await this.withRetries("embedContent", this.embeddingModel, () =>
          this.client.embedContent({
            model: this.embeddingModel,
            contents: batch,
            config: {
              taskType: purpose === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
              outputDimensionality: EMBEDDING_DIMENSIONS,
            },
          }),
        );
      } catch (error) {
        throw mapGeminiError(error instanceof UpstreamFailure ? error.original : error);
      }
      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== batch.length) throw new AiProviderError();
      for (const embedding of embeddings) {
        vectors.push(l2Normalize(assertDimensions(embedding.values ?? [])));
      }
    }
    return vectors;
  }

  private generateOnce(model: string, input: GenerateWithToolsInput): Promise<GenerateContentResponse> {
    return this.client.generateContent({
      model,
      contents: toGeminiContents(input.messages),
      config: {
        systemInstruction: input.systemInstruction,
        // Low thinking keeps answers quick and spends less of the free quota.
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 2048,
        ...(input.tools.length > 0
          ? {
              tools: [
                {
                  functionDeclarations: input.tools.map((tool) => ({
                    name: tool.name,
                    description: tool.description,
                    parametersJsonSchema: tool.parameters,
                  })),
                },
              ],
              // The assistant runs every call itself (manual function calling).
              toolConfig: {
                functionCallingConfig: {
                  mode:
                    input.toolMode === "none"
                      ? FunctionCallingConfigMode.NONE
                      : FunctionCallingConfigMode.AUTO,
                },
              },
              automaticFunctionCalling: { disable: true },
            }
          : {}),
      },
    });
  }

  /**
   * Primary model with retries; if it stays overloaded (5xx, timeouts) or out
   * of quota (429), one attempt on the fallback model. A bad request (4xx) is
   * never retried and never sent to the fallback.
   */
  private async generateResilient(
    input: GenerateWithToolsInput,
  ): Promise<{ response: GenerateContentResponse; model: string }> {
    const fallback = this.fallbackModel;
    let primaryFailure: UpstreamFailure | undefined;

    if (!fallback || this.now() >= this.primaryUnavailableUntil) {
      try {
        const response = await this.withRetries("generateContent", this.chatModel, () =>
          this.generateOnce(this.chatModel, input),
        );
        return { response, model: this.chatModel };
      } catch (error) {
        if (!(error instanceof UpstreamFailure)) throw error;
        if (!fallback || error.kind === "client") throw mapGeminiError(error.original);
        primaryFailure = error;
        // Later calls (the next tool hop, the next message) skip the wait.
        this.primaryUnavailableUntil = this.now() + this.failoverCooldownMs;
        if (this.logUpstreamErrors) {
          this.logError("falling back to another model", {
            from: this.chatModel,
            to: fallback,
            because: error.kind,
          });
        }
      }
    }

    try {
      const model = fallback as string;
      const response = await this.withRetries("generateContent", model, () => this.generateOnce(model, input), 0);
      return { response, model };
    } catch (error) {
      if (!(error instanceof UpstreamFailure)) throw error;
      // Report the more useful failure: a quota error on either model is a 429.
      const reported =
        error.kind === "quota" || !primaryFailure ? error : primaryFailure.kind === "quota" ? primaryFailure : error;
      throw mapGeminiError(reported.original);
    }
  }

  async generateWithTools(input: GenerateWithToolsInput): Promise<AiTurn> {
    const { response, model } = await this.generateResilient(input);

    const blockReason = response.promptFeedback?.blockReason;
    if (blockReason) throw new AiBlockedError(String(blockReason));
    const candidate = response.candidates?.[0];
    const finishReason = candidate?.finishReason ? String(candidate.finishReason) : undefined;
    if (finishReason && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(finishReason)) {
      throw new AiBlockedError(finishReason);
    }

    const parts = candidate?.content?.parts ?? [];
    const text = parts
      .filter((part) => typeof part.text === "string" && !part.thought)
      .map((part) => part.text)
      .join("")
      .trim();
    const toolCalls: AiToolCall[] = parts
      .filter((part) => part.functionCall?.name)
      .map((part) => ({
        id: part.functionCall?.id,
        name: part.functionCall?.name ?? "",
        args: part.functionCall?.args ?? {},
      }));

    return { text, toolCalls, usage: readUsage(response), raw: candidate?.content, model };
  }
}

/** Internal: a raw upstream error plus how it was classified. */
class UpstreamFailure extends Error {
  constructor(
    readonly original: unknown,
    readonly info: UpstreamErrorInfo,
    readonly kind: UpstreamErrorKind,
  ) {
    super(info.message);
    this.name = "UpstreamFailure";
  }
}

// ─────────────────────────── Mock ───────────────────────────

/** FNV-1a: a tiny, stable string hash. */
function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how",
  "i", "in", "is", "it", "me", "my", "of", "on", "or", "the", "this", "to", "what", "when",
  "which", "who", "with", "you",
]);

/** Lower-case word tokens without very common words. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !STOP_WORDS.has(word));
}

/**
 * A deterministic "bag of words" embedding: each word adds weight to a few
 * hashed dimensions. Texts that share words get similar vectors, so retrieval
 * tests behave like real semantic search, with no network and no randomness.
 */
export function mockEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = tokenize(text);
  for (const word of words) {
    const hash = hashString(word);
    vector[hash % EMBEDDING_DIMENSIONS] = (vector[hash % EMBEDDING_DIMENSIONS] ?? 0) + 1;
    const second = hashString(`${word}#2`) % EMBEDDING_DIMENSIONS;
    vector[second] = (vector[second] ?? 0) + 0.5;
  }
  // Empty text still gets a valid unit vector.
  if (words.length === 0) vector[0] = 1;
  return l2Normalize(vector);
}

/** Rough token count for the mock: about four characters per token. */
function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/** A scripted reply. Either a turn, or an error to throw for that call. */
export type MockStep = Partial<Pick<AiTurn, "text" | "toolCalls" | "usage" | "model">> | { error: Error };

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Offline provider. By default it picks a tool from keywords in the last user
 * message, then answers from the tool results. Tests can instead pass a
 * `script` of exact replies (or errors), consumed one call at a time.
 */
export class MockAiProvider implements AiProvider {
  readonly name = "mock" as const;
  readonly chatModel = "mock-chat";
  readonly embeddingModel = "mock-embedding";
  /** Every request this provider received, for assertions in tests. */
  readonly calls: GenerateWithToolsInput[] = [];
  private readonly script: MockStep[];

  constructor(options: { script?: MockStep[] } = {}) {
    this.script = [...(options.script ?? [])];
  }

  async embedText(texts: string[]): Promise<number[][]> {
    return texts.map(mockEmbedding);
  }

  async generateWithTools(input: GenerateWithToolsInput): Promise<AiTurn> {
    this.calls.push(input);
    const promptText = input.systemInstruction + JSON.stringify(input.messages);
    const step = this.script.shift();

    if (step && "error" in step) throw step.error;
    if (step) {
      const text = step.text ?? "";
      return {
        text,
        toolCalls: step.toolCalls ?? [],
        model: step.model,
        usage: step.usage ?? {
          promptTokens: estimateTokens(promptText),
          completionTokens: estimateTokens(text),
          totalTokens: estimateTokens(promptText) + estimateTokens(text),
        },
      };
    }

    const turn = this.defaultTurn(input);
    const promptTokens = estimateTokens(promptText);
    const completionTokens = estimateTokens(turn.text + JSON.stringify(turn.toolCalls));
    return {
      ...turn,
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
    };
  }

  private defaultTurn(input: GenerateWithToolsInput): Pick<AiTurn, "text" | "toolCalls"> {
    const last = input.messages.at(-1);

    // After tool results: answer from them.
    if (last?.role === "tool") {
      const lines = last.results.map((result) => {
        const response = result.response;
        if (response.ok === false) return `${result.name}: ${String(response.message ?? response.error)}`;
        return `${result.name}: ${JSON.stringify(response.data).slice(0, 400)}`;
      });
      return {
        text: `Here is what I found in ClearSample's records.\n${lines.join("\n")}`,
        toolCalls: [],
      };
    }

    if (input.toolMode === "none") {
      return { text: "I have gathered what I can from ClearSample's records.", toolCalls: [] };
    }

    const message = last?.role === "user" ? last.text : "";
    const lower = message.toLowerCase();
    const available = new Set(input.tools.map((tool) => tool.name));
    const pick = (name: string, args: Record<string, unknown>) =>
      available.has(name) ? { text: "", toolCalls: [{ id: `mock-${name}`, name, args }] } : null;

    const requestId = UUID_PATTERN.exec(message)?.[0];
    const choice =
      (requestId && /request|terms|offer|summar/.test(lower)
        ? pick("summarize_request_terms", { requestId })
        : null) ??
      (/\bmy\b.*\brequests?\b|\bmy licens/.test(lower) ? pick("get_my_licensing_requests", {}) : null) ??
      (/\b(find|search|looking for|show me)\b|\bsamples?\b|\bbpm\b/.test(lower)
        ? pick("search_samples", { query: message.slice(0, 200) })
        : null) ??
      (/\b(how|why|what)\b|workflow|master|publishing|verif|legal|offer|status/.test(lower)
        ? pick("explain_licensing_workflow", { question: message.slice(0, 500) })
        : null);

    return (
      choice ?? {
        text: "I can help you find samples and understand ClearSample's licensing workflow.",
        toolCalls: [],
      }
    );
  }
}

// ─────────────────────────── Factory ───────────────────────────

let cachedProvider: AiProvider | undefined;

/** The provider selected by AI_PROVIDER (see src/lib/env.ts). */
export function getAiProvider(): AiProvider {
  if (cachedProvider) return cachedProvider;
  const env = getEnv();
  cachedProvider =
    env.AI_PROVIDER === "gemini" && env.GEMINI_API_KEY
      ? new GeminiProvider({
          apiKey: env.GEMINI_API_KEY,
          chatModel: env.GEMINI_MODEL,
          embeddingModel: env.GEMINI_EMBEDDING_MODEL,
          fallbackModel: env.GEMINI_FALLBACK_MODEL,
          // Show the real upstream error while developing; never in production logs.
          logUpstreamErrors: env.NODE_ENV !== "production",
        })
      : new MockAiProvider();
  return cachedProvider;
}

/** Replaces the provider (tests only). Pass undefined to go back to the configured one. */
export function setAiProviderForTesting(provider: AiProvider | undefined): void {
  cachedProvider = provider;
}

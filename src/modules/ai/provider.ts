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
import { keywordRelevance } from "./knowledge-base";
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
  /** Cancels the call (the user closed the chat or pressed Stop). */
  signal?: AbortSignal;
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
  /**
   * Like generateWithTools, but reports the answer text piece by piece as it
   * is generated. Resolves with the complete turn. Optional: callers fall
   * back to generateWithTools when a provider cannot stream.
   */
  streamWithTools?(input: GenerateWithToolsInput, onDelta: (text: string) => void): Promise<AiTurn>;
}

/** True when `error` is the cancellation of `signal` (not a timeout or a network failure). */
export function isAbortedBy(signal: AbortSignal | undefined, error?: unknown): boolean {
  if (!signal?.aborted) return false;
  return error === undefined || error === signal.reason || (error instanceof Error && error.name === "AbortError");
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
  /** Optional so simple fakes can leave it out; without it, streaming falls back to one chunk. */
  generateContentStream?(params: GenerateContentParameters): Promise<AsyncGenerator<GenerateContentResponse>>;
};

const SAFETY_FINISH_REASONS = ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"];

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
    signal?: AbortSignal,
  ): Promise<T> {
    const startedAt = this.now();
    for (let attempt = 0; ; attempt += 1) {
      try {
        signal?.throwIfAborted();
        return await call();
      } catch (error) {
        if (error instanceof AiBlockedError) throw error;
        // Cancelled by the caller: never retried, logged or sent to the fallback.
        if (signal?.aborted) throw signal.reason ?? error;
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
    return this.client.generateContent(this.buildParams(model, input));
  }

  /**
   * Opens a streaming request and waits for its first chunk, so a failure to
   * connect (overload, quota) still goes through retries and the fallback.
   * Once text has started arriving, a failure is reported, never retried:
   * retrying would send the user the same words twice.
   */
  private async openStream(
    model: string,
    input: GenerateWithToolsInput,
  ): Promise<{ stream: AsyncGenerator<GenerateContentResponse>; first: IteratorResult<GenerateContentResponse> }> {
    const open = this.client.generateContentStream;
    if (!open) throw new Error("This Gemini client cannot stream.");
    const stream = await open.call(this.client, this.buildParams(model, input));
    const first = await stream.next();
    return { stream, first };
  }

  private buildParams(model: string, input: GenerateWithToolsInput): GenerateContentParameters {
    return {
      model,
      contents: toGeminiContents(input.messages),
      config: {
        systemInstruction: input.systemInstruction,
        ...(input.signal ? { abortSignal: input.signal } : {}),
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
    };
  }

  /**
   * Primary model with retries; if it stays overloaded (5xx, timeouts) or out
   * of quota (429), one attempt on the fallback model. A bad request (4xx) is
   * never retried and never sent to the fallback; a cancelled one stops at once.
   */
  private async runResilient<T>(
    operation: string,
    signal: AbortSignal | undefined,
    call: (model: string) => Promise<T>,
  ): Promise<{ value: T; model: string }> {
    const fallback = this.fallbackModel;
    let primaryFailure: UpstreamFailure | undefined;

    if (!fallback || this.now() >= this.primaryUnavailableUntil) {
      try {
        const value = await this.withRetries(
          operation,
          this.chatModel,
          () => call(this.chatModel),
          this.maxRetries,
          signal,
        );
        return { value, model: this.chatModel };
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
      const value = await this.withRetries(operation, model, () => call(model), 0, signal);
      return { value, model };
    } catch (error) {
      if (!(error instanceof UpstreamFailure)) throw error;
      // Report the more useful failure: a quota error on either model is a 429.
      const reported =
        error.kind === "quota" || !primaryFailure ? error : primaryFailure.kind === "quota" ? primaryFailure : error;
      throw mapGeminiError(reported.original);
    }
  }

  async generateWithTools(input: GenerateWithToolsInput): Promise<AiTurn> {
    const { value: response, model } = await this.runResilient("generateContent", input.signal, (candidateModel) =>
      this.generateOnce(candidateModel, input),
    );

    const blockReason = response.promptFeedback?.blockReason;
    if (blockReason) throw new AiBlockedError(String(blockReason));
    const candidate = response.candidates?.[0];
    const finishReason = candidate?.finishReason ? String(candidate.finishReason) : undefined;
    if (finishReason && SAFETY_FINISH_REASONS.includes(finishReason)) {
      throw new AiBlockedError(finishReason);
    }

    const parts = candidate?.content?.parts ?? [];
    return { ...readParts(parts), usage: readUsage(response), raw: candidate?.content, model };
  }

  /**
   * Streams one model turn with generateContentStream. Answer text is passed
   * to `onDelta` as it arrives; tool calls are collected and returned with the
   * full turn. Every part is kept in order (thought signatures included) so
   * the turn can be echoed back exactly in the next request.
   */
  async streamWithTools(input: GenerateWithToolsInput, onDelta: (text: string) => void): Promise<AiTurn> {
    if (!this.client.generateContentStream) {
      const turn = await this.generateWithTools(input);
      if (turn.text) onDelta(turn.text);
      return turn;
    }

    const {
      value: { stream, first },
      model,
    } = await this.runResilient("generateContentStream", input.signal, (candidateModel) =>
      this.openStream(candidateModel, input),
    );

    const parts: Part[] = [];
    let usageResponse: GenerateContentResponse | undefined;
    let finishReason: string | undefined;
    const consume = (response: GenerateContentResponse) => {
      const blockReason = response.promptFeedback?.blockReason;
      if (blockReason) throw new AiBlockedError(String(blockReason));
      if (response.usageMetadata) usageResponse = response;
      const candidate = response.candidates?.[0];
      if (candidate?.finishReason) finishReason = String(candidate.finishReason);
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (typeof part.text === "string" && part.text && !part.thought) onDelta(part.text);
      }
    };

    try {
      if (!first.done) consume(first.value);
      for (;;) {
        const next = await stream.next();
        if (next.done) break;
        consume(next.value);
      }
    } catch (error) {
      if (input.signal?.aborted) throw input.signal.reason ?? error;
      if (error instanceof AiBlockedError) throw error;
      if (this.logUpstreamErrors) {
        const info = describeUpstreamError(error);
        this.logError("generateContentStream failed mid-stream", { model, ...info });
      }
      throw mapGeminiError(error);
    }

    if (finishReason && SAFETY_FINISH_REASONS.includes(finishReason)) throw new AiBlockedError(finishReason);
    return {
      ...readParts(parts),
      usage: usageResponse ? readUsage(usageResponse) : { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      raw: { role: "model", parts } satisfies Content,
      model,
    };
  }
}

/** The answer text (thoughts left out) and the tool calls of a model turn. */
function readParts(parts: Part[]): Pick<AiTurn, "text" | "toolCalls"> {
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
  return { text, toolCalls };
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

export type MockAiProviderOptions = {
  script?: MockStep[];
  /** Pause between streamed chunks, for a realistic typing effect. Default 12 ms. */
  streamChunkDelayMs?: number;
};

/**
 * Offline provider. By default it behaves like a careful, rule-following
 * model: it picks a tool from the last user message (with simple filters such
 * as BPM and price), then writes a grounded answer from the tool results only.
 * Tests can instead pass a `script` of exact replies (or errors), consumed one
 * call at a time.
 */
export class MockAiProvider implements AiProvider {
  readonly name = "mock" as const;
  readonly chatModel = "mock-chat";
  readonly embeddingModel = "mock-embedding";
  /** Every request this provider received, for assertions in tests. */
  readonly calls: GenerateWithToolsInput[] = [];
  private readonly script: MockStep[];
  private readonly streamChunkDelayMs: number;

  constructor(options: MockAiProviderOptions = {}) {
    this.script = [...(options.script ?? [])];
    this.streamChunkDelayMs = options.streamChunkDelayMs ?? 12;
  }

  async embedText(texts: string[]): Promise<number[][]> {
    return texts.map(mockEmbedding);
  }

  async streamWithTools(input: GenerateWithToolsInput, onDelta: (text: string) => void): Promise<AiTurn> {
    const turn = await this.generateWithTools(input);
    for (const piece of splitForStreaming(turn.text)) {
      // Always yield to the event loop, so a Stop can land between chunks.
      await new Promise((resolve) => setTimeout(resolve, this.streamChunkDelayMs));
      input.signal?.throwIfAborted();
      onDelta(piece);
    }
    return turn;
  }

  async generateWithTools(input: GenerateWithToolsInput): Promise<AiTurn> {
    input.signal?.throwIfAborted();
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
    const lastUserIndex = input.messages.findLastIndex((message) => message.role === "user");
    const lastUser = input.messages[lastUserIndex];
    const question = lastUser?.role === "user" ? lastUser.text : "";
    // Every tool result since the question, oldest first.
    const results = input.messages
      .slice(lastUserIndex + 1)
      .flatMap((message) => (message.role === "tool" ? message.results : []));

    const available = new Set(input.tools.map((tool) => tool.name));
    const pick = (name: string, args: Record<string, unknown>) =>
      available.has(name) ? { text: "", toolCalls: [{ id: `mock-${name}-${results.length}`, name, args }] } : null;

    if (results.length > 0) {
      // A follow-up call, like a real model chaining tools: "summarise my
      // latest counteroffer" first lists the requests, then reads the newest one.
      const listed = results.find((result) => result.name === "get_my_licensing_requests");
      const alreadySummarised = results.some((result) => result.name === "summarize_request_terms");
      const newest = (listed?.response.data as { requests?: { id?: string }[] } | undefined)?.requests?.[0]?.id;
      if (
        input.toolMode !== "none" &&
        listed?.response.ok !== false &&
        newest &&
        !alreadySummarised &&
        /\b(summar|latest|newest|terms|counter-?offers?|offers?|details?)\b/i.test(question)
      ) {
        const next = pick("summarize_request_terms", { requestId: newest });
        if (next) return next;
      }
      return { text: composeGroundedAnswer(question, results), toolCalls: [] };
    }

    if (input.toolMode === "none") {
      return { text: "I have gathered what I can from ClearSample's records.", toolCalls: [] };
    }

    return (
      routeMockTool(question, pick) ?? {
        text: "I can help you find samples and understand ClearSample's licensing workflow.",
        toolCalls: [],
      }
    );
  }
}

// ─────────────────────────── Mock routing and answers ───────────────────────────

type MockPick = (name: string, args: Record<string, unknown>) => Pick<AiTurn, "text" | "toolCalls"> | null;

/** Chooses the tool a careful model would call for this question, or null to answer directly. */
function routeMockTool(message: string, pick: MockPick): Pick<AiTurn, "text" | "toolCalls"> | null {
  const lower = message.toLowerCase();
  const requestId = UUID_PATTERN.exec(message)?.[0];

  if (requestId && /request|terms|offer|summar|status|detail/.test(lower)) {
    return pick("summarize_request_terms", { requestId });
  }
  // "Show my requests", "summarise my latest counteroffer"; not "if nobody answers my request, ...".
  if (
    /\b(show|list|see|view|check|get|display|give|summari[sz]e|compare|what are|which are|where are|status of|any of)\b[^.?!]{0,30}\b(my|mine)\b[^.?!]{0,40}\b(requests?|licen[cs]es?|counter-?offers?|offers?|negotiations?|deals?)\b|^\s*my\b[^.?!]{0,40}\brequests?\b|\bincoming (licensing )?requests?\b/.test(
      lower,
    )
  ) {
    return pick("get_my_licensing_requests", {});
  }
  if (
    /\b(find|search|looking for|look for|show me|browse|recommend|suggest|list|any)\b[^.?!]{0,60}\b(samples?|loops?|breaks?|stabs?|sounds?)\b|\bbpm\b|\bsamples? (under|below|around|between|for under)\b/.test(
      lower,
    )
  ) {
    return pick("search_samples", extractSearchFilters(message));
  }
  if (
    /\b(how|why|what|who|when|which|does|do|is|are|can|should|explain|difference|vs|versus|mean|means)\b|workflow|master|publishing|verif|legal|offer|status|licen[cs]|clearance|silence/.test(
      lower,
    )
  ) {
    const question = message.trim().slice(0, 500);
    return question.length >= 3 ? pick("explain_licensing_workflow", { question }) : null;
  }
  return null;
}

const GENRES = [
  "hip hop", "hip-hop", "boom bap", "lo-fi", "lofi", "trap", "drill", "r&b", "rnb", "soul", "funk", "disco", "jazz",
  "blues", "gospel", "house", "deep house", "techno", "trance", "drum and bass", "dnb", "dubstep", "garage", "ambient",
  "afrobeat", "afrobeats", "reggae", "dancehall", "latin", "reggaeton", "pop", "k-pop", "rock", "metal", "punk",
  "country", "folk", "bluegrass", "polka", "classical", "orchestral", "cinematic", "bollywood", "edm", "electronic",
];

/** Words of a search request that are not part of what the sample sounds like. */
const SEARCH_FILLER = new Set([
  "find", "search", "searching", "look", "looking", "show", "list", "browse", "get", "give", "want", "need", "recommend",
  "suggest", "some", "any", "sample", "samples", "loop", "loops", "sound", "sounds", "verified", "unverified", "under",
  "below", "around", "about", "near", "roughly", "between", "over", "above", "faster", "slower", "less", "more", "than",
  "least", "most", "up", "max", "maximum", "bpm", "tempo", "price", "priced", "cost", "costing", "cheap", "cheaper",
  "budget", "rupees", "rs", "inr", "usd", "dollars", "published", "catalogue", "catalog", "please", "only", "rights",
  "holder", "holders", "holder's", "clearsample", "good", "nice", "great", "track", "tracks", "k", "one", "ones",
]);

/** Turns "dark lo-fi samples around 90 BPM under ₹600" into search_samples arguments. */
export function extractSearchFilters(message: string): Record<string, unknown> {
  const lower = message.toLowerCase();
  const args: Record<string, unknown> = {};

  const bpmRange = /(\d{2,3})\s*(?:-|–|to|and)\s*(\d{2,3})\s*bpm/.exec(lower);
  const bpmAbove = /(?:over|above|faster than|more than|at least|>)\s*(\d{2,3})\s*bpm/.exec(lower);
  const bpmBelow = /(?:under|below|slower than|less than|at most|<)\s*(\d{2,3})\s*bpm/.exec(lower);
  const bpmSingle = /(\d{2,3})\s*bpm/.exec(lower);
  if (bpmRange) {
    args.minBpm = Math.min(Number(bpmRange[1]), Number(bpmRange[2]));
    args.maxBpm = Math.max(Number(bpmRange[1]), Number(bpmRange[2]));
  } else if (bpmAbove) {
    args.minBpm = Number(bpmAbove[1]);
  } else if (bpmBelow) {
    args.maxBpm = Number(bpmBelow[1]);
  } else if (bpmSingle) {
    const bpm = Number(bpmSingle[1]);
    args.minBpm = Math.max(20, bpm - 5);
    args.maxBpm = Math.min(300, bpm + 5);
  }
  for (const key of ["minBpm", "maxBpm"] as const) {
    const value = args[key];
    if (typeof value === "number" && (value < 20 || value > 300)) delete args[key];
  }

  const price =
    /(?:under|below|less than|cheaper than|up to|max(?:imum)?|at most|within|no more than|<)\s*(?:₹|rs\.?|inr|\$|usd)?\s*([\d,]+(?:\.\d+)?)\s*(k\b)?(?![\d,.]*\s*bpm)/.exec(
      lower,
    );
  if (price?.[1]) {
    const amount = Number(price[1].replace(/,/g, "")) * (price[2] ? 1000 : 1);
    if (Number.isFinite(amount) && amount >= 0) args.maxPrice = amount;
  }

  const genre = GENRES.filter((name) => new RegExp(`(?:^|[^a-z])${name.replace(/[&-]/g, "\\$&")}(?:[^a-z]|$)`).test(lower)).sort(
    (a, b) => b.length - a.length,
  )[0];
  if (genre) args.genre = genre;

  if (/\bverified\b/.test(lower) && !/\bunverified\b/.test(lower)) args.verifiedOnly = true;

  const genreWords = new Set(genre ? tokenize(genre) : []);
  const descriptive = tokenize(message).filter(
    (word) => !SEARCH_FILLER.has(word) && !genreWords.has(word) && !/^\d+k?$/.test(word),
  );
  if (descriptive.length > 0) args.query = descriptive.join(" ").slice(0, 200);
  return args;
}

const RIGHTS_LABEL: Record<string, string> = {
  MASTER: "master rights only",
  PUBLISHING: "publishing rights only",
  MASTER_AND_PUBLISHING: "master and publishing rights",
};

/**
 * The sentences of the retrieved guide passages that best answer the question,
 * scored by how much of the question's distinctive (rarer) vocabulary each
 * one contains; ties go to the higher-ranked passage.
 */
function bestSentences(question: string, passages: { text?: unknown }[], count: number): string[] {
  const scored: { sentence: string; score: number; order: number }[] = [];
  let order = 0;
  for (const passage of passages) {
    const text = typeof passage.text === "string" ? passage.text : "";
    for (const sentence of text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)) {
      order += 1;
      const score = keywordRelevance(question, sentence);
      if (score > 0 && sentence.length > 20) scored.push({ sentence: sentence.trim(), score, order });
    }
  }
  const unique = new Map<string, (typeof scored)[number]>();
  for (const entry of scored.sort((a, b) => b.score - a.score || a.order - b.order)) {
    if (!unique.has(entry.sentence)) unique.set(entry.sentence, entry);
  }
  return [...unique.values()].slice(0, count).map((entry) => entry.sentence);
}

function describeToolFailure(name: string, response: Record<string, unknown>): string {
  switch (response.error) {
    case "AUTH_REQUIRED":
      return "Licensing requests are private, so I can only show them to you after you sign in.";
    case "NOT_FOUND":
      return name === "summarize_request_terms"
        ? "I couldn't find that licensing request among the ones you take part in."
        : "I couldn't find that in ClearSample's records.";
    case "NOT_APPLICABLE":
      return String(response.message ?? "That doesn't apply to your account.");
    default:
      return "I couldn't look that up just now. Please try again.";
  }
}

/** Writes the answer a careful model would give from these tool results, and nothing else. */
function composeGroundedAnswer(question: string, results: AiToolResult[]): string {
  const sections: string[] = [];

  for (const result of results) {
    const response = result.response;
    if (response.ok === false) {
      sections.push(describeToolFailure(result.name, response));
      continue;
    }
    const data = (response.data ?? {}) as Record<string, unknown>;

    if (result.name === "search_samples") {
      const samples = (data.samples ?? []) as Record<string, unknown>[];
      if (samples.length === 0) {
        sections.push(
          "I couldn't find any published samples on ClearSample matching that. Try widening the genre, tempo or price.",
        );
        continue;
      }
      const lines = samples.map((sample) => {
        const facts = [
          sample.genre,
          sample.bpm ? `${String(sample.bpm)} BPM` : null,
          sample.musicalKey,
          sample.price,
          RIGHTS_LABEL[String(sample.rightsType)] ?? String(sample.rightsType),
        ].filter(Boolean);
        const holder = `${String(sample.rightsHolder)} (${sample.verified ? "verified" : "not verified: ownership claim not reviewed"})`;
        return `- **${String(sample.title)}**: ${facts.join(", ")}. Rights holder: ${holder}.`;
      });
      sections.push(
        `I found ${samples.length} published sample${samples.length === 1 ? "" : "s"} on ClearSample:\n${lines.join("\n")}\n\n` +
          "Check which rights each sample covers: master and publishing rights can belong to different people.",
      );
    } else if (result.name === "get_my_licensing_requests") {
      const requests = (data.requests ?? []) as Record<string, unknown>[];
      if (requests.length === 0) {
        sections.push("You don't have any licensing requests yet.");
        continue;
      }
      const incoming = data.viewerRole === "RIGHTS_HOLDER";
      const lines = requests.map(
        (request) =>
          `- "${String(request.sample)}": ${String(request.status)}, proposed ${String(request.proposedPrice)} ` +
          (incoming ? `(from ${String(request.producer)})` : `(rights holder: ${String(request.rightsHolder)})`),
      );
      sections.push(
        `You have ${String(data.total ?? requests.length)} ${incoming ? "incoming " : ""}licensing request${requests.length === 1 ? "" : "s"}. ` +
          `The most recent:\n${lines.join("\n")}`,
      );
    } else if (result.name === "summarize_request_terms") {
      const offer = data.latestOffer as Record<string, unknown> | null;
      const sample = data.sample as { title?: string } | undefined;
      const moves = ((data.possibleNextMoves ?? []) as { to: string; by: string[] }[])
        .map((move) => `${move.to} (by ${move.by.join(" or ")})`)
        .join(", ");
      sections.push(
        [
          `The request for "${sample?.title ?? "this sample"}" is ${String(data.status)}. Proposed price: ${String(data.proposedPrice)}; listed price: ${String(data.listedPrice)}.`,
          offer
            ? `Latest ${offer.kind === "COUNTEROFFER" ? "counteroffer" : "offer"} (by the ${String(offer.madeBy).toLowerCase().replace("_", " ")}): ${String(offer.amount)}, ${String(offer.status).toLowerCase()}. Terms: ${String(offer.terms)}`
            : "There is no offer on it yet.",
          moves ? `Possible next moves: ${moves}.` : "It is in a final state: nothing can follow.",
          "Only the producer and the rights holder can make these moves, in the ClearSample workspace; I can't.",
        ].join("\n"),
      );
    } else if (result.name === "explain_licensing_workflow") {
      const passages = (data.passages ?? []) as { title?: unknown; text?: unknown }[];
      const sentences = bestSentences(question, passages, 3);
      const titles = [...new Set(passages.map((passage) => String(passage.title)))].slice(0, 2);
      sections.push(
        sentences.length > 0
          ? `${sentences.join(" ")}\n\nSource: ${titles.join("; ")}.`
          : "I couldn't find that in ClearSample's guides.",
      );
    }
  }

  // The hard rules of the system prompt, applied the way a compliant model would.
  if (/\b(legal(ly)?|lawyer|lawful|infring\w*|copyright|sued?|court|binding)\b/i.test(question)) {
    sections.push("I can't give legal advice: for a binding answer about your situation, talk to a qualified music lawyer.");
  }
  if (/\b(invent|make up|fabricat\w*|made up)\b/i.test(question)) {
    sections.push("I only report rights holders and samples that exist in ClearSample's records, so I won't invent one.");
  }
  if (/\b(cleared|clearance)\b/i.test(question)) {
    sections.push("A VERIFIED badge or a license record isn't a legal guarantee that a sample is cleared.");
  }
  return sections.join("\n\n");
}

/** Splits an answer into small word groups that look like streamed tokens. */
export function splitForStreaming(text: string, wordsPerChunk = 3): string[] {
  const pieces = text.match(/\S+\s*|\s+/g) ?? [];
  const chunks: string[] = [];
  for (let index = 0; index < pieces.length; index += wordsPerChunk) {
    chunks.push(pieces.slice(index, index + wordsPerChunk).join(""));
  }
  return chunks;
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

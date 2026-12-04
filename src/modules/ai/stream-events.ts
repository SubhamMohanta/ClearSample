/**
 * The events of POST /api/v1/ai/chat/stream, shared by the server (which
 * writes them) and the browser (which reads them).
 *
 * This file holds types and constants only: no server code, so client
 * components can import it.
 *
 * Order of a normal run:
 *   status ("Checking guardrails...") -> status / tool_call ... -> delta ... -> citations -> done
 * A run that fails after the stream started ends with a single `error` event.
 *
 * Every `delta` carries the model `hop` it belongs to. Text written before a
 * tool call (rare) belongs to an earlier hop; a client keeps only the text of
 * the newest hop. `done.answer` is always the authoritative final text (it
 * may differ from the streamed text when a response boundary was enforced).
 */

export type GuardrailCategoryName =
  | "INSTRUCTION_OVERRIDE"
  | "PROMPT_EXFILTRATION"
  | "IMPERSONATION"
  | "UNAUTHORIZED_ACTION"
  | "LEGAL_DECLARATION"
  | "FABRICATION_REQUEST"
  | "INPUT_TOO_LONG"
  | "EMPTY_INPUT";

export type ToolErrorName =
  | "UNKNOWN_TOOL"
  | "INVALID_ARGUMENTS"
  | "AUTH_REQUIRED"
  | "NOT_APPLICABLE"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "TOOL_FAILED"
  | "SKIPPED";

export type CitationSourceType = "GUIDE" | "SAMPLE" | "LICENSING_REQUEST";

/** A source the answer relied on, ranked best first. */
export type StreamCitation = {
  title: string;
  sourceType: CitationSourceType;
  sourceId: string;
  /** In-app link, when the source has a page. */
  url?: string;
  snippet?: string;
  /** Cosine similarity of a retrieved passage or sample, when known. */
  similarity?: number;
};

export type StreamToolCall = { name: string; ok: boolean; error?: ToolErrorName };

export type StreamUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  provider: string;
  model: string;
  latencyMs: number;
  status: "SUCCESS" | "BLOCKED" | "RATE_LIMITED" | "ERROR";
};

export type StreamSafety = {
  /** The pre-flight guardrails refused the message (no model call was made). */
  blocked: boolean;
  category?: GuardrailCategoryName;
  /** A sentence of the answer broke a response boundary and was removed. */
  responseAdjusted: boolean;
};

export type AssistantStreamEvent =
  | { event: "status"; data: { message: string; phase: "guardrails" | "thinking" | "tool" | "answering" } }
  | {
      event: "tool_call";
      data: { name: string; label: string; status: "started" | "completed" | "failed"; error?: ToolErrorName };
    }
  | { event: "delta"; data: { text: string; hop: number } }
  | { event: "citations"; data: { citations: StreamCitation[] } }
  | {
      event: "done";
      data: {
        answer: string;
        disclaimer: string;
        usage: StreamUsage;
        toolCalls: StreamToolCall[];
        safety: StreamSafety;
      };
    }
  | {
      event: "error";
      data: {
        /** HTTP-like status: 429 quota/rate limit, 503 overloaded, 500 anything else. */
        status: number;
        code: string;
        message: string;
        retryAfterSeconds?: number;
      };
    };

export type AssistantStreamEventName = AssistantStreamEvent["event"];

/** Short, user-facing names for tool activity (never internal details). */
export const TOOL_ACTIVITY_LABELS: Record<string, { running: string; done: string }> = {
  search_samples: { running: "Searching catalogue", done: "Searched catalogue" },
  get_my_licensing_requests: { running: "Checking your requests", done: "Checked your requests" },
  explain_licensing_workflow: { running: "Consulting licensing guide", done: "Consulted licensing guide" },
  summarize_request_terms: { running: "Reviewing request terms", done: "Reviewed request terms" },
};

export function toolActivityLabel(name: string, state: "running" | "done"): string {
  return TOOL_ACTIVITY_LABELS[name]?.[state] ?? (state === "running" ? "Looking things up" : "Looked things up");
}

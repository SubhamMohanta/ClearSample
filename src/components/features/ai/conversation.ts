import type {
  AssistantStreamEvent,
  StreamCitation,
  StreamSafety,
  StreamToolCall,
  ToolErrorName,
} from "@/modules/ai/stream-events";

/**
 * The assistant conversation as the browser holds it, and the pure functions
 * that update it. Kept free of React so it can be unit tested.
 */

export type ToolActivity = {
  name: string;
  label: string;
  status: "started" | "completed" | "failed";
  error?: ToolErrorName;
};

export type ChatError = {
  /** HTTP-like status: 429 quota/rate limit, 503 overloaded, 0 network. */
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
};

export type UserTurn = { id: string; role: "user"; text: string };

export type AssistantTurn = {
  id: string;
  role: "assistant";
  /** The question this turn answers, for "Try again". */
  prompt: string;
  text: string;
  /** The model hop the streamed text belongs to (see stream-events.ts). */
  hop: number;
  state: "streaming" | "done" | "stopped" | "error";
  statusMessage?: string;
  activities: ToolActivity[];
  citations: StreamCitation[];
  toolCalls: StreamToolCall[];
  safety?: StreamSafety;
  error?: ChatError;
};

export type Turn = UserTurn | AssistantTurn;

export type HistoryEntry = { role: "user" | "assistant"; content: string };

/** The server keeps the last 6 history turns, and each may be at most 4000 characters. */
export const HISTORY_LIMIT = 6;
const HISTORY_CONTENT_LIMIT = 4000;
export const MESSAGE_LIMIT = 2000;

export function createAssistantTurn(id: string, prompt: string): AssistantTurn {
  return {
    id,
    role: "assistant",
    prompt,
    text: "",
    hop: 0,
    state: "streaming",
    statusMessage: "Checking guardrails...",
    activities: [],
    citations: [],
    toolCalls: [],
  };
}

/** Applies one stream event to the turn being answered. */
export function applyStreamEvent(turn: AssistantTurn, event: AssistantStreamEvent): AssistantTurn {
  switch (event.event) {
    case "status":
      return { ...turn, statusMessage: event.data.message };
    case "tool_call": {
      const { name, label, status, error } = event.data;
      const activity: ToolActivity = error ? { name, label, status, error } : { name, label, status };
      if (status === "started") return { ...turn, activities: [...turn.activities, activity] };
      // Complete the newest running activity of the same tool, if there is one.
      const index = turn.activities.findLastIndex((item) => item.name === name && item.status === "started");
      if (index === -1) return { ...turn, activities: [...turn.activities, activity] };
      return { ...turn, activities: turn.activities.map((item, position) => (position === index ? activity : item)) };
    }
    case "delta":
      // Text of a newer hop replaces what an earlier hop wrote before calling a tool.
      return event.data.hop > turn.hop
        ? { ...turn, hop: event.data.hop, text: event.data.text }
        : { ...turn, text: turn.text + event.data.text };
    case "citations":
      return { ...turn, citations: event.data.citations };
    case "done":
      return {
        ...turn,
        state: "done",
        statusMessage: undefined,
        text: event.data.answer,
        toolCalls: event.data.toolCalls,
        safety: event.data.safety,
      };
    case "error":
      return { ...turn, state: "error", statusMessage: undefined, error: event.data };
    default:
      return turn;
  }
}

/**
 * The history sent with a new question: completed exchanges only, never a
 * blocked, stopped or failed one, newest last, trimmed to what the server keeps.
 */
export function buildHistory(turns: readonly Turn[]): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  for (let index = 0; index < turns.length - 1; index += 1) {
    const question = turns[index];
    const answer = turns[index + 1];
    if (question?.role !== "user" || answer?.role !== "assistant") continue;
    if (answer.state !== "done" || answer.safety?.blocked || !answer.text.trim()) continue;
    entries.push(
      { role: "user", content: question.text.slice(0, HISTORY_CONTENT_LIMIT) },
      { role: "assistant", content: answer.text.slice(0, HISTORY_CONTENT_LIMIT) },
    );
  }
  return entries.slice(-HISTORY_LIMIT);
}

/** True when a guest asked for something only a signed-in user can see. */
export function needsSignIn(turn: AssistantTurn, isGuest: boolean): boolean {
  if (!isGuest) return false;
  return (
    turn.toolCalls.some((call) => call.error === "AUTH_REQUIRED") ||
    turn.activities.some((activity) => activity.error === "AUTH_REQUIRED")
  );
}

/** Reads a JSON error envelope from a failed (non-stream) response. */
export async function readErrorResponse(response: Response): Promise<ChatError> {
  try {
    const body = (await response.json()) as {
      error?: { code?: unknown; message?: unknown; details?: { retryAfterSeconds?: unknown } };
    };
    const retryAfter = body.error?.details?.retryAfterSeconds;
    return {
      status: response.status,
      code: typeof body.error?.code === "string" ? body.error.code : "INVALID_RESPONSE",
      message:
        typeof body.error?.message === "string"
          ? body.error.message
          : `The assistant responded with an unexpected error (HTTP ${response.status}).`,
      ...(typeof retryAfter === "number" ? { retryAfterSeconds: retryAfter } : {}),
    };
  } catch {
    return {
      status: response.status,
      code: "INVALID_RESPONSE",
      message: `The assistant responded with an unexpected error (HTTP ${response.status}).`,
    };
  }
}

export const NETWORK_ERROR: ChatError = {
  status: 0,
  code: "NETWORK_ERROR",
  message: "The connection to the assistant was interrupted. Check your connection and try again.",
};

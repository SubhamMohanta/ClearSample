import { AppError, ERROR_CODES } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { AssistantAbortedError, type ChatCaller, type ChatRequest, runAssistant } from "./assistant.service";
import type { AiProvider } from "./provider";
import type { AssistantStreamEvent } from "./stream-events";

/**
 * Server-Sent Events for the assistant (POST /api/v1/ai/chat/stream).
 *
 * Each event is written as
 *
 *   event: <name>
 *   data: <one line of JSON>
 *   (blank line)
 *
 * JSON.stringify never emits a raw newline, so every payload fits on one
 * `data:` line. A comment line (": keep-alive") is sent every 15 seconds so
 * proxies do not close a quiet connection while a tool runs.
 */

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  // Stops nginx-style proxies from buffering the stream.
  "X-Accel-Buffering": "no",
} as const;

const KEEP_ALIVE_MS = 15_000;

export function encodeSseEvent(event: AssistantStreamEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

const OVERLOADED_MESSAGE =
  "The AI assistant is temporarily overloaded. Please try again in a moment.";

/** A failure as a user-facing `error` event: never a stack trace, SQL or provider detail. */
export function toStreamErrorEvent(error: unknown): Extract<AssistantStreamEvent, { event: "error" }> {
  if (error instanceof AppError) {
    const details = error.details as { retryAfterSeconds?: unknown } | undefined;
    const retryAfterSeconds =
      typeof details?.retryAfterSeconds === "number" ? details.retryAfterSeconds : undefined;
    return {
      event: "error",
      data: {
        status: error.statusCode,
        code: error.code,
        message: error.statusCode === 503 ? OVERLOADED_MESSAGE : error.message,
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      },
    };
  }
  logger.error("AI stream failed", error);
  return {
    event: "error",
    data: { status: 500, code: ERROR_CODES.INTERNAL_ERROR, message: "Something went wrong. Please try again." },
  };
}

/**
 * Runs the assistant and streams its events. The run is cancelled when the
 * client disconnects (`requestSignal`) or stops reading the body.
 */
export function createAssistantSseResponse(
  input: ChatRequest,
  caller: ChatCaller,
  requestSignal: AbortSignal,
  deps: { provider?: AiProvider } = {},
): Response {
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  if (requestSignal.aborted) abort();
  else requestSignal.addEventListener("abort", abort, { once: true });

  const encoder = new TextEncoder();
  let closed = false;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (chunk: string) => {
        if (closed || cancel.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The reader went away between the check and the write.
          closed = true;
        }
      };
      const keepAlive = setInterval(() => write(": keep-alive\n\n"), KEEP_ALIVE_MS);

      try {
        await runAssistant(input, caller, {
          provider: deps.provider,
          signal: cancel.signal,
          onEvent: (event) => write(encodeSseEvent(event)),
        });
      } catch (error) {
        // Nobody is listening to a cancelled run; anything else is reported.
        if (!(error instanceof AssistantAbortedError)) write(encodeSseEvent(toStreamErrorEvent(error)));
      } finally {
        clearInterval(keepAlive);
        requestSignal.removeEventListener("abort", abort);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Already closed by a cancel.
          }
        }
      }
    },
    cancel() {
      closed = true;
      cancel.abort();
    },
  });

  return new Response(body, { status: 200, headers: SSE_HEADERS });
}

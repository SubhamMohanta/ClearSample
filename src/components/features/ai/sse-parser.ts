import type { AssistantStreamEvent, AssistantStreamEventName } from "@/modules/ai/stream-events";

/**
 * Incremental Server-Sent Events parser for the assistant stream.
 *
 * EventSource cannot send a POST body or be cancelled with an AbortSignal,
 * so the browser reads the stream with fetch + ReadableStream and parses it
 * here. Bytes arrive in arbitrary pieces: an event may be split across
 * chunks, and one chunk may hold several events, so text is buffered until a
 * blank line ends an event.
 *
 * Follows the SSE format rules that matter here: `event:` and `data:` fields,
 * several `data:` lines joined with "\n", lines starting with ":" are
 * comments (keep-alives), CRLF and LF line endings both work. Unknown event
 * names and malformed JSON are skipped rather than breaking the stream.
 */

const KNOWN_EVENTS = new Set<AssistantStreamEventName>([
  "status",
  "tool_call",
  "delta",
  "citations",
  "done",
  "error",
]);

export type SseParser = {
  /** Feeds decoded text; calls `onEvent` for every complete event. */
  push(text: string): void;
  /** Handles a final event that was not followed by a blank line. */
  flush(): void;
};

export function createSseParser(onEvent: (event: AssistantStreamEvent) => void): SseParser {
  let buffer = "";

  const dispatch = (block: string) => {
    let name = "message";
    const data: string[] = [];
    for (const line of block.split(/\r\n|\r|\n/)) {
      if (!line || line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") name = value;
      else if (field === "data") data.push(value);
    }
    if (data.length === 0 || !KNOWN_EVENTS.has(name as AssistantStreamEventName)) return;
    try {
      onEvent({ event: name, data: JSON.parse(data.join("\n")) } as AssistantStreamEvent);
    } catch {
      // A malformed event is dropped; the next one may still be fine.
    }
  };

  return {
    push(text) {
      buffer += text;
      for (;;) {
        const match = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
        if (!match) break;
        dispatch(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
      }
    },
    flush() {
      if (buffer.trim()) dispatch(buffer);
      buffer = "";
    },
  };
}

/** Reads a whole response body as SSE, calling `onEvent` for each event as it arrives. */
export async function readEventStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: AssistantStreamEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onEvent);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.flush();
  } finally {
    reader.releaseLock();
  }
}

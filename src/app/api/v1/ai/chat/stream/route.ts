import { withErrorHandling } from "@/lib/api-handler";
import { getClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request";
import { chatRequestSchema } from "@/modules/ai/assistant.service";
import { createAssistantSseResponse } from "@/modules/ai/sse";
import { getCurrentUser } from "@/modules/auth/session";

// Never cached: every stream depends on the question and the signed-in user.
export const dynamic = "force-dynamic";
// The SSE stream stays open for the whole tool-calling run; without this a
// serverless platform would cut it off at its default timeout.
export const maxDuration = 60;

/**
 * POST /api/v1/ai/chat/stream
 * Public. The same assistant as POST /api/v1/ai/chat, answered as a stream of
 * Server-Sent Events (Content-Type: text/event-stream):
 *
 *   status     progress ("Checking guardrails...", "Calling tool: search_samples...")
 *   tool_call  a tool started, completed or failed (public tool name and a short label)
 *   delta      a piece of the answer text, tagged with its model hop
 *   citations  the ranked sources: title, sourceType, sourceId, snippet, similarity
 *   done       the final answer, disclaimer, usage, tool calls and safety flags
 *   error      a user-facing failure (429 quota or rate limit, 503 overloaded)
 *
 * Invalid input is still answered with a normal JSON error (400/413/415)
 * before the stream starts. Closing the connection cancels the run. Every run
 * is recorded in the AI usage log, cancelled ones as ERROR / CLIENT_ABORTED.
 *
 * Body: { message, history?: [{ role: "user" | "assistant", content }] }
 */
export const POST = withErrorHandling(async (request) => {
  const input = await readJsonBody(request, chatRequestSchema);
  const viewer = await getCurrentUser();
  // A suspended account is treated like a guest, as in the catalogue.
  const user = viewer?.accountStatus === "ACTIVE" ? viewer : null;

  return createAssistantSseResponse(input, { user, clientKey: getClientKey(request) }, request.signal);
});

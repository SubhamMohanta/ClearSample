import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { getClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request";
import { chatRequestSchema, chatWithAssistant } from "@/modules/ai/assistant.service";
import { getCurrentUser } from "@/modules/auth/session";

// Never cached: every answer depends on the question and the signed-in user.
export const dynamic = "force-dynamic";
// A multi-step tool-calling run (with retries and the fallback model) can take
// longer than a serverless platform's default function timeout; allow 60 s.
export const maxDuration = 60;

/**
 * POST /api/v1/ai/chat
 * Public. Asks the ClearSample assistant one question.
 *
 * Guests get catalogue search and the workflow guides; signed-in users also
 * get read-only tools over their own licensing requests. The assistant never
 * changes data. Rate limited per user (per IP for guests): 429 when exceeded,
 * also when the model provider's free quota is used up.
 *
 * Body: { message, history?: [{ role: "user" | "assistant", content }] }
 * (only the last 6 history turns are used).
 * Data: { answer, citations, toolCalls, disclaimer, usage }
 */
export const POST = withErrorHandling(async (request) => {
  const input = await readJsonBody(request, chatRequestSchema);
  const viewer = await getCurrentUser();
  // A suspended account is treated like a guest, as in the catalogue.
  const user = viewer?.accountStatus === "ACTIVE" ? viewer : null;

  const result = await chatWithAssistant(input, { user, clientKey: getClientKey(request) });
  return ok(result);
});

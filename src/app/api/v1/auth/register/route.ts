import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { enforceRateLimit, getClientKey, registerRateLimiter } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request";
import { registerSchema } from "@/modules/auth/auth.schemas";
import { registerUser } from "@/modules/auth/auth.service";

/**
 * POST /api/v1/auth/register
 * Public. Creates a PRODUCER or RIGHTS_HOLDER account. The new user is not
 * logged in automatically; they sign in through /api/auth afterwards.
 */
export const POST = withErrorHandling(async (request) => {
  enforceRateLimit(registerRateLimiter, getClientKey(request));

  const input = await readJsonBody(request, registerSchema);
  const user = await registerUser(input);

  return ok(user, { status: 201 });
});

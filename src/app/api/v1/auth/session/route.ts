import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { getCurrentUser } from "@/modules/auth/session";

/**
 * GET /api/v1/auth/session
 * Public. Returns the logged-in user, or `{ user: null }` when nobody is
 * logged in. A frontend calls this to decide what to show.
 */
export const GET = withErrorHandling(async () => {
  const user = await getCurrentUser();
  return ok({ user });
});

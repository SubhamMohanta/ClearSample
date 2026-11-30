import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { requireRole } from "@/modules/auth/session";
import { getMyVerification } from "@/modules/verification/verification.service";

/** GET /api/v1/verification/me - rights holders only. Status and past submissions. */
export const GET = withErrorHandling(async () => {
  const user = await requireRole("RIGHTS_HOLDER");
  return ok(await getMyVerification(user));
});

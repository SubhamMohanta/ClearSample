import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam, readJsonBody } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { reviewVerificationSchema } from "@/modules/verification/verification.schemas";
import { reviewVerification } from "@/modules/verification/verification.service";

/** PATCH /api/v1/admin/verifications/:id - admins only. Approves or rejects a submission. */
export const PATCH = withErrorHandling<IdRouteContext>(async (request, { params }) => {
  const id = parseIdParam((await params).id);
  const admin = await requireRole("ADMIN");
  const input = await readJsonBody(request, reviewVerificationSchema);

  return ok(await reviewVerification(admin, id, input));
});

import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam, readJsonBody } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { updateDisputeSchema } from "@/modules/disputes/disputes.schemas";
import { updateDispute } from "@/modules/disputes/disputes.service";

/**
 * PATCH /api/v1/admin/disputes/:id
 * Admins only. Starts the review of a dispute, or closes it as RESOLVED or
 * DISMISSED. Resolving can also revoke the license of the disputed request.
 */
export const PATCH = withErrorHandling<IdRouteContext>(async (request, { params }) => {
  const id = parseIdParam((await params).id);
  const admin = await requireRole("ADMIN");
  const input = await readJsonBody(request, updateDisputeSchema);

  return ok(await updateDispute(admin, id, input));
});

import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam, readJsonBody } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { changeStatusSchema } from "@/modules/licensing/licensing.schemas";
import { changeLicensingRequestStatus } from "@/modules/licensing/licensing.service";

/**
 * PATCH /api/v1/licensing-requests/:id/status
 * The producer or rights holder of this request. Which changes each of them
 * may make is decided by the licensing state machine.
 */
export const PATCH = withErrorHandling<IdRouteContext>(async (request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireRole("PRODUCER", "RIGHTS_HOLDER");
  const input = await readJsonBody(request, changeStatusSchema);

  return ok(await changeLicensingRequestStatus(user, id, input));
});

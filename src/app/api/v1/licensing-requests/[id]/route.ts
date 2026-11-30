import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import { getLicensingRequest } from "@/modules/licensing/licensing.service";

/**
 * GET /api/v1/licensing-requests/:id
 * The producer who sent it, the rights holder who received it, or an admin.
 * Includes the license record once the request is approved.
 */
export const GET = withErrorHandling<IdRouteContext>(async (_request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireUser();

  return ok(await getLicensingRequest(user, id));
});

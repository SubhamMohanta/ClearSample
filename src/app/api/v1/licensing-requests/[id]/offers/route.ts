import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import { listOffers } from "@/modules/licensing/licensing.service";

/**
 * GET /api/v1/licensing-requests/:id/offers
 * The participants of the request, or an admin. Returns the negotiation
 * history, oldest first.
 */
export const GET = withErrorHandling<IdRouteContext>(async (_request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireUser();

  return ok(await listOffers(user, id));
});

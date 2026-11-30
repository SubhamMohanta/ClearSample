import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { readJsonBody } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { createOfferSchema } from "@/modules/licensing/licensing.schemas";
import { createOffer } from "@/modules/licensing/licensing.service";

/**
 * POST /api/v1/offers
 * The producer or rights holder of the referenced request. A rights holder's
 * offer moves the request to OFFER_SENT, a producer's to COUNTER_OFFERED.
 */
export const POST = withErrorHandling(async (request) => {
  const user = await requireRole("PRODUCER", "RIGHTS_HOLDER");
  const input = await readJsonBody(request, createOfferSchema);

  return ok(await createOffer(user, input), { status: 201 });
});

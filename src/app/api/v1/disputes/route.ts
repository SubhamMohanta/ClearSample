import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery, readJsonBody } from "@/lib/request";
import { requireRole, requireUser } from "@/modules/auth/session";
import { createDisputeSchema, listDisputesQuerySchema } from "@/modules/disputes/disputes.schemas";
import { listDisputes, raiseDispute } from "@/modules/disputes/disputes.service";

/**
 * GET /api/v1/disputes
 * Any logged-in user: disputes about their own licensing requests.
 * Admins: all disputes (this is the admin review queue; filter with ?status=OPEN).
 */
export const GET = withErrorHandling(async (request) => {
  const user = await requireUser();
  const query = parseQuery(request, listDisputesQuerySchema);

  const { items, meta } = await listDisputes(user, query);
  return ok(items, { meta });
});

/** POST /api/v1/disputes - the producer or rights holder of the referenced request. */
export const POST = withErrorHandling(async (request) => {
  const user = await requireRole("PRODUCER", "RIGHTS_HOLDER");
  const input = await readJsonBody(request, createDisputeSchema);

  return ok(await raiseDispute(user, input), { status: 201 });
});

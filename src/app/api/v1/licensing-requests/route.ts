import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery, readJsonBody } from "@/lib/request";
import { requireRole, requireUser } from "@/modules/auth/session";
import {
  createLicensingRequestSchema,
  listLicensingRequestsQuerySchema,
} from "@/modules/licensing/licensing.schemas";
import {
  createLicensingRequest,
  listLicensingRequests,
} from "@/modules/licensing/licensing.service";

/** GET /api/v1/licensing-requests - any logged-in user; returns only their own requests. */
export const GET = withErrorHandling(async (request) => {
  const user = await requireUser();
  const query = parseQuery(request, listLicensingRequestsQuerySchema);

  const { items, meta } = await listLicensingRequests(user, query);
  return ok(items, { meta });
});

/** POST /api/v1/licensing-requests - producers only. */
export const POST = withErrorHandling(async (request) => {
  const user = await requireRole("PRODUCER");
  const input = await readJsonBody(request, createLicensingRequestSchema);

  return ok(await createLicensingRequest(user, input), { status: 201 });
});

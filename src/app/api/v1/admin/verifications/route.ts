import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { listVerificationsQuerySchema } from "@/modules/verification/verification.schemas";
import { listVerifications } from "@/modules/verification/verification.service";

/** GET /api/v1/admin/verifications - admins only. The verification review queue. */
export const GET = withErrorHandling(async (request) => {
  await requireRole("ADMIN");
  const query = parseQuery(request, listVerificationsQuerySchema);

  const { items, meta } = await listVerifications(query);
  return ok(items, { meta });
});

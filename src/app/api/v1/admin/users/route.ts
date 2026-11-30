import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery } from "@/lib/request";
import { listUsersQuerySchema } from "@/modules/admin/admin.schemas";
import { listUsers } from "@/modules/admin/admin.service";
import { requireRole } from "@/modules/auth/session";

/** GET /api/v1/admin/users - admins only. Lists users with filters and paging. */
export const GET = withErrorHandling(async (request) => {
  await requireRole("ADMIN");
  const query = parseQuery(request, listUsersQuerySchema);

  const { items, meta } = await listUsers(query);
  return ok(items, { meta });
});

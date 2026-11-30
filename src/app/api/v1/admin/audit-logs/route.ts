import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery } from "@/lib/request";
import { listAuditLogsQuerySchema } from "@/modules/admin/admin.schemas";
import { listAuditLogs } from "@/modules/admin/admin.service";
import { requireRole } from "@/modules/auth/session";

/** GET /api/v1/admin/audit-logs - admins only. Newest entries first. */
export const GET = withErrorHandling(async (request) => {
  await requireRole("ADMIN");
  const query = parseQuery(request, listAuditLogsQuerySchema);

  const { items, meta } = await listAuditLogs(query);
  return ok(items, { meta });
});
